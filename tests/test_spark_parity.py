"""Acceptance test A3: Spark and DuckDB must produce the same rows. Runs in CI and on Kaggle (Java, Linux)."""

import os
import shutil
from pathlib import Path

import duckdb
import pytest
from conftest import small_config

from pecunor.config import Config
from pecunor.generator import generate
from pecunor.pipeline import clean_table, run_duckdb

pytestmark = pytest.mark.spark


def write_hard_sample(cfg: Config) -> None:
    """Fake data plus rows that two engines could easily treat differently."""
    generate(cfg.raw_csv, cfg.patterns_txt, n_normal=5_000, n_accounts=300)
    with cfg.raw_csv.open("a", encoding="utf-8", newline="\n") as f:
        f.write("2022/09/02 10:00,007,A,08,B,0.000001,Bitcoin,0.0000014,Bitcoin,Bitcoin,0\n")
        f.write("2022/09/02 10:00,7,A,8,,1,Euro,1,Euro,ACH,0\n")
        f.write("2022/09/02 10:01,1,A,2,B,123456789012.12,Yen,5,Euro,Wire,1\n")


@pytest.mark.skipif(os.name == "nt", reason="Spark cannot write files on Windows. Use check_spark_windows.py")
@pytest.mark.skipif(not (shutil.which("java") or os.environ.get("JAVA_HOME")), reason="Java is not installed")
def test_spark_and_duckdb_agree(tmp_path: Path) -> None:
    from pecunor.spark_job import run_spark

    first = small_config(tmp_path, work_dir=tmp_path / "duck", output_dir=tmp_path / "duck_out")
    second = small_config(tmp_path, work_dir=tmp_path / "spark", output_dir=tmp_path / "spark_out")
    write_hard_sample(first)
    duck_report = run_duckdb(first)
    for _ in range(2):  # the second run checks that a repeat is safe
        spark_report = run_spark(second)
        assert {k: v for k, v in spark_report.items() if k != "engine"} == {
            k: v for k, v in duck_report.items() if k != "engine"
        }
        query = "SELECT * REPLACE (day::DATE AS day) FROM {} ORDER BY tx_id"
        a = duckdb.sql(query.format(clean_table(first))).fetchall()
        b = duckdb.sql(query.format(clean_table(second))).fetchall()
        assert a == b
