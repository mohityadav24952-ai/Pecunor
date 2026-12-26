# Training log

All data is synthetic (IBM Transactions for Anti Money Laundering). This is training of LightGBM and a graph neural network
from zero. It is not LLM fine-tuning.

**Rules of this file:** add an entry on the day of the run. Never delete an entry. Put a correction below a wrong entry.

> **Honest note.** Entries 1 to 10 were written on 2026-12-26, after the runs, from the saved output files. They were not
> written while the runs were going. Things that the files do not show are marked "not recorded" or "not confirmed".
> Failed or repeated Kaggle runs, if there were any, are not known yet.

Times are UTC and show when a result was saved, not when the run began. ± is the standard deviation over seeds. Numbers are rounded to the nearest shown digit. Files in
`docs/training/` are copies from the Kaggle output `pecunor_results.zip`. `server/data/results.json` is the full result file.

## Entry 1: Decisions and problems before the first real run

1. **Run:** 2026-12-23 to 2026-12-25. Git commits `7b1bbeb` to `8190365`. Mohit wrote the code with an AI assistant. The Windows fix: AI assistant, working with Suraj.

2. **Goal:** Make sure that the code, limits and settings are final before real data is used.

3. **Data:** Fake sample data only. Its scores are not model performance and are not shown here.

4. **Model and settings:** No model result. Settings fixed in `configs/hi_small.yaml`: 12 trials for each tuned model, 3 seeds, 500 alerts per day.

5. **Machine:** Laptop, CPU only.

6. **Validation results:** Not measured. Sample data only proves that the code runs.

7. **Comparison:** None.

8. **What went wrong:**

| Problem | Cause | Fix |
|---|---|---|
| PyTorch Geometric could not be imported | torch 2.16 removed `torch.jit.script` | torch stays at 2.10.0 (decision 23) |
| A GNN batch of 2,048 could need up to about 13 GB of GPU memory | Busy accounts make large neighbourhoods | Batch size 1,024 (decision 27) |
| The Spark parity test failed on Windows | Spark needs `winutils.exe` to write files | Skipped on Windows, still runs in CI (decision 33) |

9. **Learned, and next step:** Test on fake data first. Next: run the real data on Kaggle.

10. **Proof:** `docs/DECISIONS.md`, `HANDOVER.md` section 7.

## Entry 2: Clean HI-Small and LI-Small

1. **Run:** 2026-12-25, Kaggle notebook 1. Git commit: not recorded by the notebook. The folders `pecunor/`, `configs/` and `notebooks/` are the same in all commits from `b1cc535` to `8190365`. Who started the Kaggle notebook: not confirmed yet (Mohit or Suraj). Code: Mohit, with an AI assistant.

2. **Goal:** Is the raw data correct, and how strong is the date trap?

3. **Data:**

| Dataset | Raw rows | Duplicates removed | Bad rows | Laundering | Laundering share | Rows after 10 September | Laundering in those rows |
|---|---|---|---|---|---|---|---|
| HI-Small | 5,078,345 | 9 | 0 | 5,177 | 0.102% | 1,108 | 59.1% |
| LI-Small | 6,924,049 | 8 | 0 | 3,565 | 0.051% | 223 | 60.1% |

Date range: 1 to 18 September 2022. Only 1 to 10 September is used for training, validation and the main test.

4. **Model and settings:** No model. Spark pipeline with the rules in `pecunor/spark_job.py`.

5. **Machine:** Kaggle CPU. Time: not recorded. Memory problems: none recorded.

6. **Validation results:** Not a model run.

7. **Comparison:** The HI-Small row count and the 1,108 late rows agree with an independent audit (`docs/RESEARCH.md`, section 2).

8. **What went wrong:** No failure recorded. For LI-Small the source states 4.0K laundering rows, but we count 3,565. The reason is not known.

9. **Learned, and next step:** The late days hold about 59% laundering, so they must stay out of the main test. Next: baselines.

10. **Proof:** `server/data/results.json` (`quality`), `docs/training/li_small_quality_report.json`, `docs/training/plots/daily.png`.

## Entry 3: Baselines: rules and Logistic Regression

1. **Run:** 2026-12-25, 16:44 to 16:45, runs `rules-seed1` and `logistic-seed1`. Git commit: not recorded by the notebook. The folders `pecunor/`, `configs/` and `notebooks/` are the same in all commits from `b1cc535` to `8190365`. Who started the Kaggle notebook: not confirmed yet (Mohit or Suraj). Code: Mohit, with an AI assistant.

2. **Goal:** How far do simple methods get?

3. **Data:** HI-Small, 5,078,336 clean rows. Train: 1 to 6 September 2022, 3,248,919 rows, 2,530 laundering. Validation: 7 and 8 September, 965,521 rows, 1,036 laundering. Test (closed at this point): 9 and 10 September.

4. **Model and settings:** Rules: 6 rules with limits from training quantiles (0.99, and 0.999 for common sources), no labels used. Logistic Regression: 17 tabular features, balanced class weights, up to 300 iterations. Seed 1 only, because other seeds give the same result.

5. **Machine:** Kaggle CPU. Training time and memory: not recorded.

6. **Validation results:**

| Model | Seeds | PR-AUC | F1 at best threshold |
|---|---|---|---|
| Rules | 1 | 0.0098 | 0.0593 |
| Logistic Regression | 1 | 0.0256 | 0.0693 |

Precision, recall, precision and recall at the alert budget, and calibration error on validation: Not measured yet. The program saved only PR-AUC and F1 for validation.

7. **Comparison:** These are the first baselines.

8. **What went wrong:** No failure recorded.

9. **Learned, and next step:** Both are weak, but better than random ordering, which would get about 0.001. Next: LightGBM.

10. **Proof:** `docs/training/frozen.json`.

## Entry 4: LightGBM with tabular features

1. **Run:** 2026-12-25, 16:49 to 17:42, 12 tuning trials and seeds 1 to 3. Git commit: not recorded by the notebook. The folders `pecunor/`, `configs/` and `notebooks/` are the same in all commits from `b1cc535` to `8190365`. Who started the Kaggle notebook: not confirmed yet (Mohit or Suraj). Code: Mohit, with an AI assistant.

2. **Goal:** How strong is a good model without graph information?

3. **Data:** HI-Small, 5,078,336 clean rows. Train: 1 to 6 September 2022, 3,248,919 rows, 2,530 laundering. Validation: 7 and 8 September, 965,521 rows, 1,036 laundering. Test (closed at this point): 9 and 10 September.

4. **Model and settings:** 17 tabular features. Rare laundering: tuned `scale_pos_weight`. Up to 1,000 trees, stop after 50 trees without a better validation PR-AUC. Random search, 12 trials. Final settings: `learning_rate` 0.07561, `num_leaves` 37, `min_data_in_leaf` 122, `feature_fraction` 0.6547, `bagging_fraction` 0.8997, `lambda_l2` 96.21, `scale_pos_weight` 1.634.

| Trial | Settings | Validation PR-AUC | Seconds |
|---|---|---|---|
| 0 (best) | `learning_rate` 0.07561, `num_leaves` 37, `min_data_in_leaf` 122, `feature_fraction` 0.6547, `bagging_fraction` 0.8997, `lambda_l2` 96.21, `scale_pos_weight` 1.634 | 0.3429 | 226.9 |
| 1 | `learning_rate` 0.01316, `num_leaves` 135, `min_data_in_leaf` 61, `feature_fraction` 0.947, `bagging_fraction` 0.6451, `lambda_l2` 15.51, `scale_pos_weight` 8.317 | 0.3373 | 311.2 |
| 2 | `learning_rate` 0.03591, `num_leaves` 118, `min_data_in_leaf` 288, `feature_fraction` 0.5692, `bagging_fraction` 0.6297, `lambda_l2` 0.2203, `scale_pos_weight` 2.859 | 0.3078 | 273.0 |
| 3 | `learning_rate` 0.1207, `num_leaves` 189, `min_data_in_leaf` 435, `feature_fraction` 0.9484, `bagging_fraction` 0.9787, `lambda_l2` 0.1367, `scale_pos_weight` 1.361 | 0.1221 | 24.9 |
| 4 | `learning_rate` 0.08587, `num_leaves` 180, `min_data_in_leaf` 208, `feature_fraction` 0.5652, `bagging_fraction` 0.7285, `lambda_l2` 0.4905, `scale_pos_weight` 1.719 | 0.2982 | 205.3 |
| 5 | `learning_rate` 0.04864, `num_leaves` 254, `min_data_in_leaf` 186, `feature_fraction` 0.7661, `bagging_fraction` 0.8833, `lambda_l2` 18.23, `scale_pos_weight` 30.59 | 0.0891 | 37.2 |
| 6 | `learning_rate` 0.03425, `num_leaves` 232, `min_data_in_leaf` 423, `feature_fraction` 0.8756, `bagging_fraction` 0.887, `lambda_l2` 0.1986, `scale_pos_weight` 16.84 | 0.1782 | 189.7 |
| 7 | `learning_rate` 0.1307, `num_leaves` 27, `min_data_in_leaf` 235, `feature_fraction` 0.9851, `bagging_fraction` 0.8428, `lambda_l2` 12.41, `scale_pos_weight` 16.61 | 0.1377 | 230.0 |
| 8 | `learning_rate` 0.01229, `num_leaves` 120, `min_data_in_leaf` 196, `feature_fraction` 0.6083, `bagging_fraction` 0.6443, `lambda_l2` 35.07, `scale_pos_weight` 5.434 | 0.3386 | 436.6 |
| 9 | `learning_rate` 0.02913, `num_leaves` 129, `min_data_in_leaf` 94, `feature_fraction` 0.8104, `bagging_fraction` 0.652, `lambda_l2` 0.651, `scale_pos_weight` 4.664 | 0.3391 | 117.9 |
| 10 | `learning_rate` 0.08751, `num_leaves` 202, `min_data_in_leaf` 380, `feature_fraction` 0.7154, `bagging_fraction` 0.8333, `lambda_l2` 0.03683, `scale_pos_weight` 4.15 | 0.1614 | 104.1 |
| 11 | `learning_rate` 0.04899, `num_leaves` 183, `min_data_in_leaf` 54, `feature_fraction` 0.8895, `bagging_fraction` 0.6066, `lambda_l2` 0.8231, `scale_pos_weight` 16.78 | 0.1995 | 618.8 |

5. **Machine:** Kaggle CPU. Tuning: 2,775.6 seconds. Memory problems: none recorded.

6. **Validation results:**

| Model | Seeds | PR-AUC | F1 at best threshold |
|---|---|---|---|
| LightGBM, tabular | 3 | 0.3437 ± 0.0024 | 0.4121 ± 0.0023 |

Precision, recall, precision and recall at the alert budget, and calibration error on validation: Not measured yet. The program saved only PR-AUC and F1 for validation.

7. **Comparison:** Validation PR-AUC is 0.3437 ± 0.0024, against 0.0256 for Logistic Regression.

8. **What went wrong:** No failure recorded. Trials with a high learning rate or a high `scale_pos_weight` were often much worse.

9. **Learned, and next step:** This is the baseline for the research question. Next: add graph features with the same trials.

10. **Proof:** `docs/training/tuning/lgbm_tabular.json`, `docs/training/frozen.json`.

## Entry 5: LightGBM with tabular and graph features

1. **Run:** 2026-12-25, 17:46 to 19:35, 12 tuning trials and seeds 1 to 3. Git commit: not recorded by the notebook. The folders `pecunor/`, `configs/` and `notebooks/` are the same in all commits from `b1cc535` to `8190365`. Who started the Kaggle notebook: not confirmed yet (Mohit or Suraj). Code: Mohit, with an AI assistant.

2. **Goal:** How much do graph features add?

3. **Data:** HI-Small, 5,078,336 clean rows. Train: 1 to 6 September 2022, 3,248,919 rows, 2,530 laundering. Validation: 7 and 8 September, 965,521 rows, 1,036 laundering. Test (closed at this point): 9 and 10 September.

4. **Model and settings:** 17 tabular and 18 graph features. The same search, the same 12 random settings and the same stopping rule as entry 4. Final settings: `learning_rate` 0.07561, `num_leaves` 37, `min_data_in_leaf` 122, `feature_fraction` 0.6547, `bagging_fraction` 0.8997, `lambda_l2` 96.21, `scale_pos_weight` 1.634.

| Trial | Settings | Validation PR-AUC | Seconds |
|---|---|---|---|
| 0 (best) | `learning_rate` 0.07561, `num_leaves` 37, `min_data_in_leaf` 122, `feature_fraction` 0.6547, `bagging_fraction` 0.8997, `lambda_l2` 96.21, `scale_pos_weight` 1.634 | 0.5458 | 225.0 |
| 1 | `learning_rate` 0.01316, `num_leaves` 135, `min_data_in_leaf` 61, `feature_fraction` 0.947, `bagging_fraction` 0.6451, `lambda_l2` 15.51, `scale_pos_weight` 8.317 | 0.5303 | 314.1 |
| 2 | `learning_rate` 0.03591, `num_leaves` 118, `min_data_in_leaf` 288, `feature_fraction` 0.5692, `bagging_fraction` 0.6297, `lambda_l2` 0.2203, `scale_pos_weight` 2.859 | 0.4935 | 702.4 |
| 3 | `learning_rate` 0.1207, `num_leaves` 189, `min_data_in_leaf` 435, `feature_fraction` 0.9484, `bagging_fraction` 0.9787, `lambda_l2` 0.1367, `scale_pos_weight` 1.361 | 0.4128 | 750.2 |
| 4 | `learning_rate` 0.08587, `num_leaves` 180, `min_data_in_leaf` 208, `feature_fraction` 0.5652, `bagging_fraction` 0.7285, `lambda_l2` 0.4905, `scale_pos_weight` 1.719 | 0.4921 | 790.3 |
| 5 | `learning_rate` 0.04864, `num_leaves` 254, `min_data_in_leaf` 186, `feature_fraction` 0.7661, `bagging_fraction` 0.8833, `lambda_l2` 18.23, `scale_pos_weight` 30.59 | 0.5007 | 846.4 |
| 6 | `learning_rate` 0.03425, `num_leaves` 232, `min_data_in_leaf` 423, `feature_fraction` 0.8756, `bagging_fraction` 0.887, `lambda_l2` 0.1986, `scale_pos_weight` 16.84 | 0.3260 | 396.1 |
| 7 | `learning_rate` 0.1307, `num_leaves` 27, `min_data_in_leaf` 235, `feature_fraction` 0.9851, `bagging_fraction` 0.8428, `lambda_l2` 12.41, `scale_pos_weight` 16.61 | 0.2282 | 479.7 |
| 8 | `learning_rate` 0.01229, `num_leaves` 120, `min_data_in_leaf` 196, `feature_fraction` 0.6083, `bagging_fraction` 0.6443, `lambda_l2` 35.07, `scale_pos_weight` 5.434 | 0.5363 | 339.9 |
| 9 | `learning_rate` 0.02913, `num_leaves` 129, `min_data_in_leaf` 94, `feature_fraction` 0.8104, `bagging_fraction` 0.652, `lambda_l2` 0.651, `scale_pos_weight` 4.664 | 0.4953 | 669.8 |
| 10 | `learning_rate` 0.08751, `num_leaves` 202, `min_data_in_leaf` 380, `feature_fraction` 0.7154, `bagging_fraction` 0.8333, `lambda_l2` 0.03683, `scale_pos_weight` 4.15 | 0.3811 | 761.7 |
| 11 | `learning_rate` 0.04899, `num_leaves` 183, `min_data_in_leaf` 54, `feature_fraction` 0.8895, `bagging_fraction` 0.6066, `lambda_l2` 0.8231, `scale_pos_weight` 16.78 | 0.3129 | 32.7 |

5. **Machine:** Kaggle CPU. Tuning: 6,308.3 seconds. Memory problems: none recorded.

6. **Validation results:**

| Model | Seeds | PR-AUC | F1 at best threshold |
|---|---|---|---|
| LightGBM, tabular + graph | 3 | 0.5453 ± 0.0024 | 0.5768 ± 0.0047 |

Precision, recall, precision and recall at the alert budget, and calibration error on validation: Not measured yet. The program saved only PR-AUC and F1 for validation.

7. **Comparison:** Validation PR-AUC is 0.5453 ± 0.0024, against 0.3437 ± 0.0024 without graph features (entry 4).

8. **What went wrong:** No failure recorded.

9. **Learned, and next step:** Graph features help clearly on validation. Next: find out which group helps.

10. **Proof:** `docs/training/tuning/lgbm_graph.json`, `docs/training/frozen.json`.

## Entry 6: Ablations

1. **Run:** 2026-12-25, 19:38 to 19:54, five runs. Git commit: not recorded by the notebook. The folders `pecunor/`, `configs/` and `notebooks/` are the same in all commits from `b1cc535` to `8190365`. Who started the Kaggle notebook: not confirmed yet (Mohit or Suraj). Code: Mohit, with an AI assistant.

2. **Goal:** Which feature group matters?

3. **Data:** HI-Small, 5,078,336 clean rows. Train: 1 to 6 September 2022, 3,248,919 rows, 2,530 laundering. Validation: 7 and 8 September, 965,521 rows, 1,036 laundering. Test (closed at this point): 9 and 10 September.

4. **Model and settings:** LightGBM with the final settings of entry 5. One feature group is removed each time. Seed 1 only.

5. **Machine:** Kaggle CPU. Memory problems: none recorded.

6. **Validation results:**

| Removed group | Validation PR-AUC | Validation F1 |
|---|---|---|
| history | 0.5156 | 0.5360 |
| fan | 0.4331 | 0.4794 |
| flow | 0.5001 | 0.5367 |
| cycle | 0.5465 | 0.5764 |
| neighbour | 0.5433 | 0.5660 |

Precision, recall, precision and recall at the alert budget, and calibration error on validation: Not measured yet. The program saved only PR-AUC and F1 for validation.

7. **Comparison:** The full model with seed 1 has validation PR-AUC 0.5480.

8. **What went wrong:** No failure recorded. One seed is a weak basis for small differences.

9. **Learned, and next step:** Fan features matter most. Removing cycle or neighbour features changes little. Next: the GNN.

10. **Proof:** `docs/training/frozen.json`.

## Entry 7: Graph neural network

1. **Run:** 2026-12-26, 01:03 to 01:31, 12 tuning trials and seeds 1 to 3, Kaggle notebook 2. Git commit: not recorded by the notebook. The folders `pecunor/`, `configs/` and `notebooks/` are the same in all commits from `b1cc535` to `8190365`. Who started the Kaggle notebook: not confirmed yet (Mohit or Suraj). Code: Mohit, with an AI assistant.

2. **Goal:** Can a GNN learn more than our hand-made graph features?

3. **Data:** HI-Small, 5,078,336 clean rows. Train: 1 to 6 September 2022, 3,248,919 rows, 2,530 laundering. Validation: 7 and 8 September, 965,521 rows, 1,036 laundering. Test (closed at this point): 9 and 10 September.

4. **Model and settings:** GINE layers in both directions with edge updates. The same 17 tabular features as entry 4, plus the 10 most recent past payments of each account and then 5 for each neighbour. Rare laundering: tuned loss weight, all laundering rows and a new random 10% of normal rows in each epoch. Batch size 1,024, Adam. Tuning: 4 epochs per trial. Final training: up to 20 epochs, stop after 5 without improvement. Final settings: `hidden` 96, `layers` 3, `dropout` 0.2255, `lr` 0.00182, `positive_weight` 4.641.

| Trial | Settings | Validation PR-AUC | Seconds |
|---|---|---|---|
| 0 | `hidden` 32, `layers` 3, `dropout` 0.0643, `lr` 0.001266, `positive_weight` 6.302 | 0.3246 | 45.9 |
| 1 | `hidden` 96, `layers` 2, `dropout` 0.02605, `lr` 0.007281, `positive_weight` 1.951 | 0.3319 | 56.8 |
| 2 | `hidden` 64, `layers` 2, `dropout` 0.168, `lr` 0.0007585, `positive_weight` 1.818 | 0.3459 | 47.0 |
| 3 | `hidden` 32, `layers` 3, `dropout` 0.2595, `lr` 0.007341, `positive_weight` 9.068 | 0.2363 | 44.9 |
| 4 | `hidden` 32, `layers` 3, `dropout` 0.118, `lr` 0.0007405, `positive_weight` 2.865 | 0.2716 | 44.7 |
| 5 | `hidden` 32, `layers` 3, `dropout` 0.1038, `lr` 0.002466, `positive_weight` 5.843 | 0.2960 | 45.0 |
| 6 | `hidden` 32, `layers` 2, `dropout` 0.2522, `lr` 0.004749, `positive_weight` 5.943 | 0.1739 | 40.1 |
| 7 | `hidden` 32, `layers` 3, `dropout` 0.1348, `lr` 0.009148, `positive_weight` 4.849 | 0.2688 | 44.6 |
| 8 | `hidden` 32, `layers` 2, `dropout` 0.1101, `lr` 0.0009587, `positive_weight` 1.944 | 0.3405 | 40.1 |
| 9 | `hidden` 32, `layers` 2, `dropout` 0.04634, `lr` 0.003213, `positive_weight` 2.014 | 0.3576 | 40.0 |
| 10 (best) | `hidden` 96, `layers` 3, `dropout` 0.2255, `lr` 0.00182, `positive_weight` 4.641 | 0.3937 | 76.8 |
| 11 | `hidden` 96, `layers` 3, `dropout` 0.02169, `lr` 0.00516, `positive_weight` 1.634 | 0.3507 | 76.5 |

5. **Machine:** Kaggle GPU (the guide asks for T4 x2; the device used is not in the output files). Tuning: 602.4 seconds. Final training: 1,027.5 seconds. Memory problems: none recorded.

| Seed | Epochs run | Best epoch | Seconds |
|---|---|---|---|
| 1 | 17 | 12 | 323.8 |
| 2 | 20 | 17 | 380.4 |
| 3 | 17 | 12 | 323.3 |

6. **Validation results:**

| Model | Seeds | PR-AUC | F1 at best threshold |
|---|---|---|---|
| GNN | 3 | 0.5406 ± 0.0036 | 0.5714 ± 0.0025 |

Precision, recall, precision and recall at the alert budget, and calibration error on validation: Not measured yet. The program saved only PR-AUC and F1 for validation. The trial scores above use 10% of the normal validation rows with weights, so they are not exactly comparable with this table, which uses all rows.

7. **Comparison:** GNN 0.5406 ± 0.0036, LightGBM with graph features 0.5453 ± 0.0024 (entry 5). LightGBM is slightly higher on validation.

8. **What went wrong:** No failure recorded. The GNN had fewer epochs in tuning, which is a disadvantage for it.

9. **Learned, and next step:** The two are close. All settings are now final. Next: freeze and open the test set once.

10. **Proof:** `docs/training/tuning/gnn.json`, `docs/training/tuning/gnn_s1_history.json` (also s2 and s3), `docs/training/frozen.json`.

## Entry 8: Final test on HI-Small (A14)

1. **Run:** 2026-12-26, test opened once at 01:32:37. Git commit: not recorded by the notebook. The folders `pecunor/`, `configs/` and `notebooks/` are the same in all commits from `b1cc535` to `8190365`. Who started the Kaggle notebook: not confirmed yet (Mohit or Suraj). Code: Mohit, with an AI assistant.

2. **Goal:** What is the honest quality of the five models on unseen days?

3. **Data:** Test: 9 and 10 September 2022, 862,788 rows, 956 laundering (0.111%). Training and validation as before.

4. **Model and settings:** All thresholds, calibration values and models were frozen before the test. Intervals: 500 bootstrap rounds over laundering schemes and sender accounts.

5. **Machine:** Kaggle notebook 2. Results written at 01:36:12.

6. **Validation results:** See entries 3 to 7. **Test results, not validation:**

| Model | PR-AUC | 95% interval | Precision | Recall | F1 | Precision at budget | Recall at budget | Calibration error |
|---|---|---|---|---|---|---|---|---|
| Rules | 0.004 | 0.002 to 0.009 | 0.010 | 0.016 | 0.012 | 0.017 | 0.018 | 0.0011 |
| Logistic Regression | 0.015 | 0.012 to 0.020 | 0.012 | 0.271 | 0.023 | 0.041 | 0.043 | 0.0025 |
| LightGBM, tabular | 0.207 ± 0.003 | 0.164 to 0.257 | 0.299 ± 0.002 | 0.300 ± 0.008 | 0.299 ± 0.003 | 0.313 ± 0.001 | 0.327 ± 0.001 | 0.0010 |
| LightGBM, tabular + graph | 0.436 ± 0.003 | 0.368 to 0.507 | 0.406 ± 0.010 | 0.471 ± 0.003 | 0.436 ± 0.007 | 0.443 ± 0.002 | 0.464 ± 0.002 | 0.0007 |
| GNN | 0.444 ± 0.015 | 0.375 to 0.518 | 0.378 ± 0.038 | 0.468 ± 0.008 | 0.417 ± 0.021 | 0.439 ± 0.003 | 0.459 ± 0.003 | 0.0008 |

7. **Comparison:** PR-AUC differences with 95% intervals. Graph features added to LightGBM: +0.229 (+0.191 to +0.265). GNN against tabular LightGBM: +0.238 (+0.186 to +0.285). GNN against LightGBM with graph features: +0.008 (-0.026 to +0.041), so there is no clear difference.

8. **What went wrong:** The served model alerts only on ACH payments and misses all 122 laundering payments of other types. Test scores are lower than validation scores, which were used for tuning.

9. **Learned, and next step:** Graph information helps. The GNN is not clearly better than LightGBM with graph features. No setting may change now. Next: LI-Small.

10. **Proof:** `docs/training/test_log.json`, `server/data/results.json`, `docs/training/plots/`.

## Entry 9: Robustness test on LI-Small (A15)

1. **Run:** 2026-12-26, finished before 02:10:22. Git commit: not recorded by the notebook. The folders `pecunor/`, `configs/` and `notebooks/` are the same in all commits from `b1cc535` to `8190365`. Who started the Kaggle notebook: not confirmed yet (Mohit or Suraj). Code: Mohit, with an AI assistant.

2. **Goal:** Do the models still work when laundering is rarer?

3. **Data:** LI-Small, 6,924,041 clean rows. Test laundering rate 0.057%. That rate is equal to the days 9 and 10 September. The train and validation days are not in the result files.

4. **Model and settings:** First the HI-Small models without any change. Then both LightGBM models trained again on LI-Small with the settings from HI-Small, 3 seeds. The GNN was not trained again.

5. **Machine:** Kaggle notebook 2. Time: not recorded.

6. **Validation results:** Not saved for LI-Small. **Test results, not validation:**

| Model | PR-AUC | Precision at budget | Recall at budget |
|---|---|---|---|
| Rules (not retrained) | 0.002 ± 0.000 | 0.020 ± 0.000 | 0.030 ± 0.000 |
| Logistic Regression (not retrained) | 0.005 ± 0.000 | 0.019 ± 0.000 | 0.028 ± 0.000 |
| LightGBM, tabular (not retrained) | 0.039 ± 0.001 | 0.091 ± 0.002 | 0.137 ± 0.002 |
| LightGBM, tabular + graph (not retrained) | 0.106 ± 0.004 | 0.135 ± 0.003 | 0.202 ± 0.004 |
| GNN (not retrained) | 0.138 ± 0.005 | 0.140 ± 0.003 | 0.210 ± 0.004 |
| LightGBM, tabular (retrained, same settings) | 0.045 ± 0.001 | 0.096 ± 0.001 | 0.144 ± 0.001 |
| LightGBM, tabular + graph (retrained, same settings) | 0.124 ± 0.002 | 0.146 ± 0.001 | 0.219 ± 0.001 |

7. **Comparison:** All scores are much lower than on HI-Small (entry 8).

8. **What went wrong:** No failure recorded. No 95% intervals were computed for LI-Small, so no model is called the winner.

9. **Learned, and next step:** Quality depends strongly on how common laundering is. Next: check everything before publishing.

10. **Proof:** `server/data/results.json` (`robustness`), `docs/training/li_small_quality_report.json`.

## Entry 10: Check of the results before publishing

1. **Run:** 2026-12-26. Published in Git commit `fb4bd59`. AI assistant, working with Suraj.

2. **Goal:** Can the results be believed?

3. **Data:** The unpacked `pecunor_results.zip`.

4. **Model and settings:** No training.

5. **Machine:** Laptop.

6. **Validation results:** Not a model run.

7. **Comparison:** Rows and laundering of train, validation, test and late days add up to the full file. The test log shows one opening. Leakage, split, feature and metric tests passed again (31 tests).

8. **What went wrong:** PR-AUC could not be calculated again on the laptop, because the ZIP holds no single scores and the raw data is not here. Validation precision, recall, budget and calibration values were not saved.

9. **Learned, and next step:** No sign of leakage was found. A14 and A15 are marked as passed. If the state file of notebook 2 (`pecunor_state_full.zip`) is still on Kaggle, the missing validation values may be calculated without new training.

10. **Proof:** `docs/training/test_log.json`, `server/data/results.json`, `docs/MODEL_CARD.md`.
