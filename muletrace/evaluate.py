"""The final test. The test set is opened once, and every opening is written to test_log.json."""

from datetime import UTC, datetime
from typing import Any

import numpy as np

from muletrace.experiment import ABLATIONS, MAIN_MODELS, Experiment, calibrate, freeze, read_json, write_json
from muletrace.metrics import (
    calibration,
    cluster_weights,
    daily_alerts,
    interval,
    pr_auc,
    pr_curve,
    threshold_scores,
)

COMPARISONS = {
    "graph_features_gain": ("lgbm_graph", "lgbm_tabular"),
    "gnn_gain": ("gnn", "lgbm_tabular"),
    "gnn_minus_graph_features": ("gnn", "lgbm_graph"),
}


def open_test_set(exp: Experiment, reason: str | None = None) -> None:
    """Log the opening. A second opening needs a written reason, unless the first one never finished."""
    path = exp.cfg.output_dir / "test_log.json"
    log = read_json(path, [])
    finished = (exp.cfg.output_dir / "results.json").exists()
    if log and finished and not reason:
        raise SystemExit(f"The test set was already opened at {log[0]['time']}. Give a reason to open it again.")
    kind = "first opening" if not log else "continue after a stop" if not finished else "opened again"
    log.append({"time": datetime.now(UTC).isoformat(timespec="seconds"), "kind": kind, "reason": reason})
    write_json(path, log)


def clusters(exp: Experiment, rows: np.ndarray) -> np.ndarray:
    """Rows of one laundering scheme form a cluster. Other rows are grouped by sender account."""
    attempt = exp.data.attempt[rows].astype(np.int64)
    return np.where(attempt > 0, -attempt, exp.data.src[rows].astype(np.int64))


class SortedScore:
    """Weighted PR-AUC without sorting again in every bootstrap round."""

    def __init__(self, y: np.ndarray, score: np.ndarray):
        self.order = np.argsort(-score, kind="stable")
        self.y = y[self.order].astype(np.float64)
        s = score[self.order]
        self.last = np.append(np.nonzero(np.diff(s))[0], len(s) - 1)

    def pr_auc(self, weight: np.ndarray) -> float:
        w = weight[self.order]
        hits = np.cumsum(w * self.y)[self.last]
        total = np.cumsum(w)[self.last]
        precision = np.divide(hits, total, out=np.zeros_like(hits), where=total > 0)
        return float(np.sum(np.diff(hits, prepend=0.0) * precision) / max(hits[-1], 1e-12))


def score_everything(exp: Experiment) -> None:
    rows = {"test": exp.test, "tail": exp.tail}
    for model in [*MAIN_MODELS, *ABLATIONS]:
        for seed in exp.seeds_of(model):
            for part, r in rows.items():
                if len(r) and not exp.score_path(model, seed, part).exists():
                    exp.save_score(model, seed, part, exp.predict(model, seed, r))


def mean_std(values: list[float]) -> dict[str, float]:
    return {"mean": float(np.mean(values)), "std": float(np.std(values, ddof=1)) if len(values) > 1 else 0.0}


def model_metrics(exp: Experiment, model: str, frozen: dict[str, Any]) -> dict[str, Any]:
    """Metrics of one model, averaged over seeds."""
    y, day = exp.y[exp.test], exp.data.day[exp.test]
    runs = []
    for seed in exp.seeds_of(model):
        score = exp.load_score(model, seed, "test")
        fixed = frozen["models"][f"{model}_s{seed}"]
        at_threshold = threshold_scores(y, score >= fixed["threshold"])
        at_budget = threshold_scores(y, daily_alerts(score, day, exp.cfg.daily_budget))
        runs.append(
            {
                "pr_auc": pr_auc(y, score),
                "f1": at_threshold["f1"],
                "precision": at_threshold["precision"],
                "recall": at_threshold["recall"],
                "budget_precision": at_budget["precision"],
                "budget_recall": at_budget["recall"],
                "ece": calibration(y, calibrate(score, fixed))["ece"],
            }
        )
    first = exp.seeds_of(model)[0]
    score = exp.load_score(model, first, "test")
    precision, recall, _ = pr_curve(y, score)
    by_recall = np.unique(np.searchsorted(recall, np.linspace(0, 1, 101)).clip(0, len(recall) - 1))
    return {
        **{k: mean_std([r[k] for r in runs]) for k in runs[0]},
        "seeds": len(runs),
        "budget_curve": [
            {"alerts_per_day": b, **threshold_scores(y, daily_alerts(score, day, b))} for b in exp.cfg.budget_curve
        ],
        "calibration": calibration(y, calibrate(score, frozen["models"][f"{model}_s{first}"])),
        "pr_curve": [[round(float(recall[i]), 4), round(float(precision[i]), 4)] for i in by_recall],
    }


def bootstrap(exp: Experiment) -> dict[str, Any]:
    """Intervals for each model and for the difference between models, from the same random weights."""
    y, day = exp.y[exp.test], exp.data.day[exp.test]
    pattern = exp.data.pattern[exp.test]
    names = {p: (pattern == p) & (y == 1) for p in sorted(set(pattern[y == 1]))}
    models = [*MAIN_MODELS, *ABLATIONS]
    ready = {m: [SortedScore(y, exp.load_score(m, s, "test")) for s in exp.seeds_of(m)] for m in models}
    # Share of seeds that put each row into the daily alerts.
    caught = {
        m: np.mean([daily_alerts(exp.load_score(m, s, "test"), day, exp.cfg.daily_budget) for s in exp.seeds_of(m)], 0)
        for m in MAIN_MODELS
    }

    def statistics(w: np.ndarray) -> dict[str, float]:
        out = {f"pr_auc/{m}": float(np.mean([s.pr_auc(w) for s in ready[m]])) for m in models}
        for m in MAIN_MODELS:
            out[f"budget_recall/{m}"] = float(np.sum(w * y * caught[m]) / max(np.sum(w * y), 1e-12))
            for p, rows in names.items():
                n = np.sum(w[rows])
                out[f"pattern/{p}/{m}"] = float(np.sum(w[rows] * caught[m][rows]) / n) if n > 0 else float("nan")
        for label, (a, b) in COMPARISONS.items():
            out[f"diff/pr_auc/{label}"] = out[f"pr_auc/{a}"] - out[f"pr_auc/{b}"]
            out[f"diff/budget_recall/{label}"] = out[f"budget_recall/{a}"] - out[f"budget_recall/{b}"]
            for p in names:
                out[f"diff/pattern/{p}/{label}"] = out[f"pattern/{p}/{a}"] - out[f"pattern/{p}/{b}"]
        for m in ABLATIONS:
            out[f"diff/pr_auc/{m}"] = out[f"pr_auc/{m}"] - out["pr_auc/lgbm_graph"]
        return out

    value = statistics(np.ones(len(y)))
    rounds = [statistics(w) for w in cluster_weights(clusters(exp, exp.test), exp.cfg.bootstrap_rounds, seed=0)]
    result = {k: {"value": v, "ci95": interval([r[k] for r in rounds])} for k, v in value.items()}
    counts = {p or "NONE": int(rows.sum()) for p, rows in names.items()}
    schemes = {
        p or "NONE": len(np.unique(exp.data.attempt[exp.test][rows])) if p else None for p, rows in names.items()
    }
    return {"values": result, "pattern_transactions": counts, "pattern_schemes": schemes}


def tail_probe(exp: Experiment) -> dict[str, Any]:
    """Show what happens when the days after the primary period are left in the test set."""
    if len(exp.tail) == 0:
        return {"rows": 0}
    y = np.concatenate([exp.y[exp.test], exp.y[exp.tail]])
    day = np.concatenate([exp.data.day[exp.test], exp.data.day[exp.tail]]).astype(float)
    out: dict[str, Any] = {
        "rows": len(exp.tail),
        "laundering_share": float(exp.y[exp.tail].mean()),
        "share_of_test_laundering": float(exp.y[exp.tail].sum() / max(y.sum(), 1)),
        "date_only": {
            "without_tail": pr_auc(exp.y[exp.test], exp.data.day[exp.test].astype(float)),
            "with_tail": pr_auc(y, day),
        },
    }
    for m in MAIN_MODELS:
        seed = exp.seeds_of(m)[0]
        score = exp.load_score(m, seed, "test")
        both = np.concatenate([score, exp.load_score(m, seed, "tail")])
        out[m] = {"without_tail": pr_auc(exp.y[exp.test], score), "with_tail": pr_auc(y, both)}
    return out


def error_analysis(exp: Experiment, frozen: dict[str, Any]) -> list[dict[str, Any]]:
    """Where the served model misses laundering and raises false alerts, at the daily budget."""
    from muletrace.data import PAYMENT_FORMATS
    from muletrace.features import ALL_FEATURES

    rows, y = exp.test, exp.y[exp.test]
    score = exp.load_score(frozen["served_model"], frozen["served_seed"], "test")
    flagged = daily_alerts(score, exp.data.day[rows], exp.cfg.daily_budget)
    x = exp.x[rows]
    quiet = x[:, ALL_FEATURES.index("src_out_count_72h")] == 0
    amount = exp.data.amount[rows]
    slices = {f"format: {name}": exp.data.payment_format[rows] == i + 1 for i, name in enumerate(PAYMENT_FORMATS)}
    slices |= {
        "sender: no payment in last 72 h": quiet,
        "sender: active in last 72 h": ~quiet,
        "amount: under 1,000 USD": amount < 1_000,
        "amount: 1,000 to 50,000 USD": (amount >= 1_000) & (amount < 50_000),
        "amount: 50,000 USD or more": amount >= 50_000,
    }
    return [
        {
            "slice": name,
            "laundering": int(y[m].sum()),
            "missed": int((y[m] * ~flagged[m]).sum()),
            "alerts": int(flagged[m].sum()),
            "false_alerts": int(((1 - y[m]) * flagged[m]).sum()),
        }
        for name, m in slices.items()
        if m.any()
    ]


def run_final_test(exp: Experiment, reason: str | None = None) -> dict[str, Any]:
    """Freeze choices, open the test set, measure everything and save results.json."""
    frozen = freeze(exp)
    open_test_set(exp, reason)
    score_everything(exp)
    parts = {"train": exp.train, "validation": exp.val, "test": exp.test}
    results = {
        "dataset": exp.cfg.name,
        "data_kind": exp.cfg.data_kind,
        "created": datetime.now(UTC).isoformat(timespec="seconds"),
        "split": {
            k: {"rows": len(r), "laundering": int(exp.y[r].sum()), "days": (np.unique(exp.data.day[r]) + 1).tolist()}
            for k, r in parts.items()
        },
        "daily_budget": exp.cfg.daily_budget,
        "served_model": frozen["served_model"],
        "best_on_validation": frozen["best_on_validation"],
        "models": {m: model_metrics(exp, m, frozen) for m in MAIN_MODELS},
        "bootstrap": bootstrap(exp),
        "tail_probe": tail_probe(exp),
        "errors": error_analysis(exp, frozen),
        "test_log": read_json(exp.cfg.output_dir / "test_log.json"),
    }
    write_json(exp.cfg.output_dir / "results.json", results)
    return results


def robustness(source: Experiment, target: Experiment) -> dict[str, Any]:
    """Final check on another dataset: use the models as they are, then retrain with the same settings."""
    from muletrace import tabular
    from muletrace.experiment import LGBM_MODELS

    y, day = target.y[target.test], target.data.day[target.test]
    out: dict[str, Any] = {
        "dataset": target.cfg.name,
        "laundering_rate": float(y.mean()),
        "daily_budget": target.cfg.daily_budget,
        "models": {},
    }

    def measure(scores: list[np.ndarray]) -> dict[str, Any]:
        flags = [threshold_scores(y, daily_alerts(s, day, target.cfg.daily_budget)) for s in scores]
        return {
            "pr_auc": mean_std([pr_auc(y, s) for s in scores]),
            "budget_recall": mean_std([f["recall"] for f in flags]),
            "budget_precision": mean_std([f["precision"] for f in flags]),
        }

    target_dir = target.cfg.models_dir
    target_dir.mkdir(parents=True, exist_ok=True)
    for model in MAIN_MODELS:
        scores = []
        for seed in source.seeds_of(model):
            # The model file comes from the source run and the rows come from the target data.
            target.model_path(model, seed).write_bytes(source.model_path(model, seed).read_bytes())
            scores.append(target.predict(model, seed, target.test))
        out["models"][f"{model} (not retrained)"] = measure(scores)
    for name, columns in LGBM_MODELS.items():
        trials = read_json(source.cfg.output_dir / "tuning" / f"{name}.json")
        params = max(trials, key=lambda t: t["val_pr_auc"])["params"]
        train, val = target.part(target.train, columns), target.part(target.val, columns)
        scores = []
        for seed in target.cfg.seeds:
            booster = tabular.fit_lgbm(train, val, columns, params, target.cfg.lgbm_max_rounds, seed)
            scores.append(tabular.predict_lgbm(booster, target.part(target.test, columns)[0], columns))
        out["models"][f"{name} (retrained, same settings)"] = measure(scores)
    write_json(source.cfg.output_dir / "robustness.json", out)
    return out
