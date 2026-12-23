"""Acceptance tests A4 and A5. If one of these fails, no result can be trusted."""

import numpy as np
import pytest
from conftest import random_data

from muletrace.features import build_features
from muletrace.history import build_ledger
from muletrace.sampler import PastSampler

CUT = 3 * 1440


def test_deleting_the_future_changes_nothing() -> None:
    data = random_data()
    full = build_features(data)
    past = np.nonzero(data.minute <= CUT)[0]
    np.testing.assert_array_equal(full[past], build_features(data.take(past)))


def test_changing_the_future_changes_nothing() -> None:
    data = random_data()
    full = build_features(data)
    changed = data.take(np.arange(len(data)))
    later = changed.minute > CUT
    changed.amount[later] *= 1000
    changed.src[later] = 1
    changed.dst[later] = 2
    np.testing.assert_array_equal(full[~later], build_features(changed)[~later])


def test_changing_the_past_does_change_features() -> None:
    """Guards against a test that passes because features ignore history."""
    data = random_data()
    changed = data.take(np.arange(len(data)))
    changed.amount[changed.minute < 1440] *= 1000
    later = data.minute > 1440
    assert not np.array_equal(build_features(data)[later], build_features(changed)[later], equal_nan=True)


def test_same_minute_is_not_visible() -> None:
    data = random_data()
    minute = data.minute[len(data) // 2]
    same = np.nonzero(data.minute == minute)[0]
    assert len(same) > 1
    keep = np.nonzero((data.minute != minute) | (np.arange(len(data)) == same[0]))[0]
    alone = build_features(data.take(keep))[np.nonzero(keep == same[0])[0][0]]
    np.testing.assert_array_equal(alone, build_features(data)[same[0]])


def test_labels_are_never_read() -> None:
    data = random_data()
    before = build_features(data)
    data.label[:] = 1
    np.testing.assert_array_equal(before, build_features(data))


@pytest.mark.parametrize("fanout", [[4, 2], [10, 5]])
def test_sampler_returns_only_the_past(fanout: list[int]) -> None:
    data = random_data()
    seeds = np.arange(0, len(data), 7)
    batch = PastSampler(build_ledger(data), data.n_accounts, fanout).sample(seeds)
    assert len(batch.edge_rows) > 0
    assert np.all(data.minute[batch.edge_rows] < data.minute[seeds][batch.edge_seed])


def test_sampler_ignores_the_future() -> None:
    data = random_data()
    past = np.nonzero(data.minute <= CUT)[0]
    seeds = past[-200:]
    full = PastSampler(build_ledger(data), data.n_accounts, [5, 3]).sample(seeds)
    short = PastSampler(build_ledger(data.take(past)), data.n_accounts, [5, 3]).sample(seeds)
    np.testing.assert_array_equal(full.edge_rows, short.edge_rows)
    np.testing.assert_array_equal(full.edge_index, short.edge_index)
