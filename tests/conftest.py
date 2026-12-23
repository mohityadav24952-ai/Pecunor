"""Shared fixtures. All data here is fake."""

from pathlib import Path

import numpy as np
import pytest

from muletrace.config import Config, load_config
from muletrace.data import TxData
from muletrace.generator import generate
from muletrace.pipeline import run_duckdb

ROOT = Path(__file__).resolve().parent.parent


def small_config(folder: Path, **extra: object) -> Config:
    return load_config(
        ROOT / "configs/sample.yaml",
        **{
            "raw_csv": folder / "raw.csv",
            "patterns_txt": folder / "patterns.txt",
            "work_dir": folder / "work",
            "output_dir": folder / "outputs",
        }
        | extra,
    )


@pytest.fixture(scope="session")
def clean_config(tmp_path_factory: pytest.TempPathFactory) -> Config:
    """A small dataset that already went through the DuckDB pipeline."""
    cfg = small_config(tmp_path_factory.mktemp("sample"))
    generate(cfg.raw_csv, cfg.patterns_txt, n_normal=6_000, n_accounts=400)
    run_duckdb(cfg)
    return cfg


def make_data(rows: list[tuple[int, int, int, float]], n_accounts: int = 10) -> TxData:
    """Build data by hand from (minute, sender, receiver, amount) rows."""
    rows = sorted(rows, key=lambda r: r[0])
    n = len(rows)
    minute, src, dst, amount = (np.array([r[k] for r in rows]) for k in range(4))
    return TxData(
        tx_id=np.array([f"t{i}" for i in range(n)]),
        minute=minute,
        day=minute // 1440,
        src=src,
        dst=dst,
        amount=amount.astype(float),
        pay_currency=np.full(n, 13),
        recv_currency=np.full(n, 13),
        payment_format=np.full(n, 1),
        same_bank=np.zeros(n, bool),
        label=np.zeros(n, np.int8),
        primary=np.ones(n, bool),
        attempt=np.zeros(n, np.int32),
        pattern=np.full(n, ""),
        n_accounts=n_accounts,
    )


def random_data(n: int = 3_000, n_accounts: int = 60, seed: int = 0) -> TxData:
    """Dense random data with many equal minutes, which is the hard case for the past-only rule."""
    rng = np.random.default_rng(seed)
    minute = rng.integers(0, 5 * 1440, n) // 10 * 10
    rows = zip(
        minute, rng.integers(0, n_accounts, n), rng.integers(0, n_accounts, n), rng.lognormal(5, 1, n), strict=True
    )
    return make_data([(int(a), int(b), int(c), float(d)) for a, b, c, d in rows], n_accounts)
