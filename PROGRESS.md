# Progress

Read this file first in a new chat, then `docs/TRAINING_LOG.md`. It says what is done, what is next and the exact next command.

**Status on 2026-12-26:** Both Kaggle notebooks are finished. The real results are checked and published in the documents,
the API data and the dashboard. A1 to A15 pass. The dashboard is live on https://pecunor.vercel.app and the API on
https://pecunor-api.onrender.com. Login on the live site is not checked yet. Release 2 is allowed now, but not started.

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
- Kaggle run on HI-Small and LI-Small. Results checked: one test opening, row counts agree with the source, no sign of
  leakage. Main result: graph features raise PR-AUC from 0.207 to 0.436. GNN 0.444, no clear difference.
- Training log, final training report and its PDF: `docs/TRAINING_LOG.md`, `docs/TRAINING_REPORT.md`,
  `docs/TRAINING_REPORT.pdf`. Proof files and plots: `docs/training/`.
- Live site checked without login: four pages, 60 live cases, mobile layout.

## Acceptance tests

| Test | State |
|---|---|
| A1, A2, A4 to A12 | Passed on the laptop |
| A3 Spark equals DuckDB | Passed in GitHub Actions on 2026-12-24 (it is always skipped on Windows, see decision 33) |
| A13 GitHub Actions | Passed on 2026-12-24, run 51578341762 |
| A14 HI-Small run | Passed on 2026-12-26. See `docs/MODEL_CARD.md` |
| A15 LI-Small run | Passed on 2026-12-26. See `docs/MODEL_CARD.md` |

## Not checked yet
- Live site: login, wrong password, note, open, escalate, audit log, login limit, and waking a sleeping API.
- That the live API keeps its data in Neon after a restart.

## Blocked: only a person can do these
- The live checks above (`docs/DEPLOYMENT.md`, step 4).
- Tell the assistant who started the Kaggle notebooks, where the code ZIP came from, and if a run failed or was repeated.
  Then correct `docs/TRAINING_LOG.md` and `docs/TRAINING_REPORT.md`, section 13.

## Exact next command
No command. Open https://pecunor.vercel.app/case?id=PC-0060, log in, add a note, open and escalate the case. Then restart
`pecunor-api` on Render and check that the note is still there. After that, add the live link to `README.md`.

The Kaggle output is in `outputs\hi_small` on the laptop that made this update. It is not in Git, so keep a copy of
`pecunor_results.zip`.

After the live checks: Release 2, the case assistant (`HANDOVER.md`, section 8, step 5).
