# Model card

## Purpose
Rank synthetic bank transactions by laundering risk, so that a person can review the highest ones first.

**Not for:** real banking decisions, blocking accounts, legal reports, or judging a real person.

## Models

| Name | Input | Handling of rare laundering |
|---|---|---|
| Rules | 6 simple rules | None needed |
| Logistic Regression | Tabular features | Balanced class weights |
| LightGBM, tabular | Payment and account history | Tuned `scale_pos_weight` |
| LightGBM, tabular and graph | Above plus fan, flow, cycle and neighbour features | Tuned `scale_pos_weight` |
| GNN | Above tabular features plus past payments around both accounts | Tuned loss weight and sampled normal rows |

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

### Recall by pattern
Share of laundering payments inside the 500 daily alerts, mean of 3 seeds.

| Pattern | Payments | Schemes | LightGBM, tabular | LightGBM, tabular + graph | GNN | GNN minus LightGBM with graph (95% interval) |
|---|---|---|---|---|---|---|
| Fan-in | 57 | 18 | 0.58 | 0.87 | 0.70 | -0.18 (-0.37 to -0.01) |
| Fan-out | 65 | 20 | 0.55 | 0.82 | 0.86 | +0.04 (-0.07 to +0.14) |
| Gather-scatter | 127 | 37 | 0.49 | 0.78 | 0.78 | -0.01 (-0.11 to +0.10) |
| Scatter-gather | 110 | 22 | 0.58 | 0.78 | 0.94 | +0.17 (+0.05 to +0.28) |
| Random | 43 | 17 | 0.45 | 0.71 | 0.75 | +0.05 (-0.12 to +0.20) |
| Cycle | 55 | 22 | 0.45 | 0.67 | 0.75 | +0.07 (-0.09 to +0.24) |
| Stack | 84 | 22 | 0.56 | 0.65 | 0.52 | -0.12 (-0.23 to -0.01) |
| Bipartite | 44 | 16 | 0.39 | 0.59 | 0.40 | -0.19 (-0.41 to -0.01) |
| No named pattern | 371 | - | 0.02 | 0.02 | 0.02 | -0.01 (-0.02 to +0.01) |

Scatter-gather is clearly better with the GNN. Fan-in, stack and bipartite are better with LightGBM. The groups are small
and nine differences are checked at once, so treat single patterns as hints. All models miss almost all laundering without
a named pattern, which is 371 of the 956 laundering payments in the test.

### Ablations
LightGBM, tabular + graph, trained again without one feature group. One seed for each ablation, compared with the 3-seed
mean of the full model.

| Removed group | Change in PR-AUC (95% interval) |
|---|---|
| fan | -0.131 (-0.158 to -0.104) |
| flow | -0.061 (-0.083 to -0.044) |
| history | -0.031 (-0.047 to -0.018) |
| cycle | -0.006 (-0.014 to +0.001) |
| neighbour | -0.002 (-0.009 to +0.004) |

Fan features matter most. For the cycle and neighbour groups the interval includes zero, so no clear effect was found.

### Errors of the served model
LightGBM, tabular + graph, seed 1, at 500 alerts per day.

| Slice | Laundering | Missed | Alerts | False alerts |
|---|---|---|---|---|
| format: ACH | 834 | 388 | 1000 | 554 |
| format: Bitcoin | 10 | 10 | 0 | 0 |
| format: Cash | 19 | 19 | 0 | 0 |
| format: Cheque | 60 | 60 | 0 | 0 |
| format: Credit Card | 33 | 33 | 0 | 0 |
| format: Wire | 0 | 0 | 0 | 0 |
| sender: no payment in last 72 h | 379 | 218 | 489 | 328 |
| sender: active in last 72 h | 577 | 292 | 511 | 226 |
| amount: under 1,000 USD | 135 | 131 | 13 | 9 |
| amount: 1,000 to 50,000 USD | 793 | 357 | 975 | 539 |
| amount: 50,000 USD or more | 28 | 22 | 12 | 6 |

**The model alerts only on ACH payments.** In the training days, ACH has by far the highest laundering rate. This comes from
how the data was made, and the model must not be expected to work where that is different.

Grouped into cases, the 1,000 alerts become 708 cases. 173 of them (24%) contain laundering.
The dashboard shows only the 60 cases with the highest risk.

### Calibration
Expected calibration error is 0.0007, but this is small mainly because almost all payments have a risk near zero. In the
middle range the served model says a higher risk than the real rate:

| Mean predicted risk | Actual laundering rate | Payments |
|---|---|---|
| 2.4% | 1.2% | 9,220 |
| 7.6% | 3.2% | 3,314 |
| 22.8% | 12.1% | 1,190 |
| 54.3% | 38.6% | 428 |
| 81.8% | 79.9% | 154 |
| 95.6% | 100.0% | 87 |

### LI-Small robustness test
Laundering rate in this test: 0.057%. No intervals were computed here, so no model is called the winner.

| Model | PR-AUC | Precision at budget | Recall at budget |
|---|---|---|---|
| Rules (not retrained) | 0.002 ± 0.000 | 0.020 ± 0.000 | 0.030 ± 0.000 |
| Logistic Regression (not retrained) | 0.005 ± 0.000 | 0.019 ± 0.000 | 0.028 ± 0.000 |
| LightGBM, tabular (not retrained) | 0.039 ± 0.001 | 0.091 ± 0.002 | 0.137 ± 0.002 |
| LightGBM, tabular + graph (not retrained) | 0.106 ± 0.004 | 0.135 ± 0.003 | 0.202 ± 0.004 |
| GNN (not retrained) | 0.138 ± 0.005 | 0.140 ± 0.003 | 0.210 ± 0.004 |
| LightGBM, tabular (retrained, same settings) | 0.045 ± 0.001 | 0.096 ± 0.001 | 0.144 ± 0.001 |
| LightGBM, tabular + graph (retrained, same settings) | 0.124 ± 0.002 | 0.146 ± 0.001 | 0.219 ± 0.001 |

Scores are much lower than on HI-Small, also after training again. The GNN was not trained again.

### The date trap
One seed. 1,108 payments after 10 September, 59.1% of them laundering.

| Score | Test without the tail | Test with the tail |
|---|---|---|
| Date only (a cheat) | 0.002 | 0.245 |
| LightGBM, tabular | 0.206 | 0.371 |
| LightGBM, tabular + graph | 0.438 | 0.635 |
| GNN | 0.449 | 0.659 |

Keeping these days would make every model look better than it is.

### Validation results
Mean and spread over seeds, before the test was opened. Do not quote them as model quality: validation was used for tuning.

| Model | PR-AUC | F1 |
|---|---|---|
| Rules | 0.0098 | 0.0593 |
| Logistic Regression | 0.0256 | 0.0693 |
| LightGBM, tabular | 0.3437 ± 0.0024 | 0.4121 ± 0.0023 |
| LightGBM, tabular + graph | 0.5453 ± 0.0024 | 0.5768 ± 0.0047 |
| GNN | 0.5406 ± 0.0036 | 0.5714 ± 0.0025 |

Other validation metrics: Not measured yet, because the program did not save them. All runs, settings and proof files:
`docs/TRAINING_LOG.md`. Full report: `docs/TRAINING_REPORT.md`.

## How results are measured
- Time split, tuning on validation, test opened once and logged in `test_log.json`.
- PR-AUC, F1 at the threshold chosen on validation, precision and recall at the daily alert budget, calibration error.
- 3 seeds for LightGBM and GNN. 95% intervals from a cluster bootstrap.
- Accuracy and ROC-AUC are not headlined: a model that flags nothing is about 99.9% accurate on this data.

## Comparison with the paper
Our numbers must not be put next to the paper's F1 numbers as if they were equal. Differences:

| Topic | Paper | Pecunor |
|---|---|---|
| Days after 10 September | No mention of removing them | Removed |
| Date as a feature | GNN uses `Timestamp` | Not used |
| Graph seen at test time | All transactions, also later ones | Only strictly earlier ones |
| Graph features | Snap ML GFP, cycles up to length 10 | Own features, cycles up to length 4 |
| Tuning | About 1,000 GPU hours in total | Small free budget |

## Limits and risks
- Synthetic data. Quality on real data is unknown.
- Public results on the same test days were read before the design. The models never saw the test labels, but some
  choices may be influenced by what others reported.
- The same validation days are used for early stopping, tuning, threshold and calibration. Validation scores are
  therefore optimistic: the served model has PR-AUC 0.548 on validation and 0.438 on test. Only test scores should be quoted.
- Only the 50 most recent payments of an account are searched for loops. Very busy accounts can hide patterns.
- The test covers two days, so the results depend on a short period.
- Reasons come from SHAP values. They explain the model, not the crime.
- A false alert on a real person would cause harm. That is why a human decides and why this model must not be used on
  real people.
