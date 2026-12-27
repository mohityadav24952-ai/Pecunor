# Pecunor: handover

This file lets a new person, or a new AI coding assistant, continue the project without the old chat.
Written on 2026-12-25 against commit `da6b211`. Updated on 2026-12-26 with the Kaggle results.

- **Repository:** https://github.com/mohityadav24952-ai/Pecunor (public, branch `main`)
- **Live site:** https://pecunor.vercel.app, API on https://pecunor-api.onrender.com.
- **State in one line:** Release 1 and Release 2 (case assistant) are finished and live. The results of the assistant are not
  human-checked (section 8, step 5).

## 0. Start here

If you are an AI assistant, read in this order: this file, `PROGRESS.md`, `BLUEPRINT.md`, `docs/ARCHITECTURE.md`,
`docs/DECISIONS.md`. Then run section 5 to prove that the code works on your machine. Then read section 8, step 5.

A first message that the new person can paste:

> Clone https://github.com/mohityadav24952-ai/Pecunor and read HANDOVER.md fully, then PROGRESS.md, BLUEPRINT.md and
> docs/DECISIONS.md. Follow the rules in section 2. Set the project up, run the tests and tell me what works. Then guide
> me through the next open step in section 8. Do not start Release 2 before A14 and A15 pass.

You need write access to push. The owner adds you under GitHub **Settings, Collaborators**, or you fork the repository
and open a pull request.

## 1. What the project is

Criminals move money through chains of "mule" accounts. Simple rules create too many false alerts. Pecunor scores bank
transactions, groups suspicious ones into cases, shows the money trail and explains each flag. **A human investigator
makes the decision.**

**Research question:** how much does graph information improve laundering detection over a strong tabular model, and for
which laundering patterns? "It does not help much" is a valid answer.

It is a third-year B.Tech student's main AI/ML portfolio project, for AI/ML, Data Science and Data Engineer
internships. The owner must be able to explain every part in an interview.

## 2. Rules that must not be broken

These come from the owner's original brief.

**Working style**
- Talk to the owner in simple Hinglish. Write code and docs in simple English.
- Choose sensible defaults without asking, and record each one with its reason in `docs/DECISIONS.md`.
- Ask only for things that a person must do: log in, create an account, add a key, accept terms, start a Kaggle run,
  spend money, push, publish or deploy.
- Update `PROGRESS.md` after every stage.
- Commits carry the owner's name only, with **no co-author line**. If somebody else commits, agree on the name first.

**Limits**
- Budget is Rs 0. No paid API, no subscription, nothing that needs a card.
- The owner's laptop: Windows 11, about 6 GB usable RAM, no NVIDIA GPU, no Java. Only the tiny sample runs there. Full
  training runs on free Kaggle notebooks.
- Never ask for a key in chat. Keys go into `.env`, which Git ignores.
- Keep the code small. No Kubernetes, Kafka, microservices or tools added only for a resume.

**Honesty**
- Never invent, estimate or copy a result. Until a real run finishes, write "Not measured yet".
- Sample-data scores only prove that the code runs. Never show them as model performance.
- If LightGBM beats the GNN, say so clearly. If a score looks too good, look for leakage first.
- Do not claim real bank data, real users, production use or legal compliance. Say everywhere that the data is synthetic.
- Do not cite a paper, number or rule that you have not opened.

**Data**
- Never commit raw IBM data. Follow the licence (CDLA Sharing 1.0) and keep the attribution.

**Method**
- A feature may use only payments from a strictly earlier minute.
- Tune on validation. Open the test set once. After the final test cell has run, change no setting.
- Release 2 starts only when A1 to A15 all pass.

## 3. What is done

| Area | State |
|---|---|
| Research, blueprint, architecture | Done |
| Data pipeline in DuckDB and in Spark, with quality report | Done. A CI test proves equal rows on the sample |
| SQL analysis (5 files with CTEs and window functions) and exploration report | Done |
| 35 past-only features and leakage tests | Done |
| Five models, tuning, ablations, evaluation, MLflow tracking | Done. Run on HI-Small and LI-Small |
| Cases, reasons, export | Done |
| FastAPI backend | Done. Tested on SQLite. Runs live on PostgreSQL |
| Next.js dashboard | Done. Checked in a browser at 375, 768 and 1440 px |
| Case assistant: search, template, checker, agent, drafts, panel | Done and live. AI model measured, not human-checked |
| Docker image | Builds and answers with a 512 MB memory limit in CI |
| GitHub Actions | All 6 jobs green |
| Kaggle notebooks | Done. Both finished on Kaggle |
| README, research, decisions, cards, Kaggle, deployment and interview guides | Done, with real results |

**Last checks:** 55 Python tests passed and 1 was skipped on the laptop (it is always skipped on Windows, and it passes in CI). 11 web
tests passed.

### Acceptance tests

| Test | State |
|---|---|
| A1 to A13 | Passed |
| A14 Full HI-Small run | Passed on 2026-12-26 |
| A15 LI-Small robustness run | Passed on 2026-12-26 |

The full text of each test is in `BLUEPRINT.md`.

### Never run yet
On the live site: the login limit and waking a sleeping API. Suraj tested login, note, escalate and an API restart there.

## 4. How it works

```mermaid
flowchart LR
  A[Raw CSV + Patterns file] --> B[Clean: Spark or DuckDB]
  B --> C[(Parquet by day + quality report)]
  C --> D[35 past-only features, Numba]
  C --> E[Past-only neighbour sampler]
  D --> F[Rules, LogReg, LightGBM x2]
  D --> G[GNN]
  E --> G
  F --> H[Freeze on validation, test once]
  G --> H
  H --> I[Export: model, cases, results]
  I --> J[FastAPI + SQLite or PostgreSQL]
  I --> K[Built-in demo cases]
  J --> L[Next.js dashboard]
  K --> L
```

### 4.1 Data
- **Main:** IBM Transactions for Anti Money Laundering, file HI-Small. The source states about 5M transactions, 515K
  accounts and 5.1K laundering transactions. **LI-Small** is used only for the final robustness test.
- **Fake sample:** `pecunor/generator.py` writes a small file with the same columns. Its laundering is easy to find on
  purpose. Tests and CI use it. The demo now shows cases from the real run.
- **The date trap:** the main period is 1 to 10 September 2022. Later days hold mostly laundering, so a model can cheat
  with the date. Those days are removed from train, validation and the headline test, and measured separately as the
  "tail probe". No feature is a date, day number or weekday.

### 4.2 The past-only rule
Timestamps have no seconds, so the order inside one minute is unknown. For a payment at minute `t`, only payments with
minute `< t` are visible. The rule lives in one function, `past_end` in `pecunor/history.py`. The features and the GNN
sampler both use it. `tests/test_leakage.py` changes and deletes future payments and checks that nothing earlier changes.

### 4.3 Split
By whole days, at the two boundaries closest to 60/20/20. Never random.

### 4.4 Features

| Group | Kind | Count | Examples |
|---|---|---|---|
| transaction | tabular | 8 | amount, currencies, payment type, hour |
| history | tabular | 9 | counts and sums in 24 h and 72 h, amount against the sender's average |
| fan | graph | 7 | different partners in and out, repeated pair |
| flow | graph | 7 | pass-through ratio, matched incoming amount, minutes since money came in |
| cycle | graph | 1 | shortest loop, up to length 4 |
| neighbour | graph | 3 | activity of partners, common sources |

### 4.5 Models

| No | Model | Input |
|---|---|---|
| 1 | Rules | 6 simple rules |
| 2 | Logistic Regression | 17 tabular features |
| 3 | LightGBM | 17 tabular features |
| 4 | LightGBM | 17 tabular + 18 graph features |
| 5 | GNN: GINE layers in both directions, edge updates, own neighbour sampler | The same 17 tabular features + past payments around both accounts |

Models 3, 4 and 5 each get 12 random-search trials and 3 seeds. Model 4 against model 5 then compares hand-made graph
features with learned ones. The settings are in `configs/hi_small.yaml`.

### 4.6 Evaluation
- PR-AUC, F1 of the laundering class, precision and recall at 500 alerts per day, calibration error.
- 95% intervals from a bootstrap over laundering schemes and sender accounts, also for the **difference** between models.
- One ablation for the history group and for each graph group, recall for each of the 8 patterns, error analysis, tail probe.
- LI-Small: all five models without retraining, and the two LightGBM models retrained with the same settings.
- Every opening of the test set is written to `test_log.json`. A second opening needs a written reason.
- Paper scores must not be placed beside ours as equals. The differences are listed in `docs/MODEL_CARD.md`.

### 4.7 Cases and reasons
Alerts that share an account within 72 hours are joined, with at most 40 per case. Up to 10 earlier payments are added
as context. The top 60 cases are exported, with ids like `PC-0001`. Reasons come from SHAP values and are written in
plain English by `pecunor/reasons.py`. They explain the model, not the crime.

### 4.8 API (`server/`)

| Method and path | Login | Purpose |
|---|---|---|
| GET /api/health | no | Status |
| GET /api/cases | no | List, filter by status, page |
| GET /api/cases/{id} | no | Payments, reasons, notes, audit log |
| GET /api/results | no | Results file |
| POST /api/score | no | Score one feature row |
| POST /api/login | no | Token for 60 minutes |
| POST /api/cases/{id}/actions | yes | open, escalate, dismiss |
| POST /api/cases/{id}/notes | yes | Add a note |
| GET, POST /api/cases/{id}/drafts | POST only | List versions, write a draft |
| POST /api/cases/{id}/drafts/{version}/edit, /decision | yes | Edit, approve, reject |

- Tables: `cases`, `case_transactions`, `notes`, `audit_log`, `drafts`. The app only adds rows to the audit log.
- Allowed changes: new, escalated or dismissed to open; open to escalated or dismissed.
- Limits: 120 requests and 5 logins per minute per address, 30 logins per minute for everybody together.
- The server must never import PyTorch or Spark. A test checks this.
- Cases are loaded only into an **empty** database, so that investigator work is never lost.

### 4.9 Dashboard (`web/`)
Static Next.js export. Pages: Home, Cases, Case, Tour, Model results, How it works.
- Home (`web/components/home/`) opens with the real money trail of case PC-0003. Below it: all cases by amount and risk, one
  flagged payment with its reasons, the patterns that the model finds, the way to a decision, and the weak points.
- Cases (`/cases`) has search, filters by status and shape, sorting, pages and a preview (`web/lib/cases.ts`).
- Case: the map can be zoomed and moved, and it can be replayed. Clicking a payment shows only the payments that can belong to the
  same journey in time. Clicking an account shows what it received and sent. Facts and model signals are in separate lists.
- The pages show `web/public/demo` first and change to live data when the API answers. A short line says when the data is saved
  demo data. Without live data, actions are off.
- Look (day): dark only for the header, the opening, the money trail and the footer. The rest is light. Red means flagged money or an error,
  teal means selected, blue means a link, amber means caution. Fonts: Hanken Grotesk, and IBM Plex Mono for ids. All colours are at
  the top of `web/app/globals.css`. Keep the synthetic-data notice, keyboard focus, mobile layout and reduced-motion support.
- Night mode: `web/components/ThemeButton.tsx` sets `data-theme` on `<html>`, and a small script in `web/app/layout.tsx` applies the
  saved choice before the page is drawn. A new colour needs a day and a night value. Check both modes after each design change.
- The product name in the interface is in one place: `web/lib/brand.ts`.
- The results page shows "Not measured yet" while `data_kind` is `sample`. Sample scores stay inside a closed section
  with a warning.

### 4.10 Environment variables

| Name | Where | Meaning |
|---|---|---|
| `DATABASE_URL` | API | Empty means local SQLite |
| `JWT_SECRET` | API | At least 32 characters. Create: `run.py secret` |
| `INVESTIGATOR_USERNAME` | API | Default `investigator` |
| `INVESTIGATOR_PASSWORD_HASH` | API | Create: `run.py hash-password` |
| `ALLOWED_ORIGINS` | API | Dashboard address |
| `GROQ_API_KEY` | API | Optional. Empty means template reports |
| `NEXT_PUBLIC_API_URL` | Dashboard | API address |

## 5. Set up and run

You need Git, Python 3.12 (not newer) and Node.js 24.

Windows:
```powershell
git clone https://github.com/mohityadav24952-ai/Pecunor.git
cd Pecunor
py --list
py -3.12 run.py setup
.venv\Scripts\python run.py test
.venv\Scripts\python run.py check
.venv\Scripts\python run.py sample
.venv\Scripts\python run.py app
```
If `py -3.12` is not found, use the name that `py --list` shows. On the owner's laptop it is
`py -V:Astral/CPython3.12.16`. On Linux or macOS use `python3.12` and `.venv/bin/python`.

| Command | What it does |
|---|---|
| `run.py setup` | Creates `.venv`, installs Python and web packages |
| `run.py sample` | Fresh full run on fake data: pipeline, five models, test, export |
| `run.py test` | Python and web tests |
| `run.py check` | Lint, format and types |
| `run.py app` | API on port 8000, dashboard on http://localhost:3000 |
| `run.py publish <folder>` | Copies an export into the server and the dashboard |
| `run.py kaggle` | Creates `build/pecunor_code.zip` for Kaggle |

To log in locally, copy `.env.example` to `.env` and fill in the secret and the password hash.
Not in Git, so you must create them again: `.venv`, `data/`, `outputs/`, `build/`, `.env`, `pecunor.db`.

## 6. Code map

| Path | Content |
|---|---|
| `pecunor/pipeline.py`, `spark_job.py` | Cleaning in DuckDB and in Spark, same rules |
| `pecunor/data.py` | Load Parquet, split by time, US dollar rates from training days |
| `pecunor/history.py` | The past-only rule |
| `pecunor/features.py` | All 35 features |
| `pecunor/sampler.py`, `gnn.py` | Neighbour sampler and model 5 |
| `pecunor/tabular.py` | Models 1 to 4 |
| `pecunor/experiment.py` | Tuning, training, resume, freeze |
| `pecunor/evaluate.py`, `metrics.py` | Final test, bootstrap, tail probe, robustness |
| `pecunor/cases.py`, `reasons.py` | Cases, reasons, export |
| `pecunor/cli.py` | Stages: data, analysis, tabular, gnn, test, robustness, export, all |
| `server/` | API, database, security, settings, drafts |
| `server/assistant/` | Notes on official documents, search, facts, template, fact checker, model, agent |
| `scripts/evaluate_search.py`, `evaluate_assistant.py`, `eval/` | Evaluation of the assistant |
| `web/app`, `web/components`, `web/lib` | Pages, parts, helpers |
| `scripts/make_notebooks.py` | Creates the notebooks. **Edit this file, not the notebooks** |
| `scripts/rehearse_notebooks.py` | Runs both notebooks on fake data |
| `scripts/fill_results.py` | Writes real results into README and model card. Refuses sample results |
| `tests/`, `web/tests/` | Tests |
| `.github/workflows/ci.yml`, `Dockerfile`, `render.yaml` | CI and deployment |

## 7. Traps that already cost time

- **torch stays at 2.10.0.** Version 2.16 breaks torch_geometric 2.8.1.
- **Numba cache.** After renaming or moving the package, delete `pecunor/__pycache__`. Otherwise tests fail with
  `ModuleNotFoundError`.
- **GNN batch size is 1024.** 2048 may need up to about 13 GB of GPU memory, too close to the limit of a T4.
- **Kaggle GPU:** choose T4 x2, not P100. New PyTorch versions may not support the P100.
- **Laptop RAM:** run at most two heavy jobs together. Never run the full data there.
- **New cases do not appear?** The database is not empty. Locally, delete `pecunor.db`. This also deletes notes.
- **Port 8000 blocked on Windows.** Windows can reserve this port, and the API then stops with `winerror 10013`. The dashboard
  still opens, but shows demo cases. Check with `netsh interface ipv4 show excludedportrange protocol=tcp`.
- **Changed a prompt?** Change `PROMPT_VERSION` in `server/assistant/agent.py` too. The saved model answers belong to one version.
- **Old name.** The project was called MuleTrace until 2026-12-24. The owner's local folder is still `C:\MuleTrace`.

## 8. What to do next, in order

### Step 1. Kaggle run: done on 2026-12-26
The steps stay here in case the run must be repeated.

Full steps are in `docs/KAGGLE.md`. Short version:
1. `python run.py kaggle` creates `build/pecunor_code.zip`. It needs only Python, not the full setup.
2. On Kaggle, with a phone-verified account, upload the ZIP as a **private** dataset named `pecunor-code`.
3. Import `notebooks/01_data_and_tabular.ipynb`. Add the IBM dataset and `pecunor-code`. Accelerator **None**, Internet
   **On**. Choose **Save & Run All**.
4. Import `notebooks/02_gnn_and_final_test.ipynb`. Add the same two inputs and the **output of notebook 1**. Accelerator
   **GPU T4 x2**, Internet **On**. Choose **Save & Run All**.
5. If a notebook prints `NOT FINISHED`, add its output as an input and run it again. Finished steps are skipped.
6. Download `pecunor_results.zip` and put it into `outputs/`.

LightGBM tuning took 2.5 hours, GNN tuning and training under 30 minutes. A session may last 12 hours, and the notebook stops itself after 10.5 hours. All settings
must be final before notebook 2 starts, because it opens the test set.

### Step 2. Check the results before believing them: done on 2026-12-26
One test opening, row counts agree with the source, 59.1% laundering in the tail, no sign of leakage.

1. Unpack the ZIP to `outputs/hi_small`.
2. `test_log.json` must show one first opening. "Continue after a stop" is fine. "Opened again" needs an explanation.
3. In `quality_report.json`, compare the row count with the source, and read `laundering_share` for the days after
   10 September. Two sources disagree about this number. See `docs/RESEARCH.md`, section 2.
4. Look at `tail_probe` in `results.json`. A large gain with the tail shows how strong the date trap is.
5. If a score looks too good, search for leakage before writing anything.

### Step 3. Publish the results: done on 2026-12-26
```powershell
.venv\Scripts\python scripts\fill_results.py outputs\hi_small\results.json
.venv\Scripts\python run.py publish outputs\hi_small\export
```
Then by hand:
- `docs/MODEL_CARD.md`: patterns, ablations, errors, calibration and LI-Small.
- `docs/DATA_CARD.md` and `docs/RESEARCH.md`: measured counts and the tail share.
- `docs/INTERVIEW_GUIDE.md`: replace open answers with measured ones.
- `PROGRESS.md`: mark A14 and A15.
- Look at all four dashboard pages with the real cases, on desktop and mobile.
- Answer the research question in one clear sentence. If an interval includes zero, say that no clear difference was found.

After this, `cases.json` holds a few changed IBM rows. The code adds the credit and licence notice. Keep it.

### Step 4. Deploy: done on 2026-12-26
Follow `docs/DEPLOYMENT.md`: Neon for the database, Render for the API, Vercel for the dashboard with root folder `web`.
**If a site asks for a card, stop.** The dashboard also works alone with demo cases. Then test login, a note, escalate,
the audit log and a sleeping API on the live site, and add the link to the README.

### Step 5. Release 2, case assistant: live since 2026-12-27
Steps for a person, in this order:
1. Fill in `eval/hand_check.csv` and look at `eval/search_questions.json`. See `docs/EVALUATION.md`, section 6.
2. After later changes to the server, deploy by hand on Render: **Manual Deploy, Deploy latest commit**.

### Step 6. Owner's interview preparation
Read `docs/INTERVIEW_GUIDE.md`: simple explanations and 30 questions with answers. Put model scores on a resume only
after Step 3.

## 9. Known limits

- Synthetic data. Quality on real data is unknown.
- The test covers a short period of whole days, so results depend on few days.
- Validation data is used for early stopping, tuning, thresholds and calibration, so validation scores are optimistic.
  Quote only test scores.
- Very busy accounts are cut: 50 recent payments for loops, 500 for partner counts.
- The GNN gets the same number of trials as LightGBM, but fewer epochs while tuning.
- One investigator account. Rate limits are in memory and reset when the server restarts.
- The name Pecunor was searched on GitHub, PyPI, npm and the web. Trademarks and domains were not checked.

## 10. Documents

| File | Read it for |
|---|---|
| `README.md` | Short public overview |
| `PROGRESS.md` | Current state and the exact next command |
| `BLUEPRINT.md` | Goal, scope, acceptance tests, risks |
| `docs/ARCHITECTURE.md` | Data schema, model lifecycle, database, API |
| `docs/DECISIONS.md` | 61 decisions with reasons |
| `docs/RESEARCH.md` | Paper, date trap, similar projects, free limits |
| `docs/DATA_CARD.md`, `docs/MODEL_CARD.md` | Data and model facts, limits |
| `docs/KAGGLE.md`, `docs/DEPLOYMENT.md` | Steps for a person |
| `docs/INTERVIEW_GUIDE.md` | Explanations and 45 questions |
| `docs/EVALUATION.md`, `docs/SOURCES.md` | How the assistant was measured, and its official sources |
| `docs/TRAINING_LOG.md`, `docs/TRAINING_REPORT.md` (and PDF) | Every training run, and the final report. Proof files: `docs/training/` |

## 11. Before you finish a work session

1. `run.py test` and `run.py check` pass.
2. New choices are in `docs/DECISIONS.md`.
3. `PROGRESS.md` says what is done, what is next, what is blocked and the exact next command.
4. No key, raw data or invented number is in the commit.
5. After a push, GitHub Actions is green.
