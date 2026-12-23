"""Run both Kaggle notebooks on this computer with tiny fake files, to find mistakes before the real run.

Differences from Kaggle: fake data, sample settings, installed packages, CPU, and DuckDB if Java is missing.
The tests inside the notebooks are skipped here, because `run.py test` runs them.
"""

import json
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from muletrace.generator import generate  # noqa: E402

SMALL = """
for _key in ("hi_small", "li_small"):
    _path = CODE / "configs" / f"{_key}.yaml"
    _real = yaml.safe_load(_path.read_text())
    _small = yaml.safe_load((CODE / "configs/sample.yaml").read_text())
    _keep = ("name", "raw_csv", "patterns_txt", "work_dir", "output_dir")
    _path.write_text(yaml.safe_dump(_small | {k: _real[k] for k in _keep}))
"""


def run_notebook(name: str, kaggle: Path, hours: str = "10.5") -> str:
    book = json.loads((ROOT / "notebooks" / name).read_text(encoding="utf-8"))
    cells = ["".join(c["source"]) for c in book["cells"] if c["cell_type"] == "code"]
    parts = []
    for i, cell in enumerate(cells):
        if '"pip", "install"' in cell or '"pytest"' in cell:
            continue
        parts.append(cell + (SMALL if i == 0 else ""))
    folder = kaggle.as_posix() + "/"
    changes = {
        "/kaggle/": folder,
        "10.5 * 3600": f"{hours} * 3600",
        # The settings files hold /kaggle paths too.
        " yaml.safe_load(path.read_text())": f' yaml.safe_load(path.read_text().replace("/kag" + "gle/", "{folder}"))',
        # Windows cannot delete the current folder.
        "shutil.rmtree(CODE, ignore_errors=True)": "os.chdir(WORK); shutil.rmtree(CODE, ignore_errors=True)",
    }
    if not shutil.which("java"):
        changes['"spark"'] = '"duckdb"'
    code = "\n\n".join(parts)
    for old, new in changes.items():
        assert old in code or old == '"spark"', f"{old} is not in the notebook"
        code = code.replace(old, new)
    script = kaggle / (re.sub(r"\W", "_", name) + ".py")
    script.write_text(code, encoding="utf-8")
    done = subprocess.run([sys.executable, str(script)], capture_output=True, text=True, encoding="utf-8")
    print(f"--- {name}, limit {hours} h, exit code {done.returncode}\n{done.stdout[-1500:]}", flush=True)
    if done.returncode:
        sys.exit(done.stderr[-3000:])
    return done.stdout


def move_output(kaggle: Path, name: str) -> None:
    """Like Kaggle: a new session starts empty, and the old output is attached as an input."""
    target = kaggle / "input" / name
    shutil.rmtree(target, ignore_errors=True)
    (kaggle / "working").rename(target)
    (kaggle / "working").mkdir()


def main() -> None:
    subprocess.run([sys.executable, "run.py", "kaggle"], cwd=ROOT, check=True)
    with tempfile.TemporaryDirectory() as folder:
        kaggle = Path(folder) / "kaggle"
        data, code = kaggle / "input/aml", kaggle / "input/muletrace-code"
        for path in (data, code, kaggle / "working"):
            path.mkdir(parents=True)
        for prefix, seed in (("HI-Small", 7), ("LI-Small", 8)):
            generate(data / f"{prefix}_Trans.csv", data / f"{prefix}_Patterns.txt", n_normal=12_000, seed=seed)
        shutil.copy(ROOT / "build/muletrace_code.zip", code)

        run_notebook("01_data_and_tabular.ipynb", kaggle)
        move_output(kaggle, "notebook-1")
        out = run_notebook("02_gnn_and_final_test.ipynb", kaggle, hours="0")  # a session that ran out of time
        assert "NOT FINISHED" in out, "the time limit did not stop the run"
        assert not (kaggle / "working/muletrace_results.zip").exists()
        move_output(kaggle, "notebook-2")
        out = run_notebook("02_gnn_and_final_test.ipynb", kaggle)
        names = zipfile.ZipFile(kaggle / "working/muletrace_results.zip").namelist()
        for needed in ("results.json", "robustness.json", "test_log.json", "export/cases.json", "export/model.txt"):
            assert needed in names, f"{needed} is missing in the results ZIP: {names}"
        print("Rehearsal passed. Files in the results ZIP:", len(names))


if __name__ == "__main__":
    main()
