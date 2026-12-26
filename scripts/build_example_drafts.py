"""Write the example drafts that visitors see without login: web/public/demo/drafts.json. No AI model is used."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).parents[1]
sys.path.insert(0, str(ROOT))

from server.assistant.facts import CaseFile  # noqa: E402
from server.assistant.report import SECTIONS, template  # noqa: E402
from server.assistant.search import Library  # noqa: E402

OUT = ROOT / "web/public/demo/drafts.json"


def build() -> dict:
    library = Library()
    cases = json.loads((ROOT / "server/data/cases.json").read_text(encoding="utf-8"))["cases"]
    drafts = {c["id"]: [claim.model_dump() for claim in template(CaseFile(c, library))] for c in cases}
    cited = sorted({d for claims in drafts.values() for claim in claims for d in claim["documents"]})
    return {
        "notice": "Example drafts from the template. Synthetic data. Contains facts from 'IBM Transactions for Anti Money "
        "Laundering (AML)' by Erik Altman, CDLA-Sharing-1.0.",
        "sections": SECTIONS,
        "documents": {d: library.source(d) for d in cited},
        "drafts": drafts,
    }


if __name__ == "__main__":
    OUT.write_text(
        json.dumps(build(), ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n"
    )
    print(f"{OUT.name}: {OUT.stat().st_size / 1000:.0f} KB")
