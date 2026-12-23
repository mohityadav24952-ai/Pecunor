"""Write measured results into README.md and docs/MODEL_CARD.md. Usage: python scripts/fill_results.py <results.json>"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NAMES = {
    "rules": "Rules",
    "logistic": "Logistic Regression",
    "lgbm_tabular": "LightGBM, tabular",
    "lgbm_graph": "LightGBM, tabular + graph",
    "gnn": "GNN",
}


def table(results: dict) -> str:
    lines = [
        f"Dataset: {results['dataset']} (synthetic). Test opened: {results['test_log'][0]['time']}. "
        f"Budget: {results['daily_budget']} alerts per day.",
        "",
        "| Model | PR-AUC (95% interval) | F1 | Precision at budget | Recall at budget | Seeds |",
        "|---|---|---|---|---|---|",
    ]
    values = results["bootstrap"]["values"]
    for key, name in NAMES.items():
        m, (low, high) = results["models"][key], values[f"pr_auc/{key}"]["ci95"]
        cells = [f"{m[k]['mean']:.3f} ± {m[k]['std']:.3f}" for k in ("f1", "budget_precision", "budget_recall")]
        lines.append(
            f"| {name} | {m['pr_auc']['mean']:.3f} ({low:.3f} to {high:.3f}) | {' | '.join(cells)} | {m['seeds']} |"
        )
    lines.append("")
    for key, text in {
        "graph_features_gain": "Graph features added to LightGBM",
        "gnn_gain": "GNN instead of tabular LightGBM",
        "gnn_minus_graph_features": "GNN against LightGBM with graph features",
    }.items():
        d = values[f"diff/pr_auc/{key}"]
        clear = "clear" if d["ci95"][0] > 0 or d["ci95"][1] < 0 else "not clear, the interval includes zero"
        lines.append(f"- {text}: PR-AUC {d['value']:+.3f} ({d['ci95'][0]:+.3f} to {d['ci95'][1]:+.3f}), {clear}.")
    return "\n".join(lines)


def main() -> None:
    results = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    if results["data_kind"] == "sample":
        sys.exit("Refused: sample results are not model performance.")
    for path in (ROOT / "README.md", ROOT / "docs/MODEL_CARD.md"):
        text = path.read_text(encoding="utf-8")
        new = f"<!-- results:start -->\n{table(results)}\n<!-- results:end -->"
        path.write_text(
            re.sub(r"<!-- results:start -->.*?<!-- results:end -->", lambda _, new=new: new, text, flags=re.S),
            encoding="utf-8",
            newline="\n",
        )


if __name__ == "__main__":
    main()
