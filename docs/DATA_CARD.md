# Data card

## Source
**IBM Transactions for Anti Money Laundering (AML)**, by Erik Altman (IBM).
https://www.kaggle.com/datasets/ealtman2019/ibm-transactions-for-anti-money-laundering-aml

Paper: Altman et al., "Realistic Synthetic Financial Transactions for Anti-Money Laundering Models", NeurIPS 2023,
https://arxiv.org/abs/2306.16424

**The data is synthetic.** A program created the people, companies, banks and payments. No real person is in it.

## Files used

| File | Use | Size stated by the source |
|---|---|---|
| HI-Small | Training and main test | 5M transactions, 515K accounts, 5.1K laundering |
| LI-Small | Final robustness test only | 7M transactions, 705K accounts, 4.0K laundering |

Measured by our own pipeline on 2026-12-26:

| File | Raw rows | Duplicates removed | Bad rows | Accounts | Laundering | Rows after 10 September | Laundering share of those rows |
|---|---|---|---|---|---|---|---|
| HI-Small | 5,078,345 | 9 | 0 | 515,088 | 5,177 | 1,108 | 59.1% |
| LI-Small | 6,924,049 | 8 | 0 | 705,907 | 3,565 | 223 | 60.1% |

The source states 4.0K laundering transactions for LI-Small, but we count 3,565. The reason is not known.

## Known problems
1. **Date trap.** The main period is 1 to 10 September 2022. Later days hold about 59% laundering. See RESEARCH.md section 2.
2. **Perfect labels.** Real banks never know all laundering. Results here are more optimistic than real life.
3. **Laundering without a named pattern.** The Patterns file covers 8 patterns, but not every laundering payment.
4. **Short period.** Ten days cannot show slow laundering or seasonal behaviour.
5. **Whole-world view.** The data shows all banks. A real bank sees only its own side.
6. **Not Indian data.** Payment types and amounts do not represent UPI, NEFT or IMPS.

## Cleaning rules
- Rows with a missing value, bad date, bad amount or bad label go to quarantine and are counted by reason.
- Rows that are equal in every field except the label are one transaction. If labels differ, laundering wins, and the
  conflict is counted.
- Bank numbers lose leading zeros. An account is `bank_account`.
- Amounts are changed to US dollars with rates measured from training days only.

## Licence
Community Data License Agreement, Sharing, 1.0: https://cdla.dev/sharing-1-0/

- Raw data is never committed. `data/` is in `.gitignore`.
- Metrics, charts and models are "Results" in the licence and have no extra conditions.
- `cases.json` holds a small number of selected and changed IBM rows. That file stays under CDLA
  Sharing 1.0. The code writes the credit, the change notice and the licence link into the file itself.

## Fake sample data
`pecunor/generator.py` makes a small file with the same columns. It is written from scratch, holds no IBM rows, and
makes laundering easy to find. It is for tests only.
