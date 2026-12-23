"""Load a run configuration from YAML."""

from dataclasses import dataclass
from datetime import date
from pathlib import Path

import yaml


@dataclass(frozen=True)
class Config:
    name: str
    data_kind: str
    raw_csv: Path
    patterns_txt: Path
    work_dir: Path
    output_dir: Path
    primary_start: date
    primary_end: date
    seeds: list[int]
    daily_budget: int
    budget_curve: list[int]
    tuning_trials: int
    lgbm_max_rounds: int
    negative_rate: float
    gnn_tune_epochs: int
    gnn_epochs: int
    gnn_batch_size: int
    gnn_fanout: list[int]
    bootstrap_rounds: int
    ablation_seeds: list[int]

    @property
    def clean_dir(self) -> Path:
        return self.work_dir / "clean"

    @property
    def patterns_parquet(self) -> Path:
        return self.work_dir / "patterns.parquet"

    @property
    def models_dir(self) -> Path:
        return self.output_dir / "models"

    @property
    def scores_dir(self) -> Path:
        return self.output_dir / "scores"


def load_config(path: str | Path, **overrides: object) -> Config:
    """Read YAML. `overrides` replaces single values, which tests and notebooks use."""
    raw = yaml.safe_load(Path(path).read_text(encoding="utf-8")) | overrides
    for key in ("raw_csv", "patterns_txt", "work_dir", "output_dir"):
        raw[key] = Path(raw[key])
    for key in ("primary_start", "primary_end"):
        raw[key] = date.fromisoformat(str(raw[key]))
    return Config(**raw)
