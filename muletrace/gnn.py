"""Model 5: a graph neural network that classifies transactions (edges).

- The graph is a directed multigraph: repeated payments between two accounts stay separate edges.
- Two GINE layers per step, one along the payment direction and one against it, so an account hears from the accounts
  that paid it and from the accounts it paid.
- The final classifier also gets the same tabular features as model 3. The only thing it does not get is the
  hand-made graph features of model 4.
"""

import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import numpy as np
import torch
from torch import Tensor, nn
from torch_geometric.nn import GINEConv

from muletrace.data import CURRENCIES, PAYMENT_FORMATS, TxData
from muletrace.features import CATEGORICAL, TABULAR, column_index
from muletrace.history import Ledger
from muletrace.metrics import pr_auc
from muletrace.sampler import PastSampler, SubgraphBatch

NUMBERS = [n for n in TABULAR if n not in CATEGORICAL]
SPARSE_NAMES = [n for n in NUMBERS if "count" in n or "minutes" in n or "ratio" in n]


def mlp(size_in: int, size_out: int) -> nn.Sequential:
    return nn.Sequential(nn.Linear(size_in, size_out), nn.ReLU(), nn.Linear(size_out, size_out))


class EdgeGNN(nn.Module):
    def __init__(self, hidden: int = 64, layers: int = 2, dropout: float = 0.1):
        super().__init__()
        self.role = nn.Embedding(3, hidden)  # 0 other account, 1 sender of the seed, 2 receiver of the seed
        self.currency = nn.Embedding(len(CURRENCIES) + 1, 8)
        self.format = nn.Embedding(len(PAYMENT_FORMATS) + 1, 8)
        self.edge_in = nn.Linear(2 + 24, hidden)  # amount, age and three embeddings
        self.forward_convs = nn.ModuleList(GINEConv(mlp(hidden, hidden)) for _ in range(layers))
        self.reverse_convs = nn.ModuleList(GINEConv(mlp(hidden, hidden)) for _ in range(layers))
        self.norms = nn.ModuleList(nn.LayerNorm(hidden) for _ in range(layers))
        self.edge_updates = nn.ModuleList(mlp(3 * hidden, hidden) for _ in range(layers))
        self.out = nn.Sequential(
            nn.Linear(2 * hidden + 2 * len(NUMBERS) + 24, hidden), nn.ReLU(), nn.Dropout(dropout),
            nn.Linear(hidden, hidden // 2), nn.ReLU(), nn.Linear(hidden // 2, 1),
        )  # fmt: skip

    def codes(self, codes: Tensor) -> Tensor:
        """Columns: pay currency, receive currency, payment format."""
        return torch.cat([self.currency(codes[:, 0]), self.currency(codes[:, 1]), self.format(codes[:, 2])], dim=1)

    def forward(self, b: dict[str, Tensor]) -> Tensor:
        h = self.role(b["role"])
        e = self.edge_in(torch.cat([b["edge_numbers"], self.codes(b["edge_codes"])], dim=1))
        src, dst = b["edge_index"]
        back = b["edge_index"].flip(0)
        for forward, reverse, norm, update in zip(
            self.forward_convs, self.reverse_convs, self.norms, self.edge_updates, strict=True
        ):
            h = h + torch.relu(norm(forward(h, b["edge_index"], e) + reverse(h, back, e)))
            e = e + update(torch.cat([h[src], h[dst], e], dim=1))
        sender, receiver = b["seed_nodes"]
        own = torch.cat([b["numbers"], self.codes(b["codes"])], dim=1)
        return self.out(torch.cat([h[sender], h[receiver], own], dim=1)).squeeze(1)


class BatchBuilder:
    """Turn transaction rows into model input. Scaling values come from training rows only."""

    def __init__(self, data: TxData, x: np.ndarray, ledger: Ledger, train_rows: np.ndarray, fanout: list[int]):
        self.sampler = PastSampler(ledger, data.n_accounts, fanout)
        self.minute = data.minute
        self.codes = np.stack([data.pay_currency, data.recv_currency, data.payment_format], axis=1).astype(np.int64)
        self.log_amount = np.log1p(data.amount).astype(np.float32)
        self.x, self.columns = x, column_index(NUMBERS)
        self.squash = np.array([n in SPARSE_NAMES for n in NUMBERS])
        sample = self._numbers(train_rows[:: max(1, len(train_rows) // 500_000)])
        self.mean = np.nanmean(sample, axis=0)
        self.std = np.nanstd(sample, axis=0) + 1e-6

    def _numbers(self, rows: np.ndarray) -> np.ndarray:
        values = self.x[rows][:, self.columns]
        values[:, self.squash] = np.log1p(np.maximum(values[:, self.squash], 0))
        return values

    def set_scaling(self, mean: np.ndarray, std: np.ndarray) -> None:
        self.mean, self.std = mean, std

    def build(self, rows: np.ndarray, device: torch.device) -> dict[str, Tensor]:
        g: SubgraphBatch = self.sampler.sample(rows)
        role = np.zeros(g.n_nodes, np.int64)
        role[g.seed_nodes[1]] = 2
        role[g.seed_nodes[0]] = 1
        age = (self.minute[rows][g.edge_seed] - self.minute[g.edge_rows]).astype(np.float32)
        numbers = (self._numbers(rows) - self.mean) / self.std
        missing = np.isnan(numbers)
        arrays = {
            "role": role,
            "edge_index": g.edge_index,
            # Age is relative to the seed, so the model never sees a date.
            "edge_numbers": np.stack([self.log_amount[g.edge_rows] / 10, np.log1p(age) / 8], axis=1),
            "edge_codes": self.codes[g.edge_rows],
            "seed_nodes": g.seed_nodes,
            "numbers": np.concatenate([np.where(missing, 0, numbers), missing], axis=1).astype(np.float32),
            "codes": self.codes[rows],
        }
        return {k: torch.from_numpy(v).to(device) for k, v in arrays.items()}


def gnn_search_space(rng: np.random.Generator) -> dict[str, float]:
    return {
        "hidden": int(rng.choice([32, 64, 96])),
        "layers": int(rng.choice([2, 3])),
        "dropout": float(rng.uniform(0, 0.3)),
        "lr": float(10 ** rng.uniform(-3.3, -2)),
        "positive_weight": float(10 ** rng.uniform(0, 1)),
    }


def pick_device() -> torch.device:
    return torch.device("cuda" if torch.cuda.is_available() else "cpu")


@torch.no_grad()
def predict_gnn(model: EdgeGNN, builder: BatchBuilder, rows: np.ndarray, batch_size: int) -> np.ndarray:
    model.eval()
    device = next(model.parameters()).device
    parts = [
        torch.sigmoid(model(builder.build(rows[i : i + batch_size], device))).cpu().numpy()
        for i in range(0, len(rows), batch_size)
    ]
    return np.concatenate(parts)


def train_gnn(
    builder: BatchBuilder,
    label: np.ndarray,
    train_rows: np.ndarray,
    val_rows: np.ndarray,
    params: dict[str, float],
    epochs: int,
    batch_size: int,
    negative_rate: float,
    seed: int,
    checkpoint: Path,
    patience: int = 5,
    check_time: Callable[[], None] = lambda: None,
) -> tuple[EdgeGNN, dict[str, Any]]:
    """Train and keep the epoch with the best validation PR-AUC.

    Each epoch uses every laundering row and a new random share of normal rows. The state is saved after each epoch,
    so a stopped Kaggle session continues from the last finished epoch.
    """
    device = pick_device()
    torch.manual_seed(seed)
    model = EdgeGNN(int(params["hidden"]), int(params["layers"]), params["dropout"]).to(device)
    optimizer = torch.optim.Adam(model.parameters(), lr=params["lr"], weight_decay=1e-5)
    loss_fn = nn.BCEWithLogitsLoss(pos_weight=torch.tensor(params["positive_weight"], device=device))
    y = label.astype(np.float32)
    positive, negative = train_rows[y[train_rows] == 1], train_rows[y[train_rows] == 0]

    # Validation also uses a fixed share of normal rows. Weights restore the true laundering rate in the metric.
    val_rng = np.random.default_rng(0)
    keep = (y[val_rows] == 1) | (val_rng.random(len(val_rows)) < negative_rate)
    val_part = val_rows[keep]
    val_weight = np.where(y[val_part] == 1, 1.0, 1.0 / negative_rate)

    state: dict[str, Any] = {"epoch": 0, "best": -1.0, "best_epoch": 0, "history": [], "seconds": 0.0}
    best_model = model.state_dict()
    if checkpoint.exists():
        saved = torch.load(checkpoint, map_location=device, weights_only=True)
        model.load_state_dict(saved["model"])
        optimizer.load_state_dict(saved["optimizer"])
        state, best_model = saved["state"], saved["best_model"]

    while state["epoch"] < epochs and state["epoch"] - state["best_epoch"] < patience:
        check_time()
        started = time.time()
        epoch = state["epoch"] + 1
        rng = np.random.default_rng([seed, epoch])
        part = rng.choice(negative, int(len(negative) * negative_rate), replace=False)
        rows = rng.permutation(np.concatenate([positive, part]))
        torch.manual_seed(seed * 1000 + epoch)
        model.train()
        total = 0.0
        for i in range(0, len(rows), batch_size):
            batch = rows[i : i + batch_size]
            loss = loss_fn(model(builder.build(batch, device)), torch.from_numpy(y[batch]).to(device))
            optimizer.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            total += float(loss.detach()) * len(batch)
        score = pr_auc(y[val_part], predict_gnn(model, builder, val_part, batch_size), val_weight)
        state["epoch"] = epoch
        state["seconds"] += time.time() - started
        state["history"].append({"epoch": epoch, "loss": total / len(rows), "val_pr_auc": score})
        if score > state["best"]:
            state["best"], state["best_epoch"] = score, epoch
            best_model = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
        checkpoint.parent.mkdir(parents=True, exist_ok=True)
        temporary = checkpoint.with_suffix(".tmp")
        torch.save(
            {"model": model.state_dict(), "optimizer": optimizer.state_dict(), "state": state,
             "best_model": best_model}, temporary,
        )  # fmt: skip
        temporary.replace(checkpoint)
        print(f"  epoch {epoch}: loss {total / len(rows):.4f}, val PR-AUC {score:.4f}", flush=True)
    model.load_state_dict(best_model)
    return model, state


def save_gnn(model: EdgeGNN, params: dict[str, float], builder: BatchBuilder, path: Path) -> None:
    torch.save(
        {"model": model.state_dict(), "params": params, "mean": builder.mean.tolist(), "std": builder.std.tolist()},
        path,
    )


def load_gnn(path: Path, builder: BatchBuilder) -> EdgeGNN:
    saved = torch.load(path, map_location=pick_device(), weights_only=True)
    params = saved["params"]
    model = EdgeGNN(int(params["hidden"]), int(params["layers"]), params["dropout"]).to(pick_device())
    model.load_state_dict(saved["model"])
    builder.set_scaling(np.array(saved["mean"]), np.array(saved["std"]))
    return model
