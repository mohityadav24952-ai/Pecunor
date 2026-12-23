"""Past-only neighbour sampling for the GNN.

For each scored transaction (the "seed") we take the most recent transactions of its two accounts, then the most
recent transactions of the accounts found, all strictly earlier than the seed. Each seed gets its own small graph.
"""

from dataclasses import dataclass

import numpy as np
from numba import get_num_threads, njit, prange

from muletrace.history import Ledger, past_end


@dataclass
class SubgraphBatch:
    """Small graphs joined into one big graph. Nodes 2k and 2k+1 of `seed_nodes` belong to seed k."""

    edge_index: np.ndarray  # shape (2, edges), node numbers inside the batch
    edge_rows: np.ndarray  # transaction row of each edge
    edge_seed: np.ndarray  # which seed each edge belongs to
    seed_nodes: np.ndarray  # shape (2, seeds): sender node, receiver node
    n_nodes: int


@njit(cache=True, nogil=True)
def sample_one(led, seed, k, fanout, nodes, edges, rows, stamp, local, edge_stamp, tag):
    """Fill the graph of one seed. Returns (node count, edge count)."""
    t = led.minute[seed]
    nodes[k, 0] = led.src[seed]
    stamp[led.src[seed]] = tag
    local[led.src[seed]] = 0
    n_nodes = 1
    if led.dst[seed] != led.src[seed]:
        nodes[k, 1] = led.dst[seed]
        stamp[led.dst[seed]] = tag
        local[led.dst[seed]] = 1
        n_nodes = 2
    n_edges, first = 0, 0
    for hop in range(len(fanout)):
        last = n_nodes
        for v in range(first, last):
            account = nodes[k, v]
            for start, order in ((led.out_start, led.out_rows), (led.in_start, led.in_rows)):
                hi = past_end(led.minute, order, start[account], start[account + 1], t)
                for p in range(max(start[account], hi - fanout[hop]), hi):
                    r = order[p]
                    if edge_stamp[r] == tag:
                        continue
                    edge_stamp[r] = tag
                    for end in (led.src[r], led.dst[r]):
                        if stamp[end] != tag:
                            stamp[end] = tag
                            local[end] = n_nodes
                            nodes[k, n_nodes] = end
                            n_nodes += 1
                    edges[k, n_edges, 0] = local[led.src[r]]
                    edges[k, n_edges, 1] = local[led.dst[r]]
                    rows[k, n_edges] = r
                    n_edges += 1
        first = last
    return n_nodes, n_edges


@njit(cache=True, parallel=True, nogil=True)
def sample_many(led, seeds, fanout, max_edges, stamps, locals_, edge_stamps, tag):
    n, n_threads = len(seeds), len(stamps)
    nodes = np.empty((n, max_edges + 2), np.int32)
    edges = np.empty((n, max_edges, 2), np.int32)
    rows = np.empty((n, max_edges), np.int64)
    counts = np.zeros((n, 2), np.int64)
    for w in prange(n_threads):
        for k in range(w * n // n_threads, (w + 1) * n // n_threads):
            counts[k] = sample_one(
                led, seeds[k], k, fanout, nodes, edges, rows, stamps[w], locals_[w], edge_stamps[w], tag + k
            )
    return edges, rows, counts


class PastSampler:
    def __init__(self, ledger: Ledger, n_accounts: int, fanout: list[int]):
        threads = get_num_threads()
        self.ledger = ledger
        self.fanout = np.array(fanout, dtype=np.int64)
        # Each node gives up to 2 * fanout edges, and each edge can add one node.
        total, frontier = 0, 2
        for size in fanout:
            frontier *= 2 * size
            total += frontier
        self.max_edges = total
        self.stamps = np.full((threads, n_accounts), -1, np.int64)
        self.locals = np.zeros((threads, n_accounts), np.int32)
        self.edge_stamps = np.full((threads, len(ledger.minute)), -1, np.int64)
        self.tag = 0

    def sample(self, seeds: np.ndarray) -> SubgraphBatch:
        seeds = seeds.astype(np.int64)
        edges, rows, counts = sample_many(
            self.ledger, seeds, self.fanout, self.max_edges, self.stamps, self.locals, self.edge_stamps, self.tag
        )
        self.tag += len(seeds)
        offset = np.concatenate([[0], np.cumsum(counts[:, 0])])
        used = np.arange(self.max_edges) < counts[:, 1:2]
        edge_seed = np.repeat(np.arange(len(seeds)), counts[:, 1])
        edge_index = (edges[used] + offset[edge_seed][:, None]).T.astype(np.int64)
        is_self = self.ledger.src[seeds] == self.ledger.dst[seeds]
        seed_nodes = np.stack([offset[:-1], offset[:-1] + ~is_self]).astype(np.int64)
        return SubgraphBatch(edge_index, rows[used], edge_seed, seed_nodes, int(offset[-1]))
