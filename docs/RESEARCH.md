# Research notes

All links below were opened on 2026-12-23. Numbers are copied from the linked source and belong to that source.
They are **not** Pecunor results.

## 1. The dataset paper

Altman et al., "Realistic Synthetic Financial Transactions for Anti-Money Laundering Models", NeurIPS 2023
Datasets and Benchmarks. Paper: https://arxiv.org/abs/2306.16424 . Code: https://github.com/IBM/Multi-GNN
(Apache 2.0). Data: https://www.kaggle.com/datasets/ealtman2019/ibm-transactions-for-anti-money-laundering-aml

| Topic | What the source says |
|---|---|
| Task | Edge classification: accounts are nodes, transactions are edges |
| Split | 60/20/20 by time. The code (`data_loading.py`) picks the two **day** boundaries closest to 60/20/20 |
| Main metric | F1 of the laundering class. The paper avoids accuracy because the classes are very imbalanced |
| Account ids | Not used as features, so a model cannot memorise launderers |
| GNN sampling | 2 layers, 100 one-hop and 100 two-hop neighbours |
| Graph features | Snap ML Graph Feature Preprocessor (GFP): 6 hour window for scatter-gather, 1 day for others, past data only |
| GNN compute | Roughly 1,000 GPU hours in total, including tuning (Appendix E). We cannot match that |

Reported F1 of the laundering class, in percent (Table 2, mean and standard deviation):

| Model | HI-Small | LI-Small |
|---|---|---|
| GIN | 28.70 ± 1.13 | 7.90 ± 2.78 |
| GIN + edge updates | 47.73 ± 7.86 | 20.62 ± 2.41 |
| PNA | 56.77 ± 2.41 | 16.45 ± 1.46 |
| GFP + LightGBM | 62.86 ± 0.25 | 20.83 ± 1.50 |
| GFP + XGBoost | 63.23 ± 0.17 | 27.30 ± 0.33 |

Table 3 is a useful warning: boosted trees trained on other HI data score about 0 F1 on LI-Small without retraining.

### Things we noticed in the official GNN code
1. `Timestamp` is an edge feature. With the date tail described below, this can reveal the label.
2. The test graph holds **all** transactions, and neighbour sampling has no time filter. So a scored
   transaction can receive messages from **later** transactions in the same period. The paper describes this as
   classifying a batch. Pecunor is stricter: only strictly earlier transactions are visible.
3. The test F1 is computed every epoch, but the reported epoch is chosen by validation F1.

## 2. The date trap

- The dataset page says the primary period of the Small files is 1 to 10 September 2022, and that
  transactions after it are all laundering.
- Discussion: https://www.kaggle.com/datasets/ealtman2019/ibm-transactions-for-anti-money-laundering-aml/discussion/427517 .
  The dataset creator explains that patterns started before 10 September are allowed to finish, while legitimate
  activity stops. The advice is to test on day 10, not day 11 and later.
- An independent audit (https://arxiv.org/abs/2605.18913) counts 5,078,345 rows in HI-Small, of which 1,108 rows
  fall on 11 to 18 September. It finds those days are **57 to 73% laundering per row**, not 100%.
- **The two sources disagree** (creator: no legitimate rows; audit: 57 to 73%). Our data-quality report measured
  this on 2026-12-26: 5,078,345 rows, 1,108 of them after 10 September, and **59.1% of those are laundering** (57 to 73%
  per day). This agrees with the audit. In LI-Small it is 60.1% of 223 rows.

What Pecunor does: the tail is removed from train, validation and headline test; it is reported separately; no
feature contains a date, day number or weekday; and a "date-only" probe shows how much a cheat would gain.

## 3. Follow-up work and common mistakes

| Source | Useful point |
|---|---|
| Egressy et al., AAAI 2024, https://arxiv.org/abs/2306.11586 | Directed multigraphs need reverse message passing, ports and ego ids. Table 13 gives recall per pattern on HI-Small. Multi-PNA finds 95.65% of fan-out but 33.33% of cycles and 0.62% of laundering with no pattern |
| SALT-GNN, https://arxiv.org/abs/2607.10131 | Dense receiver accounts hide laundering signals. States that a full GNN grid would need more than 2,000 GPU hours on HI-Small |
| Edge feature audit, https://arxiv.org/abs/2605.18913 | An early 15.9 point gain vanished after a bug fix. Lesson: test simple baselines and implementation errors first |
| Federated AML, https://arxiv.org/abs/2610.35996 | Uses the standard chronological split and reports pooled test F1 |

Mistakes to avoid: random split; features computed on the whole file; using the date; using account ids; choosing the
threshold on test; reporting accuracy or ROC-AUC only; treating transactions of one scheme as independent samples;
comparing with the paper when the setup differs.

## 4. Similar open-source projects

| Project | What it does | Lesson |
|---|---|---|
| https://github.com/pinheiro-dataworks/muletrace | **Same IBM data, and the first name of this project.** Account-level daily score, money tracer, checked copilot, AWS | See section 6 |
| https://github.com/namiqsarxanli-creator/graph-aml | Transaction-level GNN and LightGBM, leakage tests, cluster bootstrap, FastAPI | Closest in method |
| https://github.com/monishareddi/aml-graph | GNN and XGBoost. Its test period is stated as 8 to 18 September, so it includes the tail | Shows why the tail matters |
| https://github.com/Vineel12/Layerwise-AML | XGBoost with graph features against Multi-GNN | Notes that the Kaggle file differs from the paper's description, so even matching setups may not be comparable |

**What is honestly different here.** None of the single ideas is new. Pecunor combines them in this way:
1. The GNN and the "tabular + graph" LightGBM both get the *same* tabular base. The only difference is hand-made graph
   features against learned message passing, which is exactly the research question.
2. The GNN uses strict past-only neighbour sampling, tested with the same "delete the future" test as the features.
3. The date trap is measured as an experiment, not only mentioned.
4. Paired confidence intervals are reported for the *gain* from graph data, overall and per pattern.
5. Spark and DuckDB versions of the pipeline are tested to give the same rows.

Because public results on these same test days were read before the design, the test set is unseen by our models but
not unknown to the author. This is stated in the model card.

## 5. Free limits

| Service | Limit found on the official page | Effect |
|---|---|---|
| Kaggle, https://www.kaggle.com/docs/notebooks | 12 h per CPU or GPU session, 4 CPU cores, 30 GB RAM (29 GB with GPU), 20 GB saved disk | Checkpoint and resume |
| Kaggle GPU, https://www.kaggle.com/docs/efficient-gpu-usage | 30 GPU hours per week, sometimes higher | Tune the GNN on sampled negatives |
| Hugging Face, https://huggingface.co/docs/hub/spaces-overview | CPU hardware is free, but creating a **Docker or Gradio Space needs a paid plan**. Static Spaces are free | Not usable for the API |
| Render, https://render.com/docs/free | 750 free hours a month; sleeps after 15 minutes idle; free Postgres expires after 30 days. Free web service: 0.1 CPU, 512 MB (https://render.com/docs/compute-plans) | API here, small image, database elsewhere |
| Neon, https://neon.com/docs/introduction/plans | 1 GB per project, 100 CU-hours per project per month, 5 GB egress | PostgreSQL here |
| Supabase, https://supabase.com/pricing | 500 MB; free projects pause after 1 week without activity | Second choice |
| Vercel Hobby, https://vercel.com/docs/plans/hobby | 100 GB transfer, 1M function calls a month | Dashboard here |
| Groq, https://console.groq.com/docs/rate-limits | `openai/gpt-oss-20b`: 10 requests/min, 100/day, 8K tokens/min | Enough for Release 2, slowly |
| Gemini, https://ai.google.dev/gemini-api/docs/rate-limits | Limits depend on the project and are shown in AI Studio | Check in the account |

Not confirmed: whether Render or Neon ask for a card at sign-up. Check this before entering any detail; if a card is
required, stop. The dashboard still works with its built-in demo cases and no backend.

## 6. Is the name free?

The first name was MuleTrace. It was not free: a GitHub search for "muletrace" returned 55 repositories, and
pinheiro-dataworks/muletrace is very close in topic. So the project was renamed to Pecunor on 2026-12-24. A web search, a
GitHub name search, PyPI and npm showed no other project named Pecunor on that day. Trademarks and domains were not
checked. "Pecunia" is an existing banking app for Mac with a similar name.

## 7. Licence of the data

Community Data License Agreement, Sharing, 1.0: https://cdla.dev/sharing-1-0/
- Using the data and publishing **results** (metrics, plots, models) has no extra conditions (section 3.5), as long as the
  results hold no more than a very small part of the data (section 1.11).
- Publishing the data, or a changed part of it, must keep the same licence, keep attribution and mark changed files
  (section 3.1). This applies to demo cases that contain real rows from the IBM file. See DATA_CARD.md.
