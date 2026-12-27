# Pecunor: Graph-Based Money Laundering Detection

Pecunor scores bank transactions, groups suspicious ones into cases, shows the money trail and explains why each payment
was flagged. A human investigator makes the decision.

**Live demo:** https://pecunor.vercel.app. The free API sleeps when nobody uses it. Until it wakes, the dashboard shows
saved demo cases.

> **All data is synthetic.** This is a student portfolio project. It uses no real bank data, has no real users and does
> not claim legal compliance.

**Research question:** how much does graph information improve laundering detection over a strong tabular model, and for
which laundering patterns?

## Results
<!-- results:start -->
Dataset: hi_small (synthetic). Test opened: 2026-12-26T01:32:37+00:00. Budget: 500 alerts per day.

| Model | PR-AUC (95% interval) | F1 | Precision at budget | Recall at budget | Seeds |
|---|---|---|---|---|---|
| Rules | 0.004 (0.002 to 0.009) | 0.012 ± 0.000 | 0.017 ± 0.000 | 0.018 ± 0.000 | 1 |
| Logistic Regression | 0.015 (0.012 to 0.020) | 0.023 ± 0.000 | 0.041 ± 0.000 | 0.043 ± 0.000 | 1 |
| LightGBM, tabular | 0.207 (0.164 to 0.257) | 0.299 ± 0.003 | 0.313 ± 0.001 | 0.327 ± 0.001 | 3 |
| LightGBM, tabular + graph | 0.436 (0.368 to 0.507) | 0.436 ± 0.007 | 0.443 ± 0.002 | 0.464 ± 0.002 | 3 |
| GNN | 0.444 (0.375 to 0.518) | 0.417 ± 0.021 | 0.439 ± 0.003 | 0.459 ± 0.003 | 3 |

- Graph features added to LightGBM: PR-AUC +0.229 (+0.191 to +0.265), clear.
- GNN instead of tabular LightGBM: PR-AUC +0.238 (+0.186 to +0.285), clear.
- GNN against LightGBM with graph features: PR-AUC +0.008 (-0.026 to +0.041), not clear, the interval includes zero.
<!-- results:end -->

**Answer to the research question:** on this synthetic test, adding graph features to LightGBM raises PR-AUC from 0.207 to 0.436.
The gain is clear for all 8 named patterns, but there is no gain for laundering without a named pattern.
No clear overall difference was found between the GNN and LightGBM with graph features.

Important limits: all 1,000 test alerts of the served model are ACH payments, so it missed all 122 laundering payments of
other types. All models miss almost all of the laundering without a named pattern. On LI-Small, where laundering is rarer,
scores are much lower. Details: [model card](docs/MODEL_CARD.md).

Runs on the built-in fake sample only prove that the code works. They are never reported as model performance.

## Case assistant (Release 2)
![Case page with the money trail and the reasons](docs/screenshots/case-desktop.jpg)

An investigator clicks **Create draft report**. A small LangGraph agent collects the facts, searches notes on official Indian rules
(RBI, FIU-IND) and writes a draft. Every sentence cites a payment or a document section. Plain code then checks all amounts,
dates, counts and ids. A person approves, edits or rejects the draft. Without an AI key, a template writes the report.

- The agent has no write access, never decides guilt and says when evidence is weak.
- The checker found 1,215 of 1,232 planted errors. All 17 misses were a wrong document section, which only a person can judge.
- Without the checker, 29 of 42 AI drafts had an error or a missing fact. With it, such drafts are repaired once or replaced by the template.
- Nothing here is human-checked yet. Details: [evaluation](docs/EVALUATION.md).

## How it works
```mermaid
flowchart LR
  A[Raw CSV] --> B[Spark or DuckDB<br/>checks, clean Parquet]
  B --> C[Features from<br/>earlier payments only]
  C --> D[Rules, Logistic Regression,<br/>LightGBM x2, GNN]
  D --> E[Test set opened once]
  E --> F[Cases, reasons, results]
  F --> G[FastAPI + PostgreSQL]
  F --> H[Next.js dashboard]
  G <--> H
```

What I took care of:
- **No looking into the future.** Tests delete later payments and check that no earlier feature changes. The GNN has the
  same test.
- **The date trap.** In the days after the main period, 59% of payments are laundering. They are removed and measured separately.
- **A fair comparison.** The GNN and the graph-feature model start from the same tabular features and get the same number
  of tuning trials.
- **Honest uncertainty.** 3 seeds, and intervals that keep payments of one laundering scheme together.

## Run it
You need Python 3.12 and Node.js 24. No GPU and no Java. On Windows:

```powershell
py -V:Astral/CPython3.12.16 run.py setup
.venv\Scripts\python run.py sample
.venv\Scripts\python run.py test
.venv\Scripts\python run.py app
```
`py --list` shows the name of your Python 3.12; use that name after `-V:`. On Linux or macOS use `python3.12` and `.venv/bin/python`. The dashboard opens at http://localhost:3000.
To log in locally, copy `.env.example` to `.env` and fill it with `run.py secret` and `run.py hash-password`.

## Project map

| Folder | Content |
|---|---|
| `pecunor/` | Pipeline, features, models, evaluation, cases |
| `sql/` | Analysis with CTEs and window functions |
| `server/` | API. Small on purpose: no PyTorch, no Spark |
| `server/assistant/` | Case assistant: facts, search, agent, fact checker |
| `eval/` | Questions, results and the hand-check sheet of the assistant |
| `web/` | Dashboard |
| `notebooks/` | Kaggle notebooks, created by `scripts/make_notebooks.py` |
| `tests/` | Tests, including leakage tests |

## Documents
[Handover](HANDOVER.md) · [Blueprint](BLUEPRINT.md) · [Architecture](docs/ARCHITECTURE.md) · [Research](docs/RESEARCH.md) ·
[Decisions](docs/DECISIONS.md) · [Data card](docs/DATA_CARD.md) · [Model card](docs/MODEL_CARD.md) ·
[Kaggle steps](docs/KAGGLE.md) · [Deployment](docs/DEPLOYMENT.md) · [Interview guide](docs/INTERVIEW_GUIDE.md) ·
[Assistant evaluation](docs/EVALUATION.md) · [Official sources](docs/SOURCES.md) ·
[Training report](docs/TRAINING_REPORT.md) ([PDF](docs/TRAINING_REPORT.pdf)) · [Training log](docs/TRAINING_LOG.md)

## Credit
- Data: IBM Transactions for Anti Money Laundering by Erik Altman, under the
  [Community Data License Agreement, Sharing, 1.0](https://cdla.dev/sharing-1-0/). Paper:
  [Altman et al., 2023](https://arxiv.org/abs/2306.16424).
- GNN ideas: [Egressy et al., 2024](https://arxiv.org/abs/2306.11586).
- A separate project with a close topic and the same dataset:
  [pinheiro-dataworks/muletrace](https://github.com/pinheiro-dataworks/muletrace). No code is shared.

Code licence: [MIT](LICENSE). Built with the help of an AI coding assistant.
