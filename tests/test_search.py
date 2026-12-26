"""Release 2: official document notes and hybrid search."""

import json
import sys
from pathlib import Path

import numpy as np

from server.assistant.search import Library

ROOT = Path(__file__).parents[1]


def test_every_note_has_a_source_with_all_details() -> None:
    library = Library()
    assert len(library.notes) >= 20
    page = (ROOT / "docs/SOURCES.md").read_text(encoding="utf-8")
    for source in library.sources.values():
        assert all(source[k] for k in ("title", "publisher", "url", "version", "accessed"))
        assert source["url"] in page
    for note_id, note in library.notes.items():
        assert note_id.startswith(note["source"] + ":") and note["section"] and note["title"]
        assert len(note["note"].split()) < 90, "notes must stay short, not copies of the text"
        assert library.source(note_id)["document"]["url"].startswith("https://")


def test_index_is_small() -> None:
    assert (ROOT / "server/assistant/words.npz").stat().st_size < 1_600_000


def test_search_finds_the_right_section() -> None:
    library = Library()
    assert library.search("money mule", top=1) == ["rbi-kyc:5(2)(ixa)"]
    # None of these words is in the note: only the meaning helps.
    assert "rbi-kyc:40-ai" in library.search("neural networks", top=3, how="meaning")
    assert library.search("zzzz qqqq") == []
    assert np.isclose(np.linalg.norm(library.vector("money transfer")), 1)


def test_saved_search_numbers_are_current(monkeypatch) -> None:
    monkeypatch.syspath_prepend(str(ROOT / "scripts"))
    from evaluate_search import measure

    saved = json.loads((ROOT / "eval/search_results.json").read_text(encoding="utf-8"))
    assert measure() == saved
    questions = json.loads((ROOT / "eval/search_questions.json").read_text(encoding="utf-8"))["questions"]
    known = set(Library().ids)
    assert all(set(q["right"]) <= known for q in questions)


def test_search_needs_no_ml_library() -> None:
    import subprocess

    code = (
        "import sys, server.assistant.search as s; s.Library().search('risk');"
        "print([m for m in ('torch', 'transformers', 'pandas') if m in sys.modules])"
    )
    out = subprocess.run([sys.executable, "-c", code], cwd=ROOT, capture_output=True, text=True, check=True)
    assert out.stdout.strip() == "[]"
