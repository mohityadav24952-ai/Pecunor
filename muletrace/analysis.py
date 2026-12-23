"""Run the SQL files in sql/ and write a short exploration report with charts."""

from datetime import timedelta
from pathlib import Path

import duckdb
import matplotlib.pyplot as plt

from muletrace.config import Config
from muletrace.data import split_from_clean
from muletrace.pipeline import clean_table
from muletrace.plots import save

SQL_DIR = Path(__file__).resolve().parent.parent / "sql"


def run_analysis(cfg: Config) -> Path:
    val_date = cfg.primary_start + timedelta(days=split_from_clean(cfg).val_start)
    con = duckdb.connect()
    con.execute(f"""
        CREATE VIEW transactions AS
        SELECT * REPLACE (day::DATE AS day), day::DATE < DATE '{val_date}' AS is_train FROM {clean_table(cfg)}
    """)
    con.execute(f"CREATE VIEW patterns AS SELECT * FROM read_parquet('{cfg.patterns_parquet.as_posix()}')")
    folder = cfg.output_dir / "exploration"
    folder.mkdir(parents=True, exist_ok=True)
    sample = cfg.data_kind == "sample"
    lines = [f"# Exploration report: {cfg.name}", ""]
    if sample:
        lines += ["**Fake sample data. These numbers say nothing about real or IBM data.**", ""]
    lines += [
        "Risk and pattern tables use training days only, so validation and test labels stay unseen. The daily table",
        "covers all days, because it is also the check for the date trap.",
        "",
    ]
    frames = {}
    for path in sorted(SQL_DIR.glob("*.sql")):
        text = path.read_text(encoding="utf-8")
        frame = frames[path.stem] = con.execute(text).df()
        lines += [f"## {path.stem[3:].replace('_', ' ').capitalize()}", "", text.splitlines()[0].lstrip("- "), ""]
        lines += ["| " + " | ".join(frame.columns) + " |", "|" + "---|" * len(frame.columns)]
        lines += ["| " + " | ".join(str(v).removesuffix(" 00:00:00") for v in row) + " |" for row in frame.values]
        lines.append("")

    daily = frames["01_daily_volume"]
    fig, (top, bottom) = plt.subplots(2, 1, figsize=(8, 5.5), sharex=True)
    days = [str(d)[5:10] for d in daily["day"]]
    top.bar(days, daily["transactions"], color="#0072B2")
    top.set(ylabel="Transactions", title="Volume and laundering rate per day")
    bottom.bar(days, daily["laundering_pct"], color="#D55E00")
    bottom.set(ylabel="Laundering, %")
    bottom.tick_params(axis="x", rotation=45)
    save(fig, folder / "daily.png", sample)

    risk = frames["02_payment_format_risk"]
    fig, ax = plt.subplots(figsize=(7, 4))
    ax.barh(risk["payment_format"], risk["laundering_pct"], color="#0072B2")
    ax.invert_yaxis()
    ax.set(xlabel="Laundering, % of transactions (training days)", title="Risk by payment type")
    save(fig, folder / "formats.png", sample)

    lines += ["## Charts", "", "![Daily volume](daily.png)", "", "![Risk by payment type](formats.png)", ""]
    report = folder / "report.md"
    report.write_text("\n".join(lines), encoding="utf-8")
    return report
