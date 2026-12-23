"""Acceptance tests A8 and A9: a complete tiny run. The scores say nothing about model quality."""

import json

import numpy as np
import pytest
from conftest import small_config

from muletrace.cases import export
from muletrace.config import Config
from muletrace.evaluate import robustness, run_final_test
from muletrace.experiment import ABLATIONS, MAIN_MODELS, Experiment, train_gnn, train_tabular
from muletrace.generator import generate
from muletrace.pipeline import run_duckdb

pytestmark = pytest.mark.slow


@pytest.fixture(scope="module")
def trained(clean_config: Config) -> Experiment:
    cfg = Config(
        **vars(clean_config)
        | {"tuning_trials": 1, "lgbm_max_rounds": 10, "gnn_epochs": 1, "seeds": [1, 2], "bootstrap_rounds": 10}
    )
    exp = Experiment(cfg)
    train_tabular(exp)
    train_gnn(exp)
    return exp


def test_models_are_saved_and_a_second_run_skips_them(trained: Experiment) -> None:
    files = {p: p.stat().st_mtime_ns for p in trained.cfg.models_dir.iterdir()}
    assert len(files) == 1 + 1 + 2 * 3 + len(ABLATIONS)
    train_tabular(trained)
    train_gnn(trained)
    assert files == {p: p.stat().st_mtime_ns for p in trained.cfg.models_dir.iterdir()}


def test_gnn_gives_the_same_score_in_any_batch(trained: Experiment) -> None:
    """A transaction's score must not depend on the other transactions in the batch."""
    together = trained.predict("gnn", 1, trained.val[:50])
    alone = np.concatenate([trained.predict("gnn", 1, trained.val[i : i + 1]) for i in range(5)])
    np.testing.assert_allclose(together[:5], alone, rtol=1e-4)


def test_final_test_export_and_lock(trained: Experiment) -> None:
    out = trained.cfg.output_dir
    assert not (out / "test_log.json").exists()
    results = run_final_test(trained)
    assert set(results["models"]) == set(MAIN_MODELS)
    assert results["data_kind"] == "sample"
    for model in results["models"].values():
        assert 0 <= model["pr_auc"]["mean"] <= 1
    low, high = results["bootstrap"]["values"]["pr_auc/lgbm_graph"]["ci95"]
    assert low <= high
    assert results["tail_probe"]["laundering_share"] == 1.0
    assert results["split"]["test"]["days"] == [9, 10]

    with pytest.raises(SystemExit, match="already opened"):
        run_final_test(trained)
    run_final_test(trained, reason="test of the log")
    kinds = [entry["kind"] for entry in json.loads((out / "test_log.json").read_text(encoding="utf-8"))]
    assert kinds == ["first opening", "opened again"]

    bundle = export(trained)
    cases = json.loads((bundle / "cases.json").read_text(encoding="utf-8"))["cases"]
    assert cases and all(sum(t["flagged"] for t in c["transactions"]) == c["flagged_count"] for c in cases)
    assert "is_laundering" not in json.dumps(cases) and "label" not in json.dumps(cases)


def test_robustness_run(trained: Experiment, tmp_path) -> None:
    cfg = small_config(tmp_path, seeds=[1], lgbm_max_rounds=10)
    generate(cfg.raw_csv, cfg.patterns_txt, n_normal=4_000, n_accounts=300, seed=99)
    run_duckdb(cfg)
    out = robustness(trained, Experiment(cfg))
    assert len(out["models"]) == len(MAIN_MODELS) + 2
