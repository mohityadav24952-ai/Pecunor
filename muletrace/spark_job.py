"""Raw CSV to clean Parquet, with PySpark. Same rules as `pipeline.py`. Runs on Kaggle and in CI."""

from typing import Any

import duckdb
from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F
from pyspark.sql.window import Window

from muletrace.config import Config
from muletrace.pipeline import RAW_COLUMNS, write_patterns, write_report


def get_spark(memory: str = "8g") -> SparkSession:
    return (
        SparkSession.builder.master("local[*]")
        .appName("muletrace")
        .config("spark.driver.memory", memory)
        .config("spark.sql.session.timeZone", "UTC")
        .config("spark.sql.ansi.enabled", "false")
        .config("spark.sql.shuffle.partitions", "16")
        .config("spark.ui.enabled", "false")
        .getOrCreate()
    )


def bank(column: str) -> str:
    return f"coalesce(nullif(trim(LEADING '0' FROM trim({column})), ''), '0')"


def check_rows(spark: SparkSession, path: str) -> DataFrame:
    """Read the CSV as text, normalise each field and add a reject reason."""
    schema = ", ".join(f"{c} STRING" for c in RAW_COLUMNS)
    raw = spark.read.csv(path, schema=schema, header=True, enforceSchema=True)
    needed = ["from_bank", "to_bank", "from_account", "to_account", "recv_currency", "pay_currency", "payment_format"]
    return raw.selectExpr(
        "CAST(try_to_timestamp(trim(ts_raw), 'yyyy/MM/dd HH:mm') AS TIMESTAMP_NTZ) AS ts",
        f"{bank('from_bank')} AS from_bank",
        f"{bank('to_bank')} AS to_bank",
        f"concat({bank('from_bank')}, '_', trim(from_account)) AS src",
        f"concat({bank('to_bank')}, '_', trim(to_account)) AS dst",
        "try_cast(trim(amount_received) AS DECIMAL(20, 6)) AS amount_received",
        "trim(recv_currency) AS recv_currency",
        "try_cast(trim(amount_paid) AS DECIMAL(20, 6)) AS amount_paid",
        "trim(pay_currency) AS pay_currency",
        "trim(payment_format) AS payment_format",
        "try_cast(trim(label) AS INT) AS is_laundering",
        "(" + " OR ".join(f"{c} IS NULL" for c in needed) + ") AS has_missing",
    ).withColumn(
        "reason",
        F.when(F.col("has_missing"), "missing value")
        .when(F.col("ts").isNull(), "bad timestamp")
        .when(F.col("amount_received").isNull() | F.col("amount_paid").isNull(), "bad amount")
        .when((F.col("amount_received") <= 0) | (F.col("amount_paid") <= 0), "amount not positive")
        .when(F.col("is_laundering").isNull() | ~F.col("is_laundering").isin(0, 1), "bad label"),
    )


def clean_rows(checked: DataFrame, primary_end: str) -> tuple[DataFrame, DataFrame]:
    """Return (rows with an id, rows without duplicates)."""
    identified = checked.where("reason IS NULL").withColumn(
        "tx_id",
        F.expr(
            "substr(md5(concat_ws('|', date_format(ts, 'yyyy-MM-dd HH:mm'), src, dst, CAST(amount_received AS STRING),"
            " recv_currency, CAST(amount_paid AS STRING), pay_currency, payment_format)), 1, 16)"
        ),
    )
    newest = Window.partitionBy("tx_id").orderBy(F.col("is_laundering").desc())
    clean = (
        identified.withColumn("n", F.row_number().over(newest))
        .where("n = 1")
        .withColumn("day", F.to_date("ts"))
        .withColumn("in_primary", F.col("day") <= F.lit(primary_end).cast("date"))
        .select(
            "tx_id",
            "ts",
            "src",
            "dst",
            "from_bank",
            "to_bank",
            "amount_paid",
            "pay_currency",
            "amount_received",
            "recv_currency",
            "payment_format",
            "is_laundering",
            "in_primary",
            "day",
        )  # fmt: skip
    )
    return identified, clean


def run_spark(cfg: Config) -> dict[str, Any]:
    """Run the pipeline with Spark. Overwrite mode makes a second run safe."""
    cfg.work_dir.mkdir(parents=True, exist_ok=True)
    spark = get_spark()
    checked = check_rows(spark, str(cfg.raw_csv)).cache()
    identified, clean = clean_rows(checked, str(cfg.primary_end))
    clean.repartition("day").sortWithinPartitions("ts", "tx_id").write.mode("overwrite").partitionBy("day").parquet(
        str(cfg.clean_dir)
    )
    raw_rows = checked.count()
    rejected = {
        r["reason"]: r["count"] for r in checked.where("reason IS NOT NULL").groupBy("reason").count().collect()
    }
    conflicts = identified.groupBy("tx_id").agg(F.countDistinct("is_laundering").alias("n")).where("n > 1").count()
    checked.unpersist()
    write_patterns(duckdb.connect(), cfg)
    return write_report(cfg, "spark", raw_rows, dict(sorted(rejected.items())), conflicts)
