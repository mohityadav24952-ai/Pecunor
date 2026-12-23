"""Compare the Spark and DuckDB rules on a laptop without a Java install.

Run: .venv/Scripts/python scripts/check_spark_windows.py   (needs: pip install jdk4py)
Spark cannot write files on Windows without extra tools, so this compares rows in memory. The full test, with files,
is tests/test_spark_parity.py. It runs in CI and on Kaggle.
"""

import os
import sys
import tempfile
from pathlib import Path

import duckdb
import jdk4py
import pyspark
from py4j.java_gateway import launch_gateway

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "tests")]
# The small Java package has no "vector" module, which Spark's own start script demands. So Java is started directly.
opens = ["java.lang", "java.lang.invoke", "java.net", "java.nio", "java.util", "java.util.concurrent", "sun.nio.ch"]
options = [f"--add-opens=java.base/{name}=ALL-UNNAMED" for name in [*opens, "sun.util.calendar"]]
port, token = launch_gateway(
    classpath=str(Path(pyspark.__file__).parent / "jars" / "*"),
    javaopts=["-Xmx1g", *options],
    java_path=str(jdk4py.JAVA),
    enable_auth=True,
    die_on_exit=True,
)
os.environ |= {
    "PYSPARK_PYTHON": sys.executable,
    "PYSPARK_GATEWAY_PORT": str(port),
    "PYSPARK_GATEWAY_SECRET": token.decode() if isinstance(token, bytes) else token,
}

from conftest import small_config  # noqa: E402
from test_spark_parity import write_hard_sample  # noqa: E402

from muletrace.pipeline import clean_table, run_duckdb  # noqa: E402
from muletrace.spark_job import check_rows, clean_rows, get_spark  # noqa: E402

cfg = small_config(Path(tempfile.mkdtemp()))
write_hard_sample(cfg)
report = run_duckdb(cfg)
spark = get_spark("1g")
checked = check_rows(spark, str(cfg.raw_csv))
rejected = {r["reason"]: r["count"] for r in checked.where("reason IS NOT NULL").groupBy("reason").count().collect()}
spark_rows = sorted(tuple(r) for r in clean_rows(checked, str(cfg.primary_end))[1].collect())
duck_rows = duckdb.sql(f"SELECT * REPLACE (day::DATE AS day) FROM {clean_table(cfg)} ORDER BY tx_id").fetchall()
spark.stop()
print(f"rows: Spark {len(spark_rows)}, DuckDB {len(duck_rows)}, equal: {spark_rows == duck_rows}")
print(f"rejected rows: Spark {dict(sorted(rejected.items()))}, DuckDB {report['quarantined']}")
sys.exit(spark_rows != duck_rows or rejected != report["quarantined"])
