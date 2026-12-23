"""Create the Kaggle notebooks from the text below, so they are easy to review and change."""

import re
from pathlib import Path

import nbformat as nbf

FOLDER = Path(__file__).resolve().parent.parent / "notebooks"

SETUP = """
# Unpack the code and bring back finished steps from an earlier version of this notebook, if one is attached.
import os, shutil, subprocess, sys, zipfile
from pathlib import Path

INPUT, WORK = Path("/kaggle/input"), Path("/kaggle/working")
CODE = WORK / "code"

def find(name):
    hits = sorted(INPUT.rglob(name))
    if not hits:
        raise FileNotFoundError(f"{name} not found. Check the attached inputs.")
    return hits[0]

shutil.rmtree(CODE, ignore_errors=True)
archives = sorted(INPUT.rglob("muletrace_code.zip"))
if archives:
    zipfile.ZipFile(archives[0]).extractall(CODE)
else:  # Kaggle usually unpacks an uploaded ZIP by itself
    shutil.copytree(find("cli.py").parent.parent, CODE)

for saved in sorted(INPUT.rglob("muletrace_state_*.zip"), key=lambda p: p.name):  # "data" before "full"
    print("restoring", saved)
    zipfile.ZipFile(saved).extractall(WORK)
os.chdir(CODE)

# Kaggle may mount the dataset in a different folder, so write the real paths into the settings.
import yaml
for key, prefix in (("hi_small", "HI-Small"), ("li_small", "LI-Small")):
    path = CODE / "configs" / f"{key}.yaml"
    config = yaml.safe_load(path.read_text())
    config["raw_csv"] = str(find(f"{prefix}_Trans.csv"))
    config["patterns_txt"] = str(find(f"{prefix}_Patterns.txt"))
    path.write_text(yaml.safe_dump(config))
print("ready")
"""

HELPERS = '''
def sh(*command):
    """Run a command, show its output and stop on an error."""
    print("+", *command, flush=True)
    process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for line in process.stdout:
        print(line, end="", flush=True)
    code = process.wait()
    if code == 75:
        raise TimeoutError
    if code:
        raise RuntimeError(f"failed: {command}")

# Kaggle stops a session after 12 hours and may lose its files. Stop by ourselves after 10.5 hours.
import time
os.environ["MULETRACE_DEADLINE"] = str(time.time() + 10.5 * 3600)
FINISHED = True

def stage(name, config="hi_small", *extra):
    """Run one stage. After the time limit, all later stages are skipped."""
    global FINISHED
    if not FINISHED:
        return print("skipped, time limit reached:", name)
    try:
        sh(sys.executable, "-m", "muletrace.cli", name, "--config", f"configs/{config}.yaml", *extra)
    except TimeoutError:
        FINISHED = False
        print("NOT FINISHED. Attach this notebook's output as an input and run it again.")

def save_state(name, folders):
    """Pack folders into one ZIP. Attach this notebook's output as input to continue from here."""
    target = WORK / f"muletrace_state_{name}.zip"
    temporary = target.with_suffix(".tmp")
    with zipfile.ZipFile(temporary, "w", zipfile.ZIP_DEFLATED, compresslevel=1) as z:
        for folder in folders:
            for path in sorted((WORK / folder).rglob("*")):
                if path.is_file() and path.name != "features.npy":
                    z.write(path, path.relative_to(WORK))
    temporary.replace(target)
    print(target, round(target.stat().st_size / 1e6), "MB")
'''

RESULTS = """
import json
out = WORK / "hi_small/outputs"
if FINISHED:
    with zipfile.ZipFile(WORK / "muletrace_results.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for path in sorted(out.rglob("*")):
            if path.is_file() and path.parent.name not in ("checkpoints", "scores"):
                z.write(path, path.relative_to(out))
        z.write(WORK / "li_small/outputs/quality_report.json", "li_small_quality_report.json")
    for name, m in json.loads((out / "results.json").read_text())["models"].items():
        print(f"{name:14s} PR-AUC {m['pr_auc']['mean']:.4f} +- {m['pr_auc']['std']:.4f}   F1 {m['f1']['mean']:.4f}")
else:
    print("NOT FINISHED. Attach this notebook's output as an input and run it again.")
shutil.rmtree(CODE, ignore_errors=True)
"""

DATA = [
    ("md", "# MuleTrace 1: data and tabular models (CPU)\n\nInputs: the IBM AML dataset and `muletrace_code`. Accelerator: None. Internet: On."),
    ("code", SETUP),
    ("code", 'subprocess.run([sys.executable, "-m", "pip", "install", "-q", "duckdb==PIN_duckdb", "lightgbm==PIN_lightgbm", "mlflow==PIN_mlflow", "pyspark==PIN_pyspark", "pytest"], check=True)\nif not shutil.which("java"):\n    subprocess.run("apt-get -qq update && apt-get -qq install -y openjdk-17-jre-headless", shell=True, check=True)'),
    ("code", HELPERS),
    ("md", "## Tests on fake data first\nIf a leakage or Spark test fails here, stop. No later number could be trusted."),
    ("code", 'sh(sys.executable, "-m", "pytest", "tests/test_leakage.py", "tests/test_features.py", "tests/test_split.py", "tests/test_spark_parity.py", "-rs")'),
    ("md", "## Clean the data with Spark"),
    ("code", 'for name in ("hi_small", "li_small"):\n    if not (WORK / name / "outputs" / "quality_report.json").exists():\n        stage("data", name, "--engine", "spark")\nsave_state("data", ["hi_small", "li_small"])'),
    ("md", "## The date trap\nLook at the days after 10 September. `laundering_share` answers the open question in RESEARCH.md."),
    ("code", 'import json\nreport = json.loads((WORK / "hi_small/outputs/quality_report.json").read_text())\nprint(json.dumps({k: v for k, v in report.items() if k != "days"}, indent=2))\nfor day in report["days"]:\n    print(day)'),
    ("code", 'stage("analysis")'),
    ("md", "## Models 1 to 4 and ablations\nThis is the long step. Finished trials are saved and skipped on the next run."),
    ("code", 'try:\n    stage("tabular")\nfinally:\n    save_state("data", ["hi_small", "li_small"])\n    shutil.rmtree(CODE, ignore_errors=True)'),
]  # fmt: skip

FINAL = [
    ("md", "# MuleTrace 2: GNN and final test (GPU)\n\nInputs: the IBM AML dataset, `muletrace_code`, and the **output of notebook 1**. Accelerator: **GPU T4 x2**. Internet: On."),
    ("code", SETUP),
    ("code", 'subprocess.run([sys.executable, "-m", "pip", "install", "-q", "duckdb==PIN_duckdb", "lightgbm==PIN_lightgbm", "mlflow==PIN_mlflow", "torch_geometric==PIN_torch_geometric", "pytest"], check=True)\ncheck = "import torch; from torch_geometric.nn import GINEConv; print(torch.__version__, torch.cuda.is_available()); torch.zeros(1).cuda()"\nif subprocess.run([sys.executable, "-c", check]).returncode:\n    # Very new PyTorch versions can break PyTorch Geometric. Use the version that MuleTrace was tested with.\n    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "torch==PIN_torch"], check=True)\n    subprocess.run([sys.executable, "-c", check], check=True)'),
    ("code", HELPERS),
    ("code", 'sh(sys.executable, "-m", "pytest", "tests/test_leakage.py", "tests/test_end_to_end.py")'),
    ("md", "## Model 5\nThe state is saved after each epoch. If the session ends, attach this notebook's output as input and run again."),
    ("code", 'try:\n    stage("gnn")\nfinally:\n    save_state("full", ["hi_small", "li_small"])'),
    ("md", "## Final test\nThis opens the test set **once** and writes the time to `test_log.json`. Do not change any setting after this cell."),
    ("code", 'if not (WORK / "hi_small/outputs/results.json").exists():\n    stage("test")\nif not (WORK / "hi_small/outputs/robustness.json").exists():\n    stage("robustness", "hi_small", "--target", "configs/li_small.yaml")\nstage("export")\nsave_state("full", ["hi_small", "li_small"])'),
    ("md", "## Results in one ZIP\nDownload `muletrace_results.zip` from the Output panel."),
    ("code", RESULTS),
]  # fmt: skip


def pins() -> dict[str, str]:
    """Versions from requirements/train.txt, so notebooks and laptop use the same ones."""
    lines = (FOLDER.parent / "requirements" / "train.txt").read_text(encoding="utf-8").splitlines()
    return dict(line.split("==") for line in lines if "==" in line)


def write(name: str, cells: list[tuple[str, str]], versions: dict[str, str]) -> None:
    book = nbf.v4.new_notebook()
    book.metadata["kernelspec"] = {"name": "python3", "display_name": "Python 3", "language": "python"}
    for i, (kind, text) in enumerate(cells):
        make = nbf.v4.new_markdown_cell if kind == "md" else nbf.v4.new_code_cell
        cell = make(re.sub(r"PIN_(\w+)", lambda m: versions[m.group(1)], text.strip()))
        cell["id"] = f"cell-{i:02d}"  # fixed ids, so the file only changes when the text changes
        book.cells.append(cell)
    FOLDER.mkdir(exist_ok=True)
    (FOLDER / name).write_text(nbf.writes(book) + "\n", encoding="utf-8")


if __name__ == "__main__":
    write("01_data_and_tabular.ipynb", DATA, pins())
    write("02_gnn_and_final_test.ipynb", FINAL, pins())
