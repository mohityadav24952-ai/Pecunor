"""Each feature is checked on a tiny case that can be worked out by hand."""

import math

import numpy as np
import pytest
from conftest import make_data

from pecunor.features import ALL_FEATURES, GROUPS, build_features
from pecunor.history import build_ledger
from pecunor.reasons import TEXT, clearer, explain
from pecunor.sampler import PastSampler


def last_row(rows: list[tuple[int, int, int, float]]) -> dict[str, float]:
    return dict(zip(ALL_FEATURES, build_features(make_data(rows))[-1].tolist(), strict=True))


def test_first_transaction_has_no_history() -> None:
    f = last_row([(100, 0, 1, 50.0)])
    assert f["src_out_count_72h"] == 0 and f["cycle_length"] == 0
    assert math.isnan(f["src_pass_ratio"]) and math.isnan(f["src_minutes_since_in"])


def test_pass_through() -> None:
    f = last_row([(0, 5, 0, 1000.0), (30, 0, 1, 980.0)])
    assert f["src_pass_ratio"] == pytest.approx(0.98)
    assert f["src_minutes_since_in"] == 30
    assert f["src_matched_in"] == 1
    assert f["src_in_sum_24h"] == pytest.approx(math.log1p(1000))


def test_fan_in_and_fan_out_count_different_accounts() -> None:
    f = last_row([(0, 1, 9, 5.0), (1, 2, 9, 5.0), (2, 2, 9, 5.0), (3, 0, 4, 5.0), (4, 0, 5, 5.0), (10, 0, 9, 5.0)])
    assert f["dst_fan_in_24h"] == 2 and f["dst_in_count_24h"] == 3
    assert f["src_fan_out_24h"] == 2


def test_windows_drop_old_transactions() -> None:
    f = last_row([(0, 0, 1, 5.0), (2 * 1440, 0, 2, 5.0), (4 * 1440, 0, 3, 5.0)])
    assert f["src_out_count_24h"] == 0 and f["src_out_count_72h"] == 1


@pytest.mark.parametrize("length", [2, 3, 4])
def test_cycle_length(length: int) -> None:
    ring = [(i * 60, i, (i + 1) % length, 100.0) for i in range(length)]
    assert last_row(ring)["cycle_length"] == length


def test_cycle_must_follow_time() -> None:
    # 1 -> 2 happens after 2 -> 0, so money cannot have gone round.
    assert last_row([(0, 2, 0, 9.0), (60, 1, 2, 9.0), (120, 0, 1, 9.0)])["cycle_length"] == 0


def test_common_sources_finds_scatter_gather() -> None:
    f = last_row([(0, 0, 1, 9.0), (1, 0, 2, 9.0), (60, 1, 5, 9.0), (70, 2, 5, 9.0)])
    assert f["common_sources"] == 1


def test_sampler_on_a_small_graph() -> None:
    data = make_data([(0, 3, 0, 1.0), (1, 4, 3, 1.0), (2, 0, 1, 1.0), (3, 0, 1, 1.0), (9, 0, 1, 1.0), (10, 0, 1, 1.0)])
    batch = PastSampler(build_ledger(data), data.n_accounts, [10, 10]).sample(np.array([4]))
    assert sorted(batch.edge_rows.tolist()) == [0, 1, 2, 3]  # two hops, and repeated payments stay separate
    assert batch.n_nodes == 4
    assert batch.seed_nodes[:, 0].tolist() == [0, 1]


def test_sampler_handles_self_transfer() -> None:
    data = make_data([(0, 0, 0, 1.0), (5, 0, 0, 1.0)])
    batch = PastSampler(build_ledger(data), data.n_accounts, [3, 3]).sample(np.array([1]))
    assert batch.seed_nodes[:, 0].tolist() == [0, 0] and batch.n_nodes == 1


def test_every_feature_has_a_reason_text() -> None:
    assert set(TEXT) == set(ALL_FEATURES) == {n for names in GROUPS.values() for n in names}
    reasons = explain(["src_pass_ratio", "src_minutes_since_in", "log_amount"], [0.98, math.nan, 3.0], [2.0, 1.0, -1.0])
    assert [r["text"] for r in reasons] == [
        "This payment equals 98% of the money the sender received in the previous 24 hours",
        "Sender has no earlier incoming payment",
    ]
    reasons = explain(["payment_format", "same_bank", "pay_currency"], [1.0, 0.0, 0.0], [3.0, 2.0, 1.0])
    assert [r["text"] for r in reasons] == [
        "Payment type is ACH",
        "The accounts are at different banks",
        "Currency paid is unknown",
    ]


def test_old_saved_reasons_become_clearer_and_keep_their_meaning() -> None:
    # The feature counts payments in one direction only, so the sentence must not say "each other".
    old = "These two accounts had 0 payments in 72 h"
    assert clearer(old) == "The sender had not paid this receiver in the previous 72 hours"
    assert clearer("These two accounts had 3 payments in 72 h").endswith(
        "this receiver 3 times in the previous 72 hours"
    )
    assert clearer("Receiver was paid by 11 different accounts in 72 h").endswith("accounts in the previous 72 hours")
    assert clearer("Receiver was last paid 5.6 h earlier") == "Receiver was last paid 5.6 hours earlier"
    assert clearer(clearer(old)) == clearer(old)
