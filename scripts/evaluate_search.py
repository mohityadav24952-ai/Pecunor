"""Compare keyword, meaning and combined search on fixed questions. Writes eval/search_results.json."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).parents[1]
sys.path.insert(0, str(ROOT))

from server.assistant.search import Library  # noqa: E402


def measure() -> dict:
    library = Library()
    questions = json.loads((ROOT / "eval/search_questions.json").read_text(encoding="utf-8"))["questions"]
    result: dict = {"questions": len(questions), "notes": len(library.ids), "human_checked": False, "methods": {}}
    for how in ("keyword", "meaning", "both"):
        ranks = []
        for q in questions:
            found = library.search(q["q"], top=len(library.ids), how=how)
            ranks.append(next((i + 1 for i, d in enumerate(found) if d in q["right"]), None))
        result["methods"][how] = {
            "right_at_1": sum(r == 1 for r in ranks),
            "right_in_top_3": sum(r is not None and r <= 3 for r in ranks),
            "right_in_top_5": sum(r is not None and r <= 5 for r in ranks),
            "mean_reciprocal_rank": round(sum(1 / r for r in ranks if r) / len(ranks), 3),
            "ranks": ranks,
        }
    return result


if __name__ == "__main__":
    result = measure()
    (ROOT / "eval/search_results.json").write_text(json.dumps(result, indent=1) + "\n", encoding="utf-8", newline="\n")
    for how, m in result["methods"].items():
        print(how, m)
