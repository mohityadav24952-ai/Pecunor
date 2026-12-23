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
**Not measured yet.** The full HI-Small run on Kaggle is not done.
<!-- results:end -->

## How results are measured
- Time split, tuning on validation, test opened once and logged in `test_log.json`.
- PR-AUC, F1 at the threshold chosen on validation, precision and recall at the daily alert budget, calibration error.
- 3 seeds for LightGBM and GNN. 95% intervals from a cluster bootstrap.
- Accuracy and ROC-AUC are not headlined: a model that flags nothing is about 99.9% accurate on this data.

## Comparison with the paper
Our numbers must not be put next to the paper's F1 numbers as if they were equal. Differences:

| Topic | Paper | MuleTrace |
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
  therefore optimistic. Only test scores should be quoted.
- Only the 50 most recent payments of an account are searched for loops. Very busy accounts can hide patterns.
- The test covers two days, so the results depend on a short period.
- Reasons come from SHAP values. They explain the model, not the crime.
- A false alert on a real person would cause harm. That is why a human decides and why this model must not be used on
  real people.
