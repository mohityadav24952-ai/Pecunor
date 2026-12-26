"""Make the small word table for meaning-based search. Runs offline on a laptop, never on the server.

Input: model.safetensors and tokenizer.json of https://huggingface.co/minishlab/potion-base-8M (MIT licence),
revision bf8b056651a2c21b8d2565580b8569da283cab23. Output: server/assistant/words.npz.

    python scripts/build_word_vectors.py FOLDER_WITH_THE_TWO_FILES
"""

import json
import sys
from pathlib import Path

import numpy as np

SIZE = 64  # numbers per word; the original has 256


def main(folder: Path) -> None:
    raw = (folder / "model.safetensors").read_bytes()
    start = 8 + int.from_bytes(raw[:8], "little")
    info = json.loads(raw[8:start])["embeddings"]
    first, last = info["data_offsets"]
    kind = {"F32": np.float32, "F16": np.float16}[info["dtype"]]
    full = np.frombuffer(raw[start + first : start + last], kind).reshape(info["shape"]).astype(np.float64)
    vocab = json.loads((folder / "tokenizer.json").read_text(encoding="utf-8"))["model"]["vocab"]
    names = sorted(w for w, i in vocab.items() if w.isascii() and w.isalpha() and len(w) > 1 and i < len(full))
    table = full[[vocab[w] for w in names]]
    # Keep the 64 directions with the most information, then store each number in one byte.
    _, axes = np.linalg.eigh(table.T @ table)
    small = table @ axes[:, ::-1][:, :SIZE]
    small = np.round(small / np.abs(small).max() * 127 * 4).clip(-127, 127).astype(np.int8)
    out = Path(__file__).parents[1] / "server" / "assistant" / "words.npz"
    np.savez_compressed(out, words=np.array("\n".join(names)), vectors=small)
    print(f"{len(names)} words, {out.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
