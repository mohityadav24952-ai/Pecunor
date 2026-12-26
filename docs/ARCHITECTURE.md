# Architecture

## Overview
```mermaid
flowchart LR
  A[Raw CSV + Patterns file] --> B[Pipeline<br/>Spark on Kaggle and CI<br/>DuckDB on laptop]
  B --> C[(Parquet by day<br/>+ quality report)]
  C --> D[Past-only features<br/>Numba]
  C --> E[Past-only neighbour sampler]
  D --> F[Rules, LogReg, LightGBM x2]
  D --> G[GNN, PyTorch Geometric]
  E --> G
  F --> H[Evaluation + MLflow]
  G --> H
  H --> I[Exported model + demo cases + results JSON]
  I --> J[FastAPI<br/>Render]
  J <--> K[(SQLite local<br/>PostgreSQL on Neon)]
  L[Next.js dashboard<br/>Vercel] --> J
  I -. built-in demo copy .-> L
```

## Clean transaction schema

| Column | Type | Note |
|---|---|---|
| tx_id | text | First 16 hex characters of an MD5 over the normalised row. Same in Spark and DuckDB |
| ts, day | timestamp, date | `day` is the partition column |
| src, dst | text | `bank_account`, because account numbers are only unique inside a bank |
| from_bank, to_bank | text | |
| amount_paid, amount_received | decimal(20,6) | |
| pay_currency, recv_currency, payment_format | text | |
| is_laundering | integer | Label |
| in_primary | boolean | False for the tail after the primary period |

Patterns table: `tx_id, attempt_id, pattern`.

## The past-only rule
For a transaction at minute `t`, a feature may read only transactions with minute `< t`. Events of each account are kept
in time order. A binary search finds the first event at `t`, and everything from there on is ignored.

```mermaid
flowchart LR
  p1[09:58] --> p2[09:59] --> cut{{cut}} --> now[10:00 scored] --> f1[10:00 same minute] --> f2[10:05]
```
Left of the cut is visible. Right of the cut is never read.

## Models

| No | Model | Inputs |
|---|---|---|
| 1 | Rules | Fan-in, fan-out, pass-through, cycles, amount |
| 2 | Logistic Regression | Tabular |
| 3 | LightGBM | Tabular: transaction fields and account history |
| 4 | LightGBM | Tabular + hand-made graph features |
| 5 | GNN | Tabular + message passing on past edges, both directions |

## Model lifecycle
```mermaid
stateDiagram-v2
  [*] --> Tune: train + validation
  Tune --> Fit: best settings, 3 seeds
  Fit --> Freeze: threshold and calibration from validation
  Freeze --> Test: opened once and logged
  Test --> Export: LightGBM text file, results, cases
  Export --> [*]
```
The served model is chosen by validation PR-AUC among models that run without PyTorch. If the GNN wins, that is reported,
but the free server still serves LightGBM.

## Application database
```mermaid
erDiagram
  cases ||--o{ case_transactions : has
  cases ||--o{ notes : has
  cases ||--o{ audit_log : has
```

## API

| Method and path | Login | Purpose |
|---|---|---|
| GET /api/health | no | Status |
| GET /api/cases | no | List with a small trail shape per case, filter by status, page |
| GET /api/cases/{id} | no | Transactions, reasons, notes, audit log |
| GET /api/results | no | Model results file |
| POST /api/score | no | Score one feature row, strict validation |
| POST /api/login | no | Returns a short-lived token |
| POST /api/cases/{id}/actions | yes | open, escalate, dismiss |
| POST /api/cases/{id}/notes | yes | Add a note |

## Release 2: case assistant

```mermaid
flowchart LR
  A[Collect facts] --> B[Search documents] --> W{Key and daily<br/>quota left?}
  W -- no --> T[Template report]
  W -- yes --> C[Write draft] --> D[Check facts]
  D -- all correct --> E[Draft]
  D -- first failure --> R[Repair once] --> D
  D -- second failure --> T
  C -. timeout, limit, bad output .-> T
  T --> E
  E --> S[(Server saves it)] --> H[Human approves, edits or rejects]
```

**Facts.** `server/assistant/facts.py` reads one case and gives four read-only tools: case facts, payment lookup, account activity
inside the case, and document search. The agent never gets a database session, so it cannot write.

**Claims.** A report is a list of claims. Each claim has a section, one or two sentences, and its citations: payments, documents or
the case totals. The browser shows the citations as small links.

**Fact checker.** `server/assistant/checker.py` is plain code. For each claim it finds every amount, date, count, percentage, payment
id and account id in the text and looks for it in the **cited** evidence. A number that it cannot explain is an error. It also
checks who paid whom, blocks verdicts such as "is guilty" or "is safe", and lists required facts that are missing. For document
claims it checks the section, the numbers and shared words. It cannot prove that a paraphrase has the right meaning, so a
person must read it.

**Weak evidence.** Code decides this, not the model: fewer than two flagged payments, or two flagged payments with no money passing through
an account. The report must then say that the evidence is weak.

**Search.** `documents.json` holds short notes in our own words, one per section of an official document. Keyword search is BM25.
Meaning search compares averages of word vectors from a small table that was made offline. Both rankings are joined with
reciprocal rank fusion.

**Table `drafts`.** One row per version: case, version, state (`draft`, `approved`, `rejected`, `replaced`), origin, content, model, prompt
version, number of model calls, who created it, who decided and when. Old versions stay.

| Method and path | Login | Purpose |
|---|---|---|
| GET /api/cases/{id}/drafts | no | All versions, newest first |
| POST /api/cases/{id}/drafts | yes | Write a draft. Sends progress lines, then the draft |
| POST /api/cases/{id}/drafts/{version}/edit | yes | Save a changed version. It is checked again and needs approval again |
| POST /api/cases/{id}/drafts/{version}/decision | yes | approve or reject |

**Website.** Pages show the built-in cases first (`components/useLive.ts`) and change to live data when the API answers. The report panel is
`components/Assistant.tsx`. Example drafts for visitors are in `web/public/demo/drafts.json`, made by the template.

**Limits.** At most 2 model calls, 45 seconds and one running draft at a time. 3 drafts a minute per user, 20 model drafts a day.

## Free hosting plan
Dashboard on Vercel Hobby, API on a Render free web service (512 MB), PostgreSQL on Neon. Hugging Face Docker Spaces now
need a paid plan, so they are not used. When the API sleeps, the dashboard shows its built-in demo cases and says so.
