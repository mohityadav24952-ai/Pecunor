# Progress

Read this file first in a new chat. It says what is done, what is next and the exact next command.

**Status on 2026-12-24:** Release 1 code is on https://github.com/mohityadav24952-ai/Pecunor and all CI jobs are green. The real results need Kaggle.
Release 2 is not started, because two Release 1 acceptance tests are still open.

## Done
- Stage 0: `docs/RESEARCH.md`, `BLUEPRINT.md`, `docs/ARCHITECTURE.md`.
- Pipeline (DuckDB and Spark), SQL analysis, features, five models, evaluation, cases, API, dashboard.
- Tests, GitHub Actions file, Dockerfile, `render.yaml`, Kaggle notebooks, all documents.
- Full sample run: `run.py sample`. The export is published in `server/data` and `web/public/demo`.
- Browser check on desktop and mobile: all four pages, login, wrong password, open, note, escalate, audit log, and demo
  cases with the API switched off.
- Dashboard redesign: moving money trail on the first page, replay, same-journey highlight, trail shape per case. Checked
  again in the browser on desktop and mobile, with and without the API.
- Rehearsal of both Kaggle notebooks on fake data: `python scripts/rehearse_notebooks.py`.

## Acceptance tests

| Test | State |
|---|---|
| A1, A2, A4 to A12 | Passed on the laptop |
| A3 Spark equals DuckDB | Passed in GitHub Actions on 2026-12-24 (it is always skipped on Windows, see decision 33) |
| A13 GitHub Actions | Passed on 2026-12-24, run 51578341762 |
| A14 HI-Small run | Open. Needs Kaggle |
| A15 LI-Small run | Open. Needs Kaggle |

## Never run yet
PostgreSQL on Neon, Render, Vercel, any GPU run, any run on IBM data.

## Blocked: only the owner can do these
1. Kaggle runs: `docs/KAGGLE.md`.
2. Deployment: `docs/DEPLOYMENT.md`.

## Exact next command
Owner, now (then follow `docs/KAGGLE.md`):
```powershell
.venv\Scripts\python run.py kaggle
```

New chat, after `outputs\pecunor_results.zip` is there:
1. Unpack it to `outputs\hi_small`. Check `test_log.json` (one opening), the quality report, `tail_probe`, and look for
   leakage if any score looks too good.
2. `.venv\Scripts\python scripts\fill_results.py outputs\hi_small\results.json`
3. `.venv\Scripts\python run.py publish outputs\hi_small\export`
4. Update RESEARCH.md (tail numbers), DATA_CARD.md, MODEL_CARD.md (patterns, ablations, errors, LI-Small) and this file.
5. When A14 and A15 pass, start Release 2: the case assistant.
