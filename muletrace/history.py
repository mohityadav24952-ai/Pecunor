"""The past-only rule, in one place.

`Ledger` keeps the transactions of each account in time order. `past_end` finds the first one that is not strictly
earlier than minute t. Features and the GNN sampler both read only what comes before that position.
"""

from typing import NamedTuple

import numpy as np
from numba import njit

from muletrace.data import TxData


class Ledger(NamedTuple):
    minute: np.ndarray
    src: np.ndarray
    dst: np.ndarray
    amount: np.ndarray
    out_start: np.ndarray  # rows of account a are out_rows[out_start[a] : out_start[a + 1]]
    out_rows: np.ndarray
    in_start: np.ndarray
    in_rows: np.ndarray


def group_rows(accounts: np.ndarray, n_accounts: int) -> tuple[np.ndarray, np.ndarray]:
    """Row numbers grouped by account. A stable sort keeps time order inside each group."""
    rows = np.argsort(accounts, kind="stable").astype(np.int64)
    start = np.concatenate([[0], np.cumsum(np.bincount(accounts, minlength=n_accounts))]).astype(np.int64)
    return start, rows


def build_ledger(data: TxData) -> Ledger:
    assert np.all(np.diff(data.minute) >= 0), "transactions must be sorted by time"
    out_start, out_rows = group_rows(data.src, data.n_accounts)
    in_start, in_rows = group_rows(data.dst, data.n_accounts)
    return Ledger(
        data.minute.astype(np.int64), data.src.astype(np.int32), data.dst.astype(np.int32),
        data.amount.astype(np.float64), out_start, out_rows, in_start, in_rows,
    )  # fmt: skip


@njit(cache=True, nogil=True)
def past_end(minute: np.ndarray, rows: np.ndarray, lo: int, hi: int, t: int) -> int:
    """First position in rows[lo:hi] whose minute is >= t. Everything before it is strictly in the past."""
    while lo < hi:
        mid = (lo + hi) // 2
        if minute[rows[mid]] < t:
            lo = mid + 1
        else:
            hi = mid
    return lo
