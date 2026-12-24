"""Metrics for very rare positives. Every function accepts row weights, which the bootstrap needs."""

from typing import Any

import numpy as np


def pr_curve(
    y: np.ndarray, score: np.ndarray, weight: np.ndarray | None = None
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Precision and recall at each different score, from high to low. Equal scores are handled together."""
    order = np.argsort(-score, kind="stable")
    y, score = y[order], score[order]
    w = np.ones(len(y)) if weight is None else weight[order]
    last = np.append(np.nonzero(np.diff(score))[0], len(score) - 1)
    hits = np.cumsum(w * y)[last]
    flagged = np.cumsum(w)[last]
    precision = np.divide(hits, flagged, out=np.zeros_like(hits), where=flagged > 0)
    recall = hits / hits[-1] if hits[-1] > 0 else np.zeros_like(hits)
    return precision, recall, score[last]


def pr_auc(y: np.ndarray, score: np.ndarray, weight: np.ndarray | None = None) -> float:
    """Average precision: the sum of precision times the step in recall."""
    precision, recall, _ = pr_curve(y, score, weight)
    return float(np.sum(np.diff(recall, prepend=0.0) * precision))


def best_f1_threshold(y: np.ndarray, score: np.ndarray, weight: np.ndarray | None = None) -> float:
    """Score threshold with the best F1. Call this on validation data only."""
    precision, recall, threshold = pr_curve(y, score, weight)
    total = precision + recall
    f1 = np.divide(2 * precision * recall, total, out=np.zeros_like(total), where=total > 0)
    return float(threshold[int(np.argmax(f1))])


def threshold_scores(y: np.ndarray, flagged: np.ndarray) -> dict[str, float]:
    hits = float(np.sum(flagged & (y == 1)))
    precision = hits / max(float(flagged.sum()), 1.0)
    recall = hits / max(float(y.sum()), 1.0)
    f1 = 2 * precision * recall / (precision + recall) if hits else 0.0
    return {"precision": precision, "recall": recall, "f1": f1}


def daily_alerts(score: np.ndarray, day: np.ndarray, budget: int) -> np.ndarray:
    """Flag the `budget` highest scores of each day."""
    flagged = np.zeros(len(score), dtype=bool)
    for d in np.unique(day):
        rows = np.nonzero(day == d)[0]
        flagged[rows[np.argsort(-score[rows], kind="stable")[:budget]]] = True
    return flagged


def calibration(y: np.ndarray, p: np.ndarray, bins: int = 10) -> dict[str, Any]:
    """Compare predicted risk with the real rate. Bins hold equal numbers of rows, highest risk split finer."""
    edges = np.unique(np.quantile(p, np.append(1 - np.geomspace(1, 1e-4, bins), 1.0)))
    which = np.clip(np.searchsorted(edges, p, side="right") - 1, 0, max(len(edges) - 2, 0))
    table = []
    error = 0.0
    for b in np.unique(which):
        rows = which == b
        predicted, actual = float(p[rows].mean()), float(y[rows].mean())
        error += rows.mean() * abs(predicted - actual)
        table.append({"rows": int(rows.sum()), "predicted": predicted, "actual": actual})
    return {"brier": float(np.mean((p - y) ** 2)), "ece": float(error), "bins": table}


def cluster_weights(cluster: np.ndarray, rounds: int, seed: int) -> Any:
    """Poisson bootstrap: every cluster gets one random weight, so related rows are kept or dropped together."""
    rng = np.random.default_rng(seed)
    _, code = np.unique(cluster, return_inverse=True)
    n = int(code.max()) + 1
    for _ in range(rounds):
        yield rng.poisson(1.0, n).astype(np.float64)[code]


def interval(values: list[float]) -> list[float]:
    return [float(v) for v in np.nanpercentile(values, [2.5, 97.5])]
