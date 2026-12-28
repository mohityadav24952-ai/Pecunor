# Pecunor

**One payment tells you little. The connections tell the story.**

Pecunor is a graph-based money laundering detection project. It gives each payment a risk, joins the risky ones into cases,
replays how the money moved and explains why each payment was flagged. A person makes every decision.

[**Open the live app**](https://pecunor.vercel.app) · [How we tested it](docs/MODEL_CARD.md) · [Architecture](docs/ARCHITECTURE.md)

[![Pecunor home page: see how suspicious money moves](docs/screenshots/home-desktop.jpg)](https://pecunor.vercel.app)

<!-- video:start -->
> **Video (about 2 minutes):** link coming soon.
<!-- video:end -->

> **All data is synthetic.** This is a student project. It uses no real bank data, has no real users and does not claim
> legal compliance. The free server sleeps when nobody uses it. Until it wakes, the app shows saved example cases.

## The story of one case
On 9 September, an account receives $1,288. Nothing looks wrong.

Over the next 30 hours, six other accounts pay the same account. In the same hours, it pays three more. Seven payments in,
three payments out, about $90,000 in total. Each payment alone looks ordinary. Together they look like a chain of "mule"
accounts, which criminals use to hide where money came from.

This is case `PC-0003` in the app. You can replay it and click any payment to see why it was flagged.

![Case PC-0003 with the money trail and the reasons](docs/screenshots/case-desktop.jpg)

Finding such a case is hard. In the test data, only about 1 payment in 1,000 is laundering. So we asked one question:

**How much does it help to look at the connections between accounts, and not only at each payment?**

## What we found
**It helps a lot.** With graph features, the PR-AUC of the same LightGBM model rises from 0.207 to 0.436. PR-AUC tells how well a
model finds rare cases, from 0 to 1.

- **Of 100 alerts, about 44 are laundering** at 500 alerts a day. Picking payments at random, it would be about 1 in 1,000.
- **It finds about 46% of all laundering payments** with the same number of alerts.
- **A graph neural network was not clearly better** than LightGBM with graph features. The app uses LightGBM.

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

### Where it fails
- All 1,000 test alerts are ACH bank transfers. It missed all 122 laundering payments of other types, such as cheque, card and cash.
- The gain is clear for all 8 named laundering patterns. There is no gain for laundering without a named pattern, and all
  models miss almost all of it.
- On LI-Small, a dataset where laundering is rarer, scores are much lower.

The [model card](docs/MODEL_CARD.md) has the full results. Runs on the built-in fake sample only prove that the code works. They are never
reported as model performance.

## A look inside the app
| Cases | Model results |
|---|---|
| ![List of cases with the shape of each money trail](docs/screenshots/cases-desktop.jpg) | ![Model results with 44 of 100 alerts correct](docs/screenshots/results-desktop.jpg) |
| **Find a case by its shape.** Many pay one, one pays many, or passed on. | **See what the model gets right and wrong**, with the limits on the same page. |
| ![Report draft with sources for each sentence](docs/screenshots/report-desktop.jpg) | ![Guided tour of one case](docs/screenshots/tour-desktop.jpg) |
| **Read a report draft.** Each sentence links to a payment or an official document. | **Take the tour.** Five short steps, no knowledge of banking needed. |

## The case assistant
An investigator clicks **Create draft report**. A small LangGraph agent collects the facts, searches notes on official Indian rules
(RBI, FIU-IND) and writes a draft. Plain code then checks every amount, date, count and id. A person approves, edits or
rejects the draft. Without an AI key, or when a draft fails the check, a template writes the report.

- The agent cannot change a case, never decides guilt and says when evidence is weak.
- The checker found 1,215 of 1,232 planted errors. All 17 misses were a wrong document section, which only a person can judge.
- Without the checker, 29 of 42 AI drafts had an error or a missing fact.
- No person has checked these labels yet. Details: [evaluation](docs/EVALUATION.md).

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

What we took care of:
- **No looking into the future.** Tests delete later payments and check that no earlier feature changes. The GNN has the
  same test.
- **The date trap.** In the days after the main period, 59% of payments are laundering. A model could cheat with the date, so
  these days are removed and measured separately.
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

## Built by
Mohit Kumar Yadav and Suraj Barthwal.

## Credit
- Data: IBM Transactions for Anti Money Laundering by Erik Altman, under the
  [Community Data License Agreement, Sharing, 1.0](https://cdla.dev/sharing-1-0/). Paper:
  [Altman et al., 2023](https://arxiv.org/abs/2306.16424).
- GNN ideas: [Egressy et al., 2024](https://arxiv.org/abs/2306.11586).
- A separate project with a close topic and the same dataset:
  [pinheiro-dataworks/muletrace](https://github.com/pinheiro-dataworks/muletrace). No code is shared.

Code licence: [MIT](LICENSE). Built with the help of an AI coding assistant.
