"""One command for each job. Uses only the standard library, so it works before setup.

python run.py setup | sample | test | app | check | publish <export folder> | secret | hash-password | kaggle
"""

import getpass
import os
import secrets
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WINDOWS = os.name == "nt"
PYTHON = ROOT / ".venv" / ("Scripts/python.exe" if WINDOWS else "bin/python")
NPM = shutil.which("npm") or "npm"


def run(*command: object, cwd: Path = ROOT) -> None:
    print("+", *command, flush=True)
    subprocess.run([str(c) for c in command], cwd=cwd, check=True)


def setup() -> None:
    if not PYTHON.exists():
        if sys.version_info[:2] != (3, 12):
            sys.exit("Create the environment with Python 3.12. Windows: py -V:Astral/CPython3.12.16 run.py setup")
        run(sys.executable, "-m", "venv", ".venv")
    run(PYTHON, "-m", "pip", "install", "-r", "requirements/dev.txt")
    run(NPM, "ci", cwd=ROOT / "web")


def sample() -> None:
    """Fresh run on fake data: data, five models, test, export."""
    for folder in (ROOT / "data/sample", ROOT / "outputs/sample"):
        shutil.rmtree(folder, ignore_errors=True)
    run(PYTHON, "-m", "pecunor.cli", "all", "--config", "configs/sample.yaml")


def test() -> None:
    run(PYTHON, "-m", "pytest")
    run(NPM, "test", cwd=ROOT / "web")


def check() -> None:
    run(PYTHON, "-m", "ruff", "check", ".")
    run(PYTHON, "-m", "ruff", "format", "--check", ".")
    run(PYTHON, "-m", "mypy")
    run(NPM, "run", "lint", cwd=ROOT / "web")
    run(NPM, "run", "types", cwd=ROOT / "web")


def app() -> None:
    """Start the API on port 8000 and the dashboard on port 3000. Ctrl+C stops both."""
    environment = os.environ | {"NEXT_PUBLIC_API_URL": "http://localhost:8000"}
    api = subprocess.Popen([PYTHON, "-m", "uvicorn", "server.app:create_app", "--factory", "--port", "8000"], cwd=ROOT)
    try:
        subprocess.run([NPM, "run", "dev"], cwd=ROOT / "web", env=environment, check=False)
    except KeyboardInterrupt:
        pass
    finally:
        api.terminate()


def publish(folder: str) -> None:
    """Copy an export folder into the server and the dashboard."""
    source = Path(folder)
    for name in ("cases.json", "results.json", "model_info.json", "model.txt"):
        shutil.copyfile(source / name, ROOT / "server/data" / name)
    for name in ("cases.json", "results.json"):
        shutil.copyfile(source / name, ROOT / "web/public/demo" / name)
    run(PYTHON, "scripts/build_example_drafts.py")
    print("Copied to server/data and web/public/demo. Delete pecunor.db to load the new cases locally.")


def kaggle() -> None:
    """Pack the code for upload to Kaggle."""
    target = ROOT / "build" / "pecunor_code.zip"
    target.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        for folder in ("pecunor", "configs", "sql", "tests"):
            for path in sorted((ROOT / folder).rglob("*")):
                if path.suffix in {".py", ".yaml", ".sql"}:
                    z.write(path, path.relative_to(ROOT))
        z.write(ROOT / "pyproject.toml", "pyproject.toml")
    print(f"Created {target}")


def hash_password() -> None:
    code = "import sys; from server.security import hash_password; print(hash_password(sys.stdin.read()))"
    password = getpass.getpass("New password (not shown): ")
    if len(password) < 12:
        sys.exit("Use at least 12 characters.")
    done = subprocess.run([PYTHON, "-c", code], cwd=ROOT, input=password, text=True, capture_output=True, check=True)
    print("INVESTIGATOR_PASSWORD_HASH=" + done.stdout.strip())


def main() -> None:
    jobs = {
        "setup": setup,
        "sample": sample,
        "test": test,
        "check": check,
        "app": app,
        "kaggle": kaggle,
        "secret": lambda: print("JWT_SECRET=" + secrets.token_urlsafe(48)),
        "hash-password": hash_password,
    }
    name = sys.argv[1] if len(sys.argv) > 1 else ""
    if name == "publish" and len(sys.argv) == 3:
        publish(sys.argv[2])
    elif name in jobs:
        jobs[name]()
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
