"""Search in the document notes: by keyword, by meaning, or both. Needs only NumPy."""

import json
import math
import re
from collections import Counter
from functools import cached_property
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
STOP = set(
    """a an and any are as at be been but by can do does for from had has have how i if in into is it its may must
    not of on or should so than that the their them then there these they this to was we were what when where which
    who why will with would you""".split()  # noqa: SIM905
)


def words(text: str) -> list[str]:
    return [w for w in re.findall(r"[a-z]+|\d+", text.lower()) if w not in STOP]


def stem(word: str) -> str:
    """Cut common endings, so that 'reports' and 'reporting' match 'report'."""
    for end in ("ations", "ation", "ings", "ing", "ies", "ed", "es", "s", "y", "e"):
        if word.endswith(end) and len(word) - len(end) >= 4:
            return word[: -len(end)]
    return word


class Library:
    def __init__(self, folder: Path = HERE) -> None:
        data = json.loads((folder / "documents.json").read_text(encoding="utf-8"))
        self.about: str = data["about"]
        self.sources = {s["id"]: s for s in data["sources"]}
        self.notes: dict[str, dict] = {n["id"]: n for n in data["notes"]}
        self.ids = list(self.notes)
        self.folder = folder
        # The title says what the section is about, so its words count twice.
        self.texts = [f"{n['title']} {n['title']} {n['note']}" for n in self.notes.values()]
        self.counts = [Counter(stem(w) for w in words(t)) for t in self.texts]
        self.lengths = [sum(c.values()) for c in self.counts]
        self.seen_in = Counter(w for c in self.counts for w in c)

    def source(self, note_id: str) -> dict:
        """One note together with its document: what the browser shows for a citation."""
        note = self.notes[note_id]
        return {**note, "document": self.sources[note["source"]]}

    def keyword_scores(self, query: str) -> np.ndarray:
        """BM25: rare words count more, long notes count less."""
        mean, total = sum(self.lengths) / len(self.lengths), len(self.ids)
        scores = np.zeros(total)
        for w in {stem(w) for w in words(query)}:
            n = self.seen_in[w]
            if not n:
                continue
            rare = math.log(1 + (total - n + 0.5) / (n + 0.5))
            for i, c in enumerate(self.counts):
                scores[i] += rare * c[w] * 2.2 / (c[w] + 1.2 * (0.25 + 0.75 * self.lengths[i] / mean))
        return scores

    @cached_property
    def table(self) -> tuple[dict[str, int], np.ndarray]:
        with np.load(self.folder / "words.npz") as f:
            return {w: i for i, w in enumerate(str(f["words"]).split("\n"))}, f["vectors"]

    def vector(self, text: str) -> np.ndarray:
        index, vectors = self.table
        rows = [index[w] for w in words(text) if w in index]
        if not rows:
            return np.zeros(vectors.shape[1])
        v = vectors[rows].astype(float).sum(axis=0)
        return v / (np.linalg.norm(v) or 1)

    @cached_property
    def note_vectors(self) -> np.ndarray:
        return np.array([self.vector(t) for t in self.texts])

    def meaning_scores(self, query: str) -> np.ndarray:
        return self.note_vectors @ self.vector(query)

    def search(self, query: str, top: int = 5, how: str = "both") -> list[str]:
        """Ids of the best notes, best first. 'both' joins the two rankings (reciprocal rank fusion)."""
        total = np.zeros(len(self.ids))
        for name, score in (("keyword", self.keyword_scores), ("meaning", self.meaning_scores)):
            if how in (name, "both"):
                s = score(query)
                order = np.argsort(-s, kind="stable")
                for rank, i in enumerate(order):
                    if s[i] > 0:
                        total[i] += 1 / (60 + rank)
        best = np.argsort(-total, kind="stable")[:top]
        return [self.ids[i] for i in best if total[i] > 0]
