"""Acceptance test A7."""

import numpy as np
import pytest
from sklearn.metrics import average_precision_score, f1_score

from muletrace.cases import group_alerts
from muletrace.evaluate import SortedScore
from muletrace.metrics import best_f1_threshold, calibration, cluster_weights, daily_alerts, pr_auc, threshold_scores


@pytest.fixture
def scores() -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    rng = np.random.default_rng(0)
    y = (rng.random(2_000) < 0.05).astype(int)
    return y, np.round(rng.random(2_000) + 0.3 * y, 2), rng.poisson(1.0, 2_000).astype(float)


def test_pr_auc_matches_scikit_learn(scores: tuple[np.ndarray, np.ndarray, np.ndarray]) -> None:
    y, s, w = scores
    assert pr_auc(y, s) == pytest.approx(average_precision_score(y, s))
    expected = average_precision_score(y, s, sample_weight=w)
    assert pr_auc(y, s, w) == pytest.approx(expected)
    assert SortedScore(y, s).pr_auc(w) == pytest.approx(expected)


def test_pr_auc_by_hand() -> None:
    # Hits at rank 1 and rank 3: (1/1 + 2/3) / 2
    assert pr_auc(np.array([1, 0, 1, 0]), np.array([0.9, 0.8, 0.7, 0.1])) == pytest.approx(5 / 6)


def test_threshold_and_f1(scores: tuple[np.ndarray, np.ndarray, np.ndarray]) -> None:
    y, s, _ = scores
    best = threshold_scores(y, s >= best_f1_threshold(y, s))["f1"]
    assert best == pytest.approx(max(f1_score(y, s >= t) for t in np.unique(s)))


def test_daily_budget_is_applied_per_day() -> None:
    flagged = daily_alerts(np.array([0.9, 0.8, 0.7, 0.1, 0.2]), np.array([0, 0, 0, 1, 1]), 1)
    assert flagged.tolist() == [True, False, False, False, True]


def test_calibration_of_perfect_probabilities() -> None:
    rng = np.random.default_rng(1)
    p = rng.random(50_000) ** 4
    assert calibration((rng.random(50_000) < p).astype(int), p)["ece"] < 0.01


def test_bootstrap_keeps_clusters_together() -> None:
    cluster = np.array([5, 5, -2, -2, -2, 9])
    for w in cluster_weights(cluster, 20, seed=0):
        assert w[0] == w[1] and w[2] == w[3] == w[4]


def test_alerts_are_grouped_by_account_and_time() -> None:
    src, dst = np.array([1, 2, 7, 1]), np.array([2, 3, 8, 4])
    minute = np.array([0, 10, 20, 10_000])  # the last one is more than 72 h later
    assert sorted(map(sorted, group_alerts(src, dst, minute))) == [[0, 1], [2], [3]]
