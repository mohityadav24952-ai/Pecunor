"""Features for each transaction, using only strictly earlier transactions.

TRANSACTION and HISTORY are "tabular": the payment itself and the plain totals on each account's own statement.
The other groups are "graph": they need to know who paid whom, or how money moved through an account.
"""

import numpy as np
from numba import get_num_threads, njit, prange

from muletrace.data import TxData
from muletrace.history import Ledger, build_ledger, past_end

HOUR = 60
DAY = 24 * HOUR
THREE_DAYS = 3 * DAY
MAX_SCAN = 500  # most recent transactions read when counting different partners
MAX_HOP = 50  # most recent transactions read per account in two-hop searches

GROUPS: dict[str, list[str]] = {
    "transaction": [
        "log_amount", "pay_currency", "recv_currency", "payment_format", "cross_currency", "same_bank", "is_self",
        "hour",
    ],
    "history": [
        "src_out_count_24h", "src_out_count_72h", "src_out_sum_24h", "dst_in_count_24h", "dst_in_count_72h",
        "dst_in_sum_24h", "src_amount_ratio", "src_minutes_since_out", "dst_minutes_since_in",
    ],
    "fan": [
        "src_fan_out_24h", "src_fan_out_72h", "src_fan_in_72h", "dst_fan_in_24h", "dst_fan_in_72h",
        "dst_fan_out_72h", "pair_count_72h",
    ],
    "flow": [
        "src_in_sum_24h", "src_pass_ratio", "src_minutes_since_in", "src_matched_in", "src_out_count_6h",
        "dst_in_count_6h", "dst_minutes_since_out",
    ],
    "cycle": ["cycle_length"],
    "neighbour": ["senders_mean_out_count", "receivers_mean_in_count", "common_sources"],
}  # fmt: skip
TABULAR = GROUPS["transaction"] + GROUPS["history"]
GRAPH_GROUPS = ["fan", "flow", "cycle", "neighbour"]
ALL_FEATURES = [name for names in GROUPS.values() for name in names]
CATEGORICAL = ["pay_currency", "recv_currency", "payment_format"]


def columns_of(groups: list[str]) -> list[str]:
    return [name for group in groups for name in GROUPS[group]]


def column_index(names: list[str]) -> np.ndarray:
    return np.array([ALL_FEATURES.index(n) for n in names])


@njit(cache=True, nogil=True)
def count_partners(partner, rows, lo, hi, me, stamp, mark):
    """Number of different accounts in rows[lo:hi], without the account itself."""
    n = 0
    for p in range(max(lo, hi - MAX_SCAN), hi):
        other = partner[rows[p]]
        if other != me and stamp[other] != mark:
            stamp[other] = mark
            n += 1
    return n


@njit(cache=True, nogil=True)
def window(minute, start, rows, account, t, width):
    """Positions of an account's transactions with t - width <= minute < t."""
    hi = past_end(minute, rows, start[account], start[account + 1], t)
    lo = past_end(minute, rows, start[account], hi, t - width)
    return lo, hi


@njit(cache=True, nogil=True)
def between(total, first, lo, hi):
    """Sum of the amounts in positions lo to hi - 1. `first` is where the account starts."""
    if hi == lo:
        return 0.0
    return total[hi - 1] - (total[lo - 1] if lo > first else 0.0)


@njit(cache=True, nogil=True)
def shortest_cycle(led, s, d, t, stamp, when, mark):
    """Length of the shortest loop that payment s -> d closes: 2, 3, 4, or 0 for none.

    The money must have left d before it came back to s, so times along the path may not go backwards.
    """
    lo, hi = window(led.minute, led.out_start, led.out_rows, d, t, THREE_DAYS)
    lo = max(lo, hi - MAX_HOP)
    for p in range(lo, hi):
        if led.dst[led.out_rows[p]] == s:
            return 2
    # Mark accounts that paid s, with the latest payment time.
    in_lo, in_hi = window(led.minute, led.in_start, led.in_rows, s, t, THREE_DAYS)
    for p in range(max(in_lo, in_hi - MAX_HOP), in_hi):
        r = led.in_rows[p]
        if led.src[r] != s:
            stamp[led.src[r]] = mark
            when[led.src[r]] = led.minute[r]  # rows are in time order, so the last write is the latest
    for p in range(lo, hi):
        r = led.out_rows[p]
        x = led.dst[r]
        if x != d and stamp[x] == mark and when[x] >= led.minute[r]:
            return 3
    for p in range(lo, hi):
        r = led.out_rows[p]
        x = led.dst[r]
        if x in (d, s):
            continue
        x_lo, x_hi = window(led.minute, led.out_start, led.out_rows, x, t, t - led.minute[r])
        for q in range(max(x_lo, x_hi - MAX_HOP), x_hi):
            r2 = led.out_rows[q]
            y = led.dst[r2]
            if y != d and y != x and stamp[y] == mark and when[y] >= led.minute[r2]:
                return 4
    return 0


@njit(cache=True, nogil=True)
def common_sources(led, s, d, t, stamp, when, mark):
    """How many accounts that paid s also paid another account that then paid d (scatter-gather shape)."""
    lo, hi = window(led.minute, led.in_start, led.in_rows, d, t, THREE_DAYS)
    for p in range(max(lo, hi - MAX_HOP), hi):
        r = led.in_rows[p]
        if led.src[r] != s and led.src[r] != d:
            stamp[led.src[r]] = mark
            when[led.src[r]] = led.minute[r]
    found = 0
    lo, hi = window(led.minute, led.in_start, led.in_rows, s, t, THREE_DAYS)
    lo = max(lo, hi - MAX_HOP)
    for p in range(lo, hi):
        source = led.src[led.in_rows[p]]
        if source in (s, d) or stamp[source] == mark + 1:
            continue
        s_lo, s_hi = window(led.minute, led.out_start, led.out_rows, source, t, THREE_DAYS)
        for q in range(max(s_lo, s_hi - MAX_HOP), s_hi):
            r = led.out_rows[q]
            middle = led.dst[r]
            if middle != s and stamp[middle] == mark and when[middle] >= led.minute[r]:
                found += 1
                break
    return found


@njit(cache=True, nogil=True)
def mean_activity(minute, partner, start, rows, account, t, other_start, other_rows):
    """Average 72 h transaction count of the accounts this account recently dealt with."""
    lo, hi = window(minute, start, rows, account, t, THREE_DAYS)
    lo = max(lo, hi - MAX_HOP)
    if hi == lo:
        return np.nan
    total = 0
    for p in range(lo, hi):
        a, b = window(minute, other_start, other_rows, partner[rows[p]], t, THREE_DAYS)
        total += b - a
    return total / (hi - lo)


@njit(cache=True, nogil=True)
def fill_row(i, led, out_sum, in_sum, x, col, stamp, when):
    """History and graph features of transaction i. `mark` values are unique to i, so stamps need no reset."""
    s, d, t, amount = led.src[i], led.dst[i], led.minute[i], led.amount[i]
    so_24, so_end = window(led.minute, led.out_start, led.out_rows, s, t, DAY)
    so_72, _ = window(led.minute, led.out_start, led.out_rows, s, t, THREE_DAYS)
    so_6, _ = window(led.minute, led.out_start, led.out_rows, s, t, 6 * HOUR)
    si_24, si_end = window(led.minute, led.in_start, led.in_rows, s, t, DAY)
    si_72, _ = window(led.minute, led.in_start, led.in_rows, s, t, THREE_DAYS)
    di_24, di_end = window(led.minute, led.in_start, led.in_rows, d, t, DAY)
    di_72, _ = window(led.minute, led.in_start, led.in_rows, d, t, THREE_DAYS)
    di_6, _ = window(led.minute, led.in_start, led.in_rows, d, t, 6 * HOUR)
    do_72, do_end = window(led.minute, led.out_start, led.out_rows, d, t, THREE_DAYS)

    # History: totals on each account's own statement.
    x[i, col] = so_end - so_24
    x[i, col + 1] = so_end - so_72
    x[i, col + 2] = np.log1p(between(out_sum, led.out_start[s], so_24, so_end))
    x[i, col + 3] = di_end - di_24
    x[i, col + 4] = di_end - di_72
    x[i, col + 5] = np.log1p(between(in_sum, led.in_start[d], di_24, di_end))
    past_total = between(out_sum, led.out_start[s], so_72, so_end)
    x[i, col + 6] = amount * (so_end - so_72) / past_total if past_total > 0 else np.nan
    x[i, col + 7] = t - led.minute[led.out_rows[so_end - 1]] if so_end > led.out_start[s] else np.nan
    x[i, col + 8] = t - led.minute[led.in_rows[di_end - 1]] if di_end > led.in_start[d] else np.nan
    col += 9

    # Fan: how many different partners.
    mark = 10 * i
    x[i, col] = count_partners(led.dst, led.out_rows, so_24, so_end, s, stamp, mark)
    x[i, col + 1] = count_partners(led.dst, led.out_rows, so_72, so_end, s, stamp, mark + 1)
    x[i, col + 2] = count_partners(led.src, led.in_rows, si_72, si_end, s, stamp, mark + 2)
    x[i, col + 3] = count_partners(led.src, led.in_rows, di_24, di_end, d, stamp, mark + 3)
    x[i, col + 4] = count_partners(led.src, led.in_rows, di_72, di_end, d, stamp, mark + 4)
    x[i, col + 5] = count_partners(led.dst, led.out_rows, do_72, do_end, d, stamp, mark + 5)
    pair = 0
    for p in range(max(so_72, so_end - MAX_SCAN), so_end):
        pair += led.dst[led.out_rows[p]] == d
    x[i, col + 6] = pair
    col += 7

    # Flow: money that came in and went out again.
    received = between(in_sum, led.in_start[s], si_24, si_end)
    matched = 0
    for p in range(max(si_24, si_end - MAX_HOP), si_end):
        r = led.in_rows[p]
        matched += led.src[r] != s and abs(led.amount[r] - amount) <= 0.05 * amount
    x[i, col] = np.log1p(received)
    x[i, col + 1] = min(amount / received, 1000.0) if received > 0 else np.nan
    x[i, col + 2] = t - led.minute[led.in_rows[si_end - 1]] if si_end > led.in_start[s] else np.nan
    x[i, col + 3] = matched
    x[i, col + 4] = so_end - so_6
    x[i, col + 5] = di_end - di_6
    x[i, col + 6] = t - led.minute[led.out_rows[do_end - 1]] if do_end > led.out_start[d] else np.nan
    col += 7

    x[i, col] = shortest_cycle(led, s, d, t, stamp, when, mark + 6) if s != d else 0
    x[i, col + 1] = mean_activity(led.minute, led.src, led.in_start, led.in_rows, s, t, led.out_start, led.out_rows)
    x[i, col + 2] = mean_activity(led.minute, led.dst, led.out_start, led.out_rows, d, t, led.in_start, led.in_rows)
    x[i, col + 3] = common_sources(led, s, d, t, stamp, when, mark + 7) if s != d else 0


@njit(cache=True, parallel=True)
def fill_all(led, out_sum, in_sum, x, col, n_accounts, n_threads):
    n = len(led.minute)
    for k in prange(n_threads):
        stamp = np.full(n_accounts, -1, np.int64)
        when = np.zeros(n_accounts, np.int64)
        for i in range(k * n // n_threads, (k + 1) * n // n_threads):
            fill_row(i, led, out_sum, in_sum, x, col, stamp, when)


@njit(cache=True)
def running_sum(amount, start, rows):
    """Running total of each account's transactions. It restarts for every account."""
    total = np.empty(len(rows))
    for account in range(len(start) - 1):
        value = 0.0
        for p in range(start[account], start[account + 1]):
            value += amount[rows[p]]
            total[p] = value
    return total


def build_features(data: TxData, ledger: Ledger | None = None) -> np.ndarray:
    """Return a float32 matrix with one row per transaction and columns ALL_FEATURES."""
    led = ledger or build_ledger(data)
    x = np.empty((len(data), len(ALL_FEATURES)), dtype=np.float32)
    simple = {
        "log_amount": np.log1p(data.amount),
        "pay_currency": data.pay_currency,
        "recv_currency": data.recv_currency,
        "payment_format": data.payment_format,
        "cross_currency": data.pay_currency != data.recv_currency,
        "same_bank": data.same_bank,
        "is_self": data.src == data.dst,
        "hour": data.minute // 60 % 24,
    }
    for j, name in enumerate(GROUPS["transaction"]):
        x[:, j] = simple[name]
    out_sum, in_sum = (
        running_sum(led.amount, led.out_start, led.out_rows),
        running_sum(led.amount, led.in_start, led.in_rows),
    )
    fill_all(led, out_sum, in_sum, x, len(simple), data.n_accounts, get_num_threads())
    return x
