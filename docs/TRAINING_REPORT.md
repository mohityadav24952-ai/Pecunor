# Pecunor training report

Date: 2026-12-26. Datasets: IBM HI-Small and LI-Small. **All data is synthetic.** This is a student project. It uses no real
bank data and does not claim legal compliance. LightGBM and a graph neural network (GNN) were trained from zero. This is not
LLM fine-tuning.

Numbers are rounded to the nearest shown digit. Unless another file is named, every test number comes from
`server/data/results.json`. Tuning and validation numbers come from `docs/training/`. The full history is in
`docs/TRAINING_LOG.md`.

## 1. Summary

**Problem.** Criminals move money through chains of accounts. Only about 1 in 1,000 payments in this data is laundering, so
simple rules give many false alerts.

**Approach.** We compared five models, from simple rules to a GNN. The main question was how much information about the
network around a payment helps. Features use only earlier payments. All choices were made on validation days, and the test
days were opened once.

**Main result.** Graph features raise the PR-AUC of LightGBM from 0.207 to 0.436. The difference is +0.229 (+0.191 to +0.265), so
it is clear. The GNN reaches 0.444. This is not clearly different from LightGBM with graph features. With 500 alerts per day,
LightGBM with graph features finds 46% of the laundering payments, and 44% of its alerts are correct.

**Biggest weakness.** The served model alerts only on ACH payments. It missed all 122 laundering payments of other types.

## 2. Data, cleaning, split and leakage

| | HI-Small | LI-Small |
|---|---|---|
| Raw rows | 5,078,345 | 6,924,049 |
| Duplicates removed | 9 | 8 |
| Bad rows | 0 | 0 |
| Accounts | 515,088 | 705,907 |
| Laundering payments | 5,177 (0.102%) | 3,565 (0.051%) |

LI-Small numbers: `docs/training/li_small_quality_report.json`.

**Cleaning.** Rows with missing values, bad dates, amounts or labels go to quarantine. Exact copies are removed. Spark did the
cleaning on Kaggle, and a test proves that DuckDB gives the same rows on fake data.

**Split of HI-Small, by time and never random:**

| Part | Days in September 2022 | Payments | Laundering |
|---|---|---|---|
| Train | 1 to 6 | 3,248,919 | 2,530 |
| Validation | 7 and 8 | 965,521 | 1,036 |
| Test | 9 and 10 | 862,788 | 956 |

**How leakage was prevented**

- A feature may read only payments from a strictly earlier minute. Tests delete and change the future and check that no
  earlier feature changes. The GNN sampler has its own test.
- After 10 September, 59.1% of the 1,108 payments are laundering, so the date gives away the answer. These days are
  removed. No feature is a date. If the days stay in, a score that uses only the date rises from 0.002 to 0.245 PR-AUC.
- Currency rates come from training days only.
- `docs/training/test_log.json` shows one opening of the test set.

![Payments and laundering per day](training/plots/daily.png)

## 3. Features

| Group | Count | What it says | Why it was added |
|---|---|---|---|
| transaction | 8 | Amount, currencies, payment type, hour | The payment itself |
| history | 9 | Counts and sums in 24 and 72 hours, amount against the sender's average | Unusual behaviour of an account |
| fan | 7 | Number of different partners, repeated pairs | Money that is collected or spread |
| flow | 7 | Money in against money out, time since money came in | Mule accounts pass money on quickly |
| cycle | 1 | Shortest loop up to 4 steps | Money that returns to its start |
| neighbour | 3 | Activity of partners, common sources | Hidden links between accounts |

The first two groups are tabular (17 features). The other four are graph features (18).

## 4. Models

| Model | Input | How rare laundering is handled |
|---|---|---|
| Rules | 6 rules with limits from training data | Labels are not used |
| Logistic Regression | 17 tabular features | Balanced class weights |
| LightGBM, tabular | 17 tabular features | Tuned positive weight |
| LightGBM, tabular + graph | 17 tabular + 18 graph features | Tuned positive weight |
| GNN | 17 tabular features + earlier payments around both accounts | Tuned positive weight, all laundering rows and 10% of normal rows per epoch |

The GNN uses GINE layers in both directions. It reads the 10 most recent earlier payments of each account and then 5 for each
neighbour.

## 5. Tuning

Random search on validation PR-AUC, with 12 trials for each tuned model. The final models use 3 seeds.

| Model | Trials | Search range | Validation PR-AUC over trials | Final settings | Tuning time |
|---|---|---|---|---|---|
| LightGBM, tabular | 12 | learning rate 0.01 to 0.2, leaves 15 to 255, minimum rows per leaf 20 to 499, feature and row share 0.5 to 1, L2 0.01 to 100, positive weight 1 to 31.6 | 0.089 to 0.343 | `learning_rate` 0.07561, `num_leaves` 37, `min_data_in_leaf` 122, `feature_fraction` 0.6547, `bagging_fraction` 0.8997, `lambda_l2` 96.21, `scale_pos_weight` 1.634 | 46 min |
| LightGBM, tabular + graph | 12 | the same | 0.228 to 0.546 | `learning_rate` 0.07561, `num_leaves` 37, `min_data_in_leaf` 122, `feature_fraction` 0.6547, `bagging_fraction` 0.8997, `lambda_l2` 96.21, `scale_pos_weight` 1.634 | 105 min |
| GNN | 12 | hidden size 32, 64 or 96, layers 2 or 3, dropout 0 to 0.3, learning rate 0.0005 to 0.01, positive weight 1 to 10 | 0.174 to 0.394 | `hidden` 96, `layers` 3, `dropout` 0.2255, `lr` 0.00182, `positive_weight` 4.641 | 10 min |

Files: `docs/training/tuning/`. Tuning trials of the GNN had 4 epochs, final training up to 20. The final GNN training took
17 minutes for 3 seeds.

**Validation results of the final models** (`docs/training/frozen.json`):

| Model | Validation PR-AUC | Validation F1 |
|---|---|---|
| Rules | 0.0098 | 0.0593 |
| Logistic Regression | 0.0256 | 0.0693 |
| LightGBM, tabular | 0.3437 ± 0.0024 | 0.4121 ± 0.0023 |
| LightGBM, tabular + graph | 0.5453 ± 0.0024 | 0.5768 ± 0.0047 |
| GNN | 0.5406 ± 0.0036 | 0.5714 ± 0.0025 |

Validation was used for tuning, so these scores are too optimistic. Validation precision, recall, budget and calibration
values: Not measured yet, because the program did not save them.

## 6. Final test on HI-Small

| Model | PR-AUC (95% interval) | Precision | Recall | F1 | Precision at budget | Recall at budget |
|---|---|---|---|---|---|---|
| Rules | 0.004 (0.002 to 0.009) | 0.010 | 0.016 | 0.012 | 0.017 | 0.018 |
| Logistic Regression | 0.015 (0.012 to 0.020) | 0.012 | 0.271 | 0.023 | 0.041 | 0.043 |
| LightGBM, tabular | 0.207 (0.164 to 0.257) | 0.299 ± 0.002 | 0.300 ± 0.008 | 0.299 ± 0.003 | 0.313 ± 0.001 | 0.327 ± 0.001 |
| LightGBM, tabular + graph | 0.436 (0.368 to 0.507) | 0.406 ± 0.010 | 0.471 ± 0.003 | 0.436 ± 0.007 | 0.443 ± 0.002 | 0.464 ± 0.002 |
| GNN | 0.444 (0.375 to 0.518) | 0.378 ± 0.038 | 0.468 ± 0.008 | 0.417 ± 0.021 | 0.439 ± 0.003 | 0.459 ± 0.003 |

The alert budget is 500 per day. ± is the spread over 3 seeds. Rules and Logistic Regression ran once. A random order would
get a PR-AUC of about 0.001, the laundering rate of the test days.

| Comparison | PR-AUC difference (95% interval) | Clear? |
|---|---|---|
| Graph features added to LightGBM | +0.229 (+0.191 to +0.265) | Yes |
| GNN against tabular LightGBM | +0.238 (+0.186 to +0.285) | Yes |
| GNN against LightGBM with graph features | +0.008 (-0.026 to +0.041) | No, the interval includes zero |

![Precision and recall on the test days](training/plots/pr_curve.png)

## 7. Ablations

LightGBM with graph features was trained again without one group. One seed each, compared with the 3-seed mean of 0.436.

| Removed group | Test PR-AUC | Change (95% interval) |
|---|---|---|
| fan | 0.305 | -0.131 (-0.158 to -0.104) |
| flow | 0.375 | -0.061 (-0.083 to -0.044) |
| history | 0.405 | -0.031 (-0.047 to -0.018) |
| cycle | 0.430 | -0.006 (-0.014 to +0.001) |
| neighbour | 0.434 | -0.002 (-0.009 to +0.004) |

Without any graph features the PR-AUC is 0.207. Fan features matter most. For cycle and neighbour features no clear effect was
found.

## 8. Error analysis

**Recall by pattern** at 500 alerts per day, mean of 3 seeds:

| Pattern | Payments | LightGBM, tabular | LightGBM, tabular + graph | GNN |
|---|---|---|---|---|
| Fan-in | 57 | 58% | 87% | 70% |
| Fan-out | 65 | 55% | 82% | 86% |
| Gather-scatter | 127 | 49% | 78% | 78% |
| Scatter-gather | 110 | 58% | 78% | 94% |
| Random | 43 | 45% | 71% | 75% |
| Cycle | 55 | 45% | 67% | 75% |
| Stack | 84 | 56% | 65% | 52% |
| Bipartite | 44 | 39% | 59% | 40% |
| No named pattern | 371 | 2% | 2% | 2% |

Laundering without a named pattern is the hardest: it is 371 of 956 laundering payments, and almost none is found. The GNN is better on
scatter-gather. LightGBM with graph features is better on fan-in, stack and bipartite. These groups are small, so these are
hints and not proof.

![Recall by laundering pattern](training/plots/pattern_recall.png)

**Errors of the served model** (LightGBM with graph features, seed 1):

| Group of payments | Laundering | Missed | Alerts | False alerts |
|---|---|---|---|---|
| format: ACH | 834 | 388 | 1,000 | 554 |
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

- **ACH:** all 1,000 alerts are ACH payments. In training days ACH has the highest laundering rate. This comes from how the
  synthetic data was made.
- **Cases:** the alerts form 708 cases, and 173 of them (24%) contain laundering.
- **Risk values:** in the middle range the model says too high a risk. Where it says about 23%, the real rate is 12%.

![Calibration](training/plots/calibration.png)

## 9. HI-Small compared with LI-Small

| Model | HI-Small PR-AUC | LI-Small, not trained again | LI-Small, trained again |
|---|---|---|---|
| Rules | 0.004 | 0.002 | Not done |
| Logistic Regression | 0.015 | 0.005 | Not done |
| LightGBM, tabular | 0.207 ± 0.003 | 0.039 ± 0.001 | 0.045 ± 0.001 |
| LightGBM, tabular + graph | 0.436 ± 0.003 | 0.106 ± 0.004 | 0.124 ± 0.002 |
| GNN | 0.444 ± 0.015 | 0.138 ± 0.005 | Not done |

In the LI-Small test only 0.057% of payments are laundering, against 0.111% in HI-Small. All scores fall strongly, also after
training again. The order of the models stays the same, but no intervals were computed for LI-Small, so no model is called the
winner.

## 10. Problems and solutions

| Problem | Solution |
|---|---|
| Late days give away the answer | Removed from the split and measured separately |
| Payments have no seconds, so the order inside a minute is unknown | Only strictly earlier minutes are visible |
| Newer PyTorch broke PyTorch Geometric | PyTorch stays at 2.10.0 |
| A large GNN batch could fill the GPU memory | Batch size 1,024 instead of 2,048 |
| Kaggle sessions end after 12 hours | Every trial and epoch is saved, and a new run continues |
| The Spark test fails on Windows | It runs in GitHub Actions and is skipped on Windows |
| Some validation metrics were not saved | Not solved. They are marked "Not measured yet" |

Failed or repeated Kaggle runs: not confirmed yet.

## 11. Limits

- The data is synthetic. Quality on real bank data is unknown.
- The test covers only two days.
- The model depends on ACH and misses laundering without a named pattern.
- Validation days were used for early stopping, tuning, thresholds and calibration.
- Ablations have one seed. LI-Small results have no intervals.
- Very busy accounts are cut: 50 recent payments for loops and 500 for partner counts.
- The GNN had fewer epochs in tuning than in final training, which is a disadvantage for it.
- Results must not be placed beside the paper's scores as equals. `docs/MODEL_CARD.md` lists the differences.

## 12. How to repeat the training

1. Clone the repository. Run `py -3.12 run.py setup`, then `.venv\Scripts\python run.py test`.
2. Run `.venv\Scripts\python run.py kaggle`. It creates `build\pecunor_code.zip`.
3. On Kaggle, upload the ZIP as a private dataset named `pecunor-code`.
4. Import `notebooks/01_data_and_tabular.ipynb`. Add the IBM dataset and `pecunor-code`. Accelerator None, Internet On. Choose
   Save & Run All.
5. Import `notebooks/02_gnn_and_final_test.ipynb`. Add the same inputs and the output of notebook 1. Accelerator GPU T4 x2,
   Internet On. Choose Save & Run All.
6. Download `pecunor_results.zip` and unpack it to `outputs/hi_small`.
7. Check `test_log.json`, the row counts and the late days before you believe a score.

Details: `docs/KAGGLE.md`. A new run may give slightly different numbers.

## 13. Who did what

| Task | Person |
|---|---|
| Project idea, code, tests, dashboard and notebooks | Mohit, with an AI assistant |
| Starting the two Kaggle notebooks | Not confirmed yet: Mohit or Suraj |
| Checking the results, training log and this report | AI assistant, working with Suraj |
| Database and API deployment | Suraj, guided by an AI assistant |
| Dashboard deployment on Vercel | Not confirmed yet: Mohit or Suraj |

## 14. Interview questions

1. **What was your main result?** Graph features raised PR-AUC from 0.207 to 0.436 on synthetic test days. The 95% interval of
   the gain is 0.191 to 0.265.
2. **Did the GNN win?** No clear winner. It was 0.008 higher than LightGBM with graph features, but the interval goes from
   -0.026 to 0.041.
3. **Why PR-AUC and not accuracy?** Only 0.111% of the test payments are laundering. A model that finds nothing is 99.9%
   accurate.
4. **What does 0.436 mean?** A random order gets about 0.001. PR-AUC shows how well laundering is placed at the top of the list.
5. **How useful is it for a team?** With 500 alerts per day, 44% of alerts are correct and 46% of laundering payments are found.
6. **How did you prevent leakage?** Split by time, features from earlier minutes only, and tests that delete the future.
7. **What is the date trap?** After 10 September, 59.1% of payments are laundering. With those days a date-only cheat gets 0.245
   PR-AUC, without them 0.002.
8. **Which features matter most?** Fan features. Without them PR-AUC falls by 0.131.
9. **Did cycle features help?** No clear effect. The change is -0.006, and the interval includes zero.
10. **Where does the model fail?** It alerts only on ACH, and it finds only 2% of laundering without a named pattern.
11. **Why is the test score lower than validation?** Validation was used for tuning. The served model has 0.548 on validation and
    0.438 on test.
12. **Was tuning fair?** Each tuned model got 12 random trials. The GNN had only 4 epochs per trial, which is a disadvantage.
13. **Why 3 seeds and a bootstrap?** Seeds show the training spread. The bootstrap keeps payments of one laundering scheme
    together, so intervals are not too narrow.
14. **Does it work on other data?** On LI-Small, LightGBM with graph features falls to 0.106 PR-AUC, or 0.124 after training again.
15. **Would you use it in a bank?** No. The data is synthetic, the test is two days long, and a person must decide each case.

## 15. Resume points

Use only the points that describe your own work.

- Raised PR-AUC from 0.207 to 0.436 on synthetic IBM bank payments by adding 18 graph features to LightGBM.
  (`server/data/results.json`)
- Built a pipeline that cleans 5,078,345 synthetic payments and creates features from earlier payments only, with tests against
  data leakage. (`server/data/results.json`, part `quality`)
- Compared five models, including a graph neural network, with 95% bootstrap intervals. The GNN (0.444) was not clearly better
  than LightGBM with graph features (0.436). (`server/data/results.json`)
- Ran 36 tuning trials, 12 for each of three models, and opened the test set once.
  (`docs/training/tuning/`, `docs/training/test_log.json`)
