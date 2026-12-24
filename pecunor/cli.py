"""Command line for every stage. Example: python -m pecunor.cli all --config configs/sample.yaml"""

import argparse
from pathlib import Path

from pecunor.config import Config, load_config


def prepare(cfg: Config, engine: str) -> None:
    if cfg.data_kind == "sample" and not cfg.raw_csv.exists():
        from pecunor.generator import generate

        generate(cfg.raw_csv, cfg.patterns_txt)
    if engine == "spark":
        from pecunor.spark_job import run_spark

        report = run_spark(cfg)
    else:
        from pecunor.pipeline import run_duckdb

        report = run_duckdb(cfg)
    print({k: v for k, v in report.items() if k != "days"}, flush=True)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="pecunor")
    stages = ["data", "analysis", "tabular", "gnn", "test", "robustness", "export", "all"]
    parser.add_argument("stage", choices=stages)
    parser.add_argument("--config", type=Path, default=Path("configs/sample.yaml"))
    parser.add_argument("--target", type=Path, help="config of the robustness dataset")
    parser.add_argument("--engine", choices=["duckdb", "spark"], default="duckdb")
    parser.add_argument("--reason", help="why the test set is opened again")
    args = parser.parse_args(argv)
    cfg = load_config(args.config)
    everything = args.stage == "all"

    if args.stage == "data" or (everything and not (cfg.output_dir / "quality_report.json").exists()):
        prepare(cfg, args.engine)
    if args.stage == "analysis" or everything:
        from pecunor.analysis import run_analysis

        print(f"report: {run_analysis(cfg)}")
    if args.stage in ("data", "analysis"):
        return

    from pecunor.experiment import Experiment, train_gnn, train_tabular

    exp = Experiment(cfg)
    if args.stage == "tabular" or everything:
        train_tabular(exp)
    if args.stage == "gnn" or everything:
        train_gnn(exp)
    if args.stage == "test" or everything:
        from pecunor.evaluate import run_final_test
        from pecunor.plots import result_plots

        result_plots(run_final_test(exp, args.reason), cfg.output_dir / "plots")
    if args.stage == "robustness":
        from pecunor.evaluate import robustness

        if not args.target:
            parser.error("robustness needs --target")
        robustness(exp, Experiment(load_config(args.target)))
    if args.stage == "export" or everything:
        from pecunor.cases import export

        print(f"exported: {export(exp)}")


if __name__ == "__main__":
    main()
