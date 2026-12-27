# Blueprint

## Goal
Score bank transactions for laundering risk, group suspicious ones into cases, show the money trail, and explain the
flag. A human investigator decides.

**Research question:** how much does graph information improve laundering detection over a strong tabular model, and for
which laundering patterns? "It does not help much" is an acceptable answer.

## Users
- Investigator: reads cases, adds notes, escalates or dismisses.
- Visitor (recruiter, student): reads everything, changes nothing.
- Data scientist: runs experiments and reads the model card.

## Scope
Release 1: pipeline, features, five models, evaluation, API, dashboard. Release 2: case assistant with cited sources.

## Non-goals
Real bank data, real-time streaming, blocking payments, legal compliance, filing reports, deciding guilt, multi-tenant
users, Kubernetes, Kafka, microservices.

## Release 1 acceptance tests

| No | Test | Where it is checked |
|---|---|---|
| A1 | A pipeline run on raw CSV creates partitioned Parquet and a quality report; a second run gives the same result | `tests/test_pipeline.py` |
| A2 | Bad rows are quarantined and exact duplicates are removed and counted | `tests/test_pipeline.py` |
| A3 | Spark and DuckDB give identical rows on the sample | `tests/test_spark_parity.py` |
| A4 | Changing or deleting future data never changes a past feature | `tests/test_leakage.py` |
| A5 | The GNN sampler never returns an edge at or after the scored transaction | `tests/test_leakage.py` |
| A6 | Split is by time, has no overlap and excludes the tail; no feature is a date | `tests/test_split.py` |
| A7 | Metrics agree with hand-computed cases and scikit-learn | `tests/test_metrics.py` |
| A8 | All five models train, score and save on the sample | `tests/test_end_to_end.py` |
| A9 | The test set can be opened once; opening is logged | `tests/test_end_to_end.py` |
| A10 | API: validation, login, rate limit, safe errors, audit log | `tests/test_api.py` |
| A11 | Dashboard: four pages work, and demo cases show when the API is down | `web` tests, browser check |
| A12 | The server does not import PyTorch or Spark | `tests/test_api.py` |
| A13 | GitHub Actions passes | After the owner pushes |
| A14 | Full HI-Small run: five models, 3 seeds, intervals, ablations, pattern recall, tail probe | After the owner runs Kaggle |
| A15 | LI-Small robustness run | After the owner runs Kaggle |

Release 2 starts only when A1 to A15 all pass.

## Release 2: case assistant
An investigator opens a case, clicks one button and gets a draft report. Every fact in it can be checked with one click.

### Release 2 acceptance tests

| No | Test | Where it is checked |
|---|---|---|
| A16 | Every document note has a title, section, link, version, access date and reuse terms. No full text is in the repository | `tests/test_search.py` |
| A17 | Search runs without a network, a key or an ML library. Keyword, meaning and combined search are measured on fixed questions | `tests/test_search.py`, `docs/EVALUATION.md` |
| A18 | The template report works for all 60 cases without a key, and passes the fact checker | `tests/test_assistant.py` |
| A19 | The checker finds each kind of planted error: amount, date, count, payment, account, direction, document, missing citation, verdict | `tests/test_assistant.py` |
| A20 | The agent repairs at most once, then uses the template. Timeouts, rate limits and bad output also lead to the template | `tests/test_agent.py` |
| A21 | Injected notes cannot change a case, reach the report as an instruction, or produce a verdict | `tests/test_agent.py`, evaluation |
| A22 | Creating, editing, approving and rejecting need login. A daily cap and a rate limit protect the free key | `tests/test_drafts.py` |
| A23 | Approval stores who, when and which version, and goes to the audit log. An edited draft needs approval again | `tests/test_drafts.py` |
| A24 | An existing Release 1 database gets the new table and keeps all its rows | `tests/test_drafts.py` |
| A25 | The assistant never receives the true laundering labels | `tests/test_agent.py` |
| A26 | With weak evidence the report says so | `tests/test_assistant.py`, evaluation |
| A27 | Evaluation on at least 30 cases: template, agent without checker, agent with checker. Raw outputs are saved | `scripts/evaluate_assistant.py`. The agent part needs the owner's key |
| A28 | The server with the assistant stays under 512 MB | CI job `server-image` |
| A29 | The panel works in the browser: progress, citations, sources, approve, edit, reject, example draft for visitors | `web` tests, browser check |
| A30 | All pages work at 375, 768 and 1440 px, by keyboard and with reduced motion | Browser check |

### Review of the Release 2 plan, done before coding
- **Security.** The strongest protection is that the agent has no tool that writes. The checker is plain code, so an injected
  text cannot talk it into accepting a wrong fact. Server code saves the draft.
- **Security.** Reports are shown as plain text, never as HTML. Provider errors are logged without the key and never shown.
- **RAM.** LangGraph adds about 36 MB on the laptop. No vector database and no ML model runs on the server: the search uses a
  word table of about 1 MB.
- **Free limits.** Groq lists 100 requests a day and 8,000 tokens a minute for the chosen model. So one draft may use at most two
  calls, the prompt is kept short, and the server has its own daily cap.
- **Over-engineering, removed:** chat, a multi-agent team, a vector database, a job queue, a second provider, streaming of single
  words, a separate table for approvals.
- **Existing data.** `create_all` adds missing tables and never changes old ones. So Release 2 only adds one new table.

## Risks

| Risk | Answer |
|---|---|
| Date tail leaks the label | Tail removed and measured separately, no date features |
| Laptop has under 6 GB RAM | Only the sample runs locally; the full data runs on Kaggle |
| Kaggle session ends | Each stage and each tuning trial is saved and skipped on the next run |
| GNN gets a smaller budget than LightGBM | Same number of trials, same validation metric, wall time logged |
| Few laundering rows in validation and test | Cluster bootstrap intervals, 3 seeds, paired differences |
| Free server sleeps | Dashboard ships with precomputed demo cases |
| Name clash | Documented in RESEARCH.md |

## Timeline
Week 1: research, pipeline, features. Week 2: models, evaluation, Kaggle runs. Week 3: product, docs, deployment.
Week 4: Release 2, only if Release 1 passes.

## Critical review, done before coding
- **Leakage.** Timestamps have minute precision, so "earlier" cannot be decided inside one minute. Rule: only strictly
  earlier minutes are visible. Currency rates come from training days only. Labels are never used in a feature.
- **Leakage.** Weekday would act as a date in a 10 day file. Removed. Total account history grows with time, so
  counts use fixed windows (24 h, 72 h) instead of "since the start".
- **Over-engineering.** Removed: feature store, message queue, graph database, separate worker, user table, ONNX.
- **RAM.** Two-hop scans are capped at the most recent 50 events and window counts at 500, because hub accounts have very
  many transactions. The server reads a small demo bundle, not the dataset.
- **Fairness.** The GNN gets the same tabular inputs as model 3, so model 4 against model 5 compares graph methods only.
