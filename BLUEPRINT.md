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
