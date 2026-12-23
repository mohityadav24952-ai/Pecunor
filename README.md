# MuleTrace: Graph-Based Money Laundering Detection

MuleTrace scores bank transactions, groups suspicious ones into cases, shows the money trail and explains why each payment
was flagged. A human investigator makes the decision.

> **All data is synthetic.** This is a student portfolio project. It uses no real bank data, has no real users and does
> not claim legal compliance.

**Research question:** how much does graph information improve laundering detection over a strong tabular model, and for
which laundering patterns?

## Results
<!-- results:start -->
| Model | PR-AUC | F1 | Precision at budget | Recall at budget |
|---|---|---|---|---|
| Rules | Not measured yet | Not measured yet | Not measured yet | Not measured yet |
| Logistic Regression | Not measured yet | Not measured yet | Not measured yet | Not measured yet |
| LightGBM, tabular | Not measured yet | Not measured yet | Not measured yet | Not measured yet |
| LightGBM, tabular + graph | Not measured yet | Not measured yet | Not measured yet | Not measured yet |
| GNN | Not measured yet | Not measured yet | Not measured yet | Not measured yet |

The full run on IBM HI-Small needs Kaggle. See [docs/KAGGLE.md](docs/KAGGLE.md).
<!-- results:end -->

Runs on the built-in fake sample only prove that the code works. They are never reported as model performance.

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
- **The date trap.** Days after the main period are almost only laundering. They are removed and measured separately.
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
| `muletrace/` | Pipeline, features, models, evaluation, cases |
| `sql/` | Analysis with CTEs and window functions |
| `server/` | API. Small on purpose: no PyTorch, no Spark |
| `web/` | Dashboard |
| `notebooks/` | Kaggle notebooks, created by `scripts/make_notebooks.py` |
| `tests/` | Tests, including leakage tests |

## Documents
[Blueprint](BLUEPRINT.md) · [Architecture](docs/ARCHITECTURE.md) · [Research](docs/RESEARCH.md) ·
[Decisions](docs/DECISIONS.md) · [Data card](docs/DATA_CARD.md) · [Model card](docs/MODEL_CARD.md) ·
[Kaggle steps](docs/KAGGLE.md) · [Deployment](docs/DEPLOYMENT.md) · [Interview guide](docs/INTERVIEW_GUIDE.md)

## Credit
- Data: IBM Transactions for Anti Money Laundering by Erik Altman, under the
  [Community Data License Agreement, Sharing, 1.0](https://cdla.dev/sharing-1-0/). Paper:
  [Altman et al., 2023](https://arxiv.org/abs/2306.16424).
- GNN ideas: [Egressy et al., 2024](https://arxiv.org/abs/2306.11586).
- Other projects also use the name MuleTrace, and one is close in topic:
  [pinheiro-dataworks/muletrace](https://github.com/pinheiro-dataworks/muletrace). This project is separate from it.

Code licence: [MIT](LICENSE). Built with the help of an AI coding assistant.
