"""Acceptance tests A1 and A2."""

import json
from pathlib import Path

import duckdb
from conftest import small_config

from muletrace.config import Config
from muletrace.generator import HEADER
from muletrace.pipeline import clean_table, read_patterns, run_duckdb


def fetch(cfg: Config) -> list[tuple]:
    return duckdb.sql(f"SELECT * FROM {clean_table(cfg)} ORDER BY tx_id").fetchall()


def write_raw(cfg: Config, rows: list[str]) -> None:
    cfg.raw_csv.write_text("\n".join([",".join(HEADER), *rows]) + "\n", encoding="utf-8")
    cfg.patterns_txt.write_text("", encoding="utf-8")


def test_second_run_gives_the_same_result(clean_config: Config) -> None:
    before = fetch(clean_config)
    report = (clean_config.output_dir / "quality_report.json").read_text(encoding="utf-8")
    run_duckdb(clean_config)
    assert fetch(clean_config) == before
    assert (clean_config.output_dir / "quality_report.json").read_text(encoding="utf-8") == report


def test_output_is_partitioned_by_day(clean_config: Config) -> None:
    folders = sorted(p.name for p in clean_config.clean_dir.iterdir())
    assert folders[0] == "day=2022-09-01"
    assert len(folders) >= 10


def test_report_counts_add_up(clean_config: Config) -> None:
    report = json.loads((clean_config.output_dir / "quality_report.json").read_text(encoding="utf-8"))
    assert report["quarantined"] == {"bad amount": 1, "bad label": 1, "bad timestamp": 1}
    assert report["duplicates_removed"] == 5
    assert report["raw_rows"] == report["clean_rows"] + 3 + 5
    assert report["pattern_rows"] == report["pattern_rows_matched"] > 0
    assert report["tail"]["laundering_share"] == 1.0


def test_normalisation_duplicates_and_conflicts(tmp_path: Path) -> None:
    cfg = small_config(tmp_path)
    good = "2022/09/01 00:20,010,A1,0,B1,10.5,Euro,10.50,Euro,ACH"
    write_raw(
        cfg,
        [
            f"{good},0",
            "2022/09/01 00:20,10,A1,000,B1,10.50,Euro,10.5,Euro,ACH,1",  # same payment written differently, other label
            "2022/09/01 00:21,1,,2,B1,1,Euro,1,Euro,ACH,0",  # missing account
            "2022/09/01 00:22,1,A,2,B1,0,Euro,1,Euro,ACH,0",  # zero amount
        ],
    )
    report = run_duckdb(cfg)
    assert report["clean_rows"] == 1
    assert report["duplicates_removed"] == 1
    assert report["label_conflicts"] == 1
    assert report["quarantined"] == {"amount not positive": 1, "missing value": 1}
    src, dst, label = duckdb.sql(f"SELECT src, dst, is_laundering FROM {clean_table(cfg)}").fetchall()[0]
    assert (src, dst, label) == ("10_A1", "0_B1", 1)


def test_patterns_file_is_parsed(tmp_path: Path) -> None:
    path = tmp_path / "p.txt"
    row = "2022/09/01 00:20,1,A,2,B,1,Euro,1,Euro,ACH,1"
    path.write_text(
        f"BEGIN LAUNDERING ATTEMPT - FAN-OUT:  Max 16-degree Fan-Out\n{row}\nEND LAUNDERING ATTEMPT - FAN-OUT\n\n"
        f"BEGIN LAUNDERING ATTEMPT - STACK\n{row}\n{row}\nEND LAUNDERING ATTEMPT - STACK\n",
        encoding="utf-8",
    )
    assert [(r[0], r[1]) for r in read_patterns(path)] == [(1, "FAN-OUT"), (2, "STACK"), (2, "STACK")]
