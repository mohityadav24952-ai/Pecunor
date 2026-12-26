# Kaggle steps

You need a free Kaggle account. Internet inside a notebook needs a phone-verified account. No card is needed.

**Run time.** Measured on 2026-12-26: LightGBM tuning took 2.5 hours, GNN tuning 10 minutes and GNN training 17 minutes.
The total time of each notebook was not recorded. Plan for up to one full session per notebook. Measured on the laptop with
random data: features for 1M payments take 5 s, so 5M should be quick. Tuning and GNN training are the slow parts. A session may last 12 hours, and the free GPU limit is 30 hours a week. If a session
stops, nothing is lost: see "If it stops".

## Part 1: upload the code
1. On your laptop, in the project folder, run `.venv\Scripts\python run.py kaggle`. It creates `build\pecunor_code.zip`.
2. On Kaggle choose **Create, New Dataset**. Upload the ZIP. Name it `pecunor-code`. Keep it **Private**.

## Part 2: data and tabular models (CPU)
3. **Create, New Notebook**. Then **File, Import Notebook** and choose `notebooks\01_data_and_tabular.ipynb`.
4. **Add Input**: search for "IBM Transactions for Anti Money Laundering" by ealtman2019, and your `pecunor-code`.
   Read and accept the data licence if Kaggle asks.
5. Settings: Accelerator **None**, Internet **On**.
6. **Save Version, Save & Run All (Commit)**. You can close the browser.
7. When it is finished, open the version and check that there is no red error. The output must have
   `pecunor_state_data.zip`.

## Part 3: GNN and final test (GPU)
8. Import `notebooks\02_gnn_and_final_test.ipynb` as a second notebook.
9. **Add Input**: the IBM data, `pecunor-code`, and the **output of your first notebook** (tab "Your Work").
10. Settings: Accelerator **GPU T4 x2**, Internet **On**. Do not choose P100: new PyTorch versions may not support it.
11. **Save Version, Save & Run All (Commit)**.
12. Download **`pecunor_results.zip`** from the Output tab.

## Part 4: bring the results back
13. Put the ZIP at `outputs\pecunor_results.zip` in the project folder.
14. In a new chat write: "Read PROGRESS.md. The Kaggle results are in outputs." The files are then checked and the
    results are filled in.

## If it stops
- The code stops by itself after 10.5 hours, saves everything and prints `NOT FINISHED`. This is normal.
- Each finished trial and each GNN epoch is saved in `pecunor_state_....zip`.
- Add the output of the stopped version as an input to the same notebook and run it again. Finished steps are skipped.
- If you want fewer trials, change `tuning_trials` in `configs/hi_small.yaml` before the first run, so that all three
  tuned models get the same number. Write the change in DECISIONS.md.

## Rules for honest results
- Do not change settings after the final test cell has run.
- If the test must be opened again, the program asks for a reason and writes it to the log.
