"""Charts for the reports. The dashboard uses the same colour for the same model."""

from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

COLOURS = {"rules": "#767676", "logistic": "#d28e05", "lgbm_tabular": "#257de0", "lgbm_graph": "#e2611f",
           "gnn": "#00a888"}  # fmt: skip
NAMES = {"rules": "Rules", "logistic": "Logistic Regression", "lgbm_tabular": "LightGBM, tabular",
         "lgbm_graph": "LightGBM, tabular + graph", "gnn": "GNN"}  # fmt: skip


def save(fig: Any, path: Path, sample: bool) -> None:
    if sample:
        fig.text(0.5, 0.005, "Fake sample data. This is not model performance.", ha="center", color="#B00020")
    for ax in fig.axes:
        ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(path, dpi=130)
    plt.close(fig)


def result_plots(results: dict[str, Any], folder: Path) -> None:
    sample = results["data_kind"] == "sample"
    models = results["models"]

    fig, ax = plt.subplots(figsize=(7, 4.5))
    for name, m in models.items():
        ax.plot(
            *zip(*m["pr_curve"], strict=True), color=COLOURS[name], label=f"{NAMES[name]} ({m['pr_auc']['mean']:.3f})"
        )
    ax.set(xlabel="Recall", ylabel="Precision", title="Precision and recall on the test days", ylim=(0, 1.02))
    ax.legend(title="PR-AUC", frameon=False)
    save(fig, folder / "pr_curve.png", sample)

    fig, ax = plt.subplots(figsize=(7, 4.5))
    for name, m in models.items():
        points = [(p["alerts_per_day"], p["recall"]) for p in m["budget_curve"]]
        ax.plot(*zip(*points, strict=True), marker="o", color=COLOURS[name], label=NAMES[name])
    ax.set(
        xlabel="Alerts per day", ylabel="Share of laundering found", title="What a larger team would find", ylim=(0, 1)
    )
    ax.legend(frameon=False)
    save(fig, folder / "budget_curve.png", sample)

    boot = results["bootstrap"]
    patterns = list(boot["pattern_transactions"])
    shown = ["lgbm_tabular", "lgbm_graph", "gnn"]
    fig, ax = plt.subplots(figsize=(8, 5))
    for k, name in enumerate(shown):
        keys = [f"pattern/{'' if p == 'NONE' else p}/{name}" for p in patterns]
        values = [boot["values"][key]["value"] for key in keys]
        ax.barh(
            [i + (k - 1) * 0.27 for i in range(len(patterns))], values, 0.25, color=COLOURS[name], label=NAMES[name]
        )
    ax.set_yticks(range(len(patterns)), [f"{p.title()} (n={boot['pattern_transactions'][p]})" for p in patterns])
    ax.invert_yaxis()
    ax.set(
        xlabel=f"Recall at {results['daily_budget']} alerts per day", xlim=(0, 1), title="Recall by laundering pattern"
    )
    ax.legend(frameon=False, loc="upper center", bbox_to_anchor=(0.45, -0.12), ncol=3)  # below, so no bar is hidden
    save(fig, folder / "pattern_recall.png", sample)

    fig, ax = plt.subplots(figsize=(5, 5))
    bins = models[results["served_model"]]["calibration"]["bins"]
    ax.plot([1e-6, 1], [1e-6, 1], color="#767676", linestyle="--", label="Perfect")
    ax.plot([b["predicted"] for b in bins], [max(b["actual"], 1e-6) for b in bins], marker="o", color="#0072B2",
            label=NAMES[results["served_model"]])  # fmt: skip
    ax.set(xscale="log", yscale="log", xlabel="Predicted risk", ylabel="Actual laundering rate", title="Calibration")
    ax.legend(frameon=False)
    save(fig, folder / "calibration.png", sample)
