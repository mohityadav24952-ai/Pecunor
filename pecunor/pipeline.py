"""Raw CSV to clean Parquet, with DuckDB. Also the parts shared with the Spark job.

`spark_job.py` applies the same rules with Spark. A test checks that both give the same rows.
"""

import json
import re
import shutil
import time
from pathlib import Path
from typing import Any

import duckdb

from pecunor.config import Config

RAW_COLUMNS = [
    "ts_raw", "from_bank", "from_account", "to_bank", "to_account", "amount_received", "recv_currency",
    "amount_paid", "pay_currency", "payment_format", "label",
]  # fmt: skip

NORMALISE_SQL = """
SELECT
  try_strptime(trim(ts_raw), '%Y/%m/%d %H:%M') AS ts,
  coalesce(nullif(ltrim(trim(from_bank), '0'), ''), '0') AS from_bank,
  coalesce(nullif(ltrim(trim(to_bank), '0'), ''), '0') AS to_bank,
  coalesce(nullif(ltrim(trim(from_bank), '0'), ''), '0') || '_' || trim(from_account) AS src,
  coalesce(nullif(ltrim(trim(to_bank), '0'), ''), '0') || '_' || trim(to_account) AS dst,
  try_cast(trim(amount_received) AS DECIMAL(20, 6)) AS amount_received,
  trim(recv_currency) AS recv_currency,
  try_cast(trim(amount_paid) AS DECIMAL(20, 6)) AS amount_paid,
  trim(pay_currency) AS pay_currency,
  trim(payment_format) AS payment_format,
  try_cast(trim(label) AS INTEGER) AS is_laundering,
  (from_bank IS NULL OR to_bank IS NULL OR from_account IS NULL OR to_account IS NULL
    OR recv_currency IS NULL OR pay_currency IS NULL OR payment_format IS NULL) AS has_missing
FROM {source}
"""

# First rule that matches gives the reason. Rows with a reason go to quarantine.
REJECT_SQL = """
CASE
  WHEN has_missing THEN 'missing value'
  WHEN ts IS NULL THEN 'bad timestamp'
  WHEN amount_received IS NULL OR amount_paid IS NULL THEN 'bad amount'
  WHEN amount_received <= 0 OR amount_paid <= 0 THEN 'amount not positive'
  WHEN is_laundering IS NULL OR is_laundering NOT IN (0, 1) THEN 'bad label'
END
"""

TX_ID_SQL = """
substr(md5(concat_ws('|', strftime(ts, '%Y-%m-%d %H:%M'), src, dst, CAST(amount_received AS VARCHAR), recv_currency,
  CAST(amount_paid AS VARCHAR), pay_currency, payment_format)), 1, 16)
"""


def read_patterns(path: Path) -> list[tuple[Any, ...]]:
    """Read the patterns text file into rows of (attempt_id, pattern, 11 raw columns)."""
    rows: list[tuple[Any, ...]] = []
    attempt, pattern = 0, ""
    for line in path.read_text(encoding="utf-8").splitlines():
        begin = re.match(r"BEGIN LAUNDERING ATTEMPT - ([A-Z-]+)", line.strip())
        if begin:
            attempt += 1
            pattern = begin.group(1).strip("-")
        elif line.strip() and not line.startswith("END"):
            rows.append((attempt, pattern, *line.strip().split(",")))
    return rows


def write_patterns(con: duckdb.DuckDBPyConnection, cfg: Config) -> None:
    """Give each pattern row the same tx_id as the transaction it describes."""
    columns = ", ".join(f"{c} VARCHAR" for c in RAW_COLUMNS)
    con.execute(f"CREATE OR REPLACE TABLE raw_patterns (attempt_id INTEGER, pattern VARCHAR, {columns})")
    rows = read_patterns(cfg.patterns_txt)
    if rows:
        con.executemany(f"INSERT INTO raw_patterns VALUES ({', '.join('?' * 13)})", rows)
    normalised = NORMALISE_SQL.format(source="raw_patterns").replace("SELECT", "SELECT attempt_id, pattern,", 1)
    con.execute(f"""
        COPY (SELECT {TX_ID_SQL} AS tx_id, min(attempt_id) AS attempt_id, min(pattern) AS pattern
              FROM ({normalised}) GROUP BY 1 ORDER BY 1)
        TO '{cfg.patterns_parquet.as_posix()}' (FORMAT parquet)
    """)


def rename(source: Path, target: Path) -> None:
    """On Windows, a virus scanner can hold new files for a moment. Then the rename must wait."""
    for _ in range(40):
        try:
            source.rename(target)
            return
        except PermissionError:
            time.sleep(0.25)
    source.rename(target)


def run_duckdb(cfg: Config) -> dict[str, Any]:
    """Run the whole pipeline with DuckDB and return the quality report."""
    cfg.work_dir.mkdir(parents=True, exist_ok=True)
    staging = cfg.work_dir / "clean_staging"
    shutil.rmtree(staging, ignore_errors=True)
    con = duckdb.connect()
    con.execute("SET preserve_insertion_order = false")
    columns = "{" + ", ".join(f"'{c}': 'VARCHAR'" for c in RAW_COLUMNS) + "}"
    # The format is fixed, so nothing is guessed from the first rows.
    source = (
        f"read_csv('{cfg.raw_csv.as_posix()}', auto_detect=false, header=false, skip=1, delim=',', quote='\"', "
        f"columns={columns}, null_padding=true)"
    )
    con.execute(
        f"CREATE TABLE checked AS SELECT *, {REJECT_SQL} AS reason FROM ({NORMALISE_SQL.format(source=source)})"
    )
    con.execute(f"""
        CREATE TABLE identified AS
        SELECT {TX_ID_SQL} AS tx_id, * EXCLUDE (has_missing, reason) FROM checked WHERE reason IS NULL
    """)
    con.execute(f"""
        COPY (
          SELECT tx_id, ts, src, dst, from_bank, to_bank, amount_paid, pay_currency, amount_received, recv_currency,
                 payment_format, is_laundering, CAST(ts AS DATE) <= DATE '{cfg.primary_end}' AS in_primary,
                 CAST(ts AS DATE) AS day
          FROM identified
          QUALIFY row_number() OVER (PARTITION BY tx_id ORDER BY is_laundering DESC) = 1
          ORDER BY ts, tx_id
        ) TO '{staging.as_posix()}' (FORMAT parquet, PARTITION_BY (day))
    """)
    raw_rows = scalar(con, "SELECT count(*) FROM checked")
    rejected = dict(
        con.execute("SELECT reason, count(*) FROM checked WHERE reason IS NOT NULL GROUP BY 1 ORDER BY 1").fetchall()
    )
    conflicts = scalar(
        con, "SELECT count(*) FROM (SELECT tx_id FROM identified GROUP BY 1 HAVING count(DISTINCT is_laundering) > 1)"
    )
    # Swap only after a full write, so a crash never leaves half a dataset.
    shutil.rmtree(cfg.clean_dir, ignore_errors=True)
    rename(staging, cfg.clean_dir)
    write_patterns(con, cfg)
    return write_report(cfg, "duckdb", raw_rows, rejected, conflicts)


def scalar(con: duckdb.DuckDBPyConnection, sql: str) -> Any:
    row = con.execute(sql).fetchone()
    assert row is not None
    return row[0]


def clean_table(cfg: Config) -> str:
    """SQL expression that reads the clean Parquet files."""
    return f"read_parquet('{cfg.clean_dir.as_posix()}/*/*.parquet', hive_partitioning=true)"


def write_report(cfg: Config, engine: str, raw_rows: int, rejected: dict[str, int], conflicts: int) -> dict[str, Any]:
    """Measure the clean data and save quality_report.json."""
    con = duckdb.connect()
    table = clean_table(cfg)
    rows = scalar(con, f"SELECT count(*) FROM {table}")
    days = con.execute(
        f"SELECT CAST(day AS VARCHAR), count(*), sum(is_laundering)::INT FROM {table} GROUP BY 1 ORDER BY 1"
    ).fetchall()
    tail = [d for d in days if d[0] > str(cfg.primary_end)]
    tail_rows, tail_laundering = sum(d[1] for d in tail), sum(d[2] for d in tail)
    patterns = f"read_parquet('{cfg.patterns_parquet.as_posix()}')"
    report = {
        "dataset": cfg.name,
        "engine": engine,
        "raw_rows": raw_rows,
        "quarantined": rejected,
        "duplicates_removed": raw_rows - sum(rejected.values()) - rows,
        "label_conflicts": conflicts,
        "clean_rows": rows,
        "accounts": scalar(con, f"SELECT count(*) FROM (SELECT src FROM {table} UNION SELECT dst FROM {table})"),
        "laundering_rows": scalar(con, f"SELECT sum(is_laundering)::INT FROM {table}"),
        "self_transfers": scalar(con, f"SELECT count(*) FROM {table} WHERE src = dst"),
        "cross_currency": scalar(con, f"SELECT count(*) FROM {table} WHERE pay_currency <> recv_currency"),
        "currencies": [r[0] for r in con.execute(f"SELECT DISTINCT pay_currency FROM {table} ORDER BY 1").fetchall()],
        "payment_formats": [
            r[0] for r in con.execute(f"SELECT DISTINCT payment_format FROM {table} ORDER BY 1").fetchall()
        ],
        "pattern_rows": scalar(con, f"SELECT count(*) FROM {patterns}"),
        "pattern_rows_matched": scalar(con, f"SELECT count(*) FROM {patterns} JOIN {table} USING (tx_id)"),
        "tail": {
            "rows": tail_rows,
            "laundering": tail_laundering,
            "laundering_share": round(tail_laundering / tail_rows, 4) if tail_rows else None,
        },
        "days": [{"day": d[0], "rows": d[1], "laundering": d[2]} for d in days],
    }
    cfg.output_dir.mkdir(parents=True, exist_ok=True)
    (cfg.output_dir / "quality_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report
