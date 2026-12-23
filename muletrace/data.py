"""Load clean Parquet into plain arrays and make the time split."""

import json
from dataclasses import dataclass, fields
from datetime import date, timedelta
from itertools import combinations

import duckdb
import numpy as np

from muletrace.config import Config
from muletrace.pipeline import clean_table

# Fixed lists, so that a code means the same thing in every dataset. Code 0 means "unknown".
CURRENCIES = [
    "Australian Dollar", "Bitcoin", "Brazil Real", "Canadian Dollar", "Euro", "Mexican Peso", "Ruble", "Rupee",
    "Saudi Riyal", "Shekel", "Swiss Franc", "UK Pound", "US Dollar", "Yen", "Yuan",
]  # fmt: skip
PAYMENT_FORMATS = ["ACH", "Bitcoin", "Cash", "Cheque", "Credit Card", "Reinvestment", "Wire"]


@dataclass
class TxData:
    """All transactions, sorted by time. Row i is the same transaction in every array."""

    tx_id: np.ndarray
    minute: np.ndarray  # minutes since 1970, integer
    day: np.ndarray  # 0 is the first primary day
    src: np.ndarray  # account code
    dst: np.ndarray
    amount: np.ndarray  # in US dollars
    pay_currency: np.ndarray
    recv_currency: np.ndarray
    payment_format: np.ndarray
    same_bank: np.ndarray
    label: np.ndarray
    primary: np.ndarray
    attempt: np.ndarray  # 0 when no named pattern
    pattern: np.ndarray
    n_accounts: int

    def __len__(self) -> int:
        return len(self.minute)

    def take(self, rows: np.ndarray) -> "TxData":
        """Keep some rows. Tests use this to delete the future."""
        values = {f.name: getattr(self, f.name) for f in fields(self)}
        return TxData(**{k: v[rows] if isinstance(v, np.ndarray) else v for k, v in values.items()})


@dataclass(frozen=True)
class Split:
    """Day numbers: train is before `val_start`, test runs from `test_start` to the end of the primary period."""

    val_start: int
    test_start: int

    def masks(self, data: TxData) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        train = data.primary & (data.day < self.val_start)
        val = data.primary & (data.day >= self.val_start) & (data.day < self.test_start)
        test = data.primary & (data.day >= self.test_start)
        return train, val, test


def choose_split(day_counts: list[int]) -> Split:
    """Pick the two day boundaries closest to 60/20/20. Same rule as the code of the dataset paper."""
    total = sum(day_counts)

    def error(cut: tuple[int, int]) -> float:
        parts = (sum(day_counts[: cut[0]]), sum(day_counts[cut[0] : cut[1]]), sum(day_counts[cut[1] :]))
        return max(abs(part / total - goal) / goal for part, goal in zip(parts, (0.6, 0.2, 0.2), strict=True))

    return Split(*min(combinations(range(1, len(day_counts)), 2), key=error))


def split_from_clean(cfg: Config) -> Split:
    """Choose the split from day counts only. No label is read."""
    counts = dict(
        duckdb.connect()
        .execute(
            f"SELECT date_diff('day', DATE '{cfg.primary_start}', day::DATE), count(*) "
            f"FROM {clean_table(cfg)} WHERE in_primary GROUP BY 1"
        )
        .fetchall()
    )
    n_days = (cfg.primary_end - cfg.primary_start).days + 1
    return choose_split([counts.get(d, 0) for d in range(n_days)])


def usd_rates(con: duckdb.DuckDBPyConnection, table: str, val_date: date) -> dict[str, float]:
    """Dollar value of one unit of each currency, from exchange payments on training days only."""
    rows = con.execute(f"""
        WITH pairs AS (
          SELECT pay_currency AS currency, amount_received::DOUBLE / amount_paid::DOUBLE AS rate FROM {table}
          WHERE recv_currency = 'US Dollar' AND pay_currency <> 'US Dollar' AND day::DATE < DATE '{val_date}'
          UNION ALL
          SELECT recv_currency, amount_paid::DOUBLE / amount_received::DOUBLE FROM {table}
          WHERE pay_currency = 'US Dollar' AND recv_currency <> 'US Dollar' AND day::DATE < DATE '{val_date}'
        ) SELECT currency, median(rate) FROM pairs GROUP BY 1 ORDER BY 1
    """).fetchall()
    return {"US Dollar": 1.0} | dict(rows)


def code_sql(column: str, names: list[str]) -> str:
    return f"list_position({names!r}, {column})"


def load_data(cfg: Config) -> tuple[TxData, Split]:
    """Read clean data into arrays and choose the split."""
    con = duckdb.connect()
    table = clean_table(cfg)
    split = split_from_clean(cfg)
    rates = usd_rates(con, table, cfg.primary_start + timedelta(days=split.val_start))
    con.execute("CREATE TABLE rates (currency VARCHAR, rate DOUBLE)")
    con.executemany("INSERT INTO rates VALUES (?, ?)", list(rates.items()))
    con.execute(f"""
        CREATE TABLE accounts AS
        SELECT account, (row_number() OVER (ORDER BY account) - 1)::INTEGER AS code
        FROM (SELECT src AS account FROM {table} UNION SELECT dst FROM {table})
    """)
    columns = con.execute(f"""
        SELECT t.tx_id, epoch(t.ts)::BIGINT // 60 AS minute,
               date_diff('day', DATE '{cfg.primary_start}', t.day::DATE)::INTEGER AS day,
               s.code AS src, d.code AS dst,
               t.amount_paid::DOUBLE * coalesce(r.rate, 1.0) AS amount,
               coalesce({code_sql("t.pay_currency", CURRENCIES)}, 0)::TINYINT AS pay_currency,
               coalesce({code_sql("t.recv_currency", CURRENCIES)}, 0)::TINYINT AS recv_currency,
               coalesce({code_sql("t.payment_format", PAYMENT_FORMATS)}, 0)::TINYINT AS payment_format,
               t.from_bank = t.to_bank AS same_bank, t.is_laundering::TINYINT AS label, t.in_primary AS "primary",
               coalesce(p.attempt_id, 0)::INTEGER AS attempt, coalesce(p.pattern, '') AS pattern
        FROM {table} t JOIN accounts s ON t.src = s.account JOIN accounts d ON t.dst = d.account
        LEFT JOIN rates r ON t.pay_currency = r.currency
        LEFT JOIN read_parquet('{cfg.patterns_parquet.as_posix()}') p ON t.tx_id = p.tx_id
        ORDER BY t.ts, t.tx_id
    """).fetchnumpy()
    n_accounts = con.execute("SELECT count(*) FROM accounts").fetchall()[0][0]
    arrays = {k: np.asarray(np.ma.getdata(v)) for k, v in columns.items()}
    cfg.output_dir.mkdir(parents=True, exist_ok=True)
    info = {"val_start_day": split.val_start, "test_start_day": split.test_start, "usd_rates": rates}
    (cfg.output_dir / "split.json").write_text(json.dumps(info, indent=2), encoding="utf-8")
    return TxData(**arrays, n_accounts=n_accounts), split


def account_names(cfg: Config) -> list[str]:
    """Account code to account name, in the same order as `load_data`."""
    table = clean_table(cfg)
    rows = duckdb.connect().execute(f"SELECT src AS a FROM {table} UNION SELECT dst FROM {table} ORDER BY a").fetchall()
    return [r[0] for r in rows]
