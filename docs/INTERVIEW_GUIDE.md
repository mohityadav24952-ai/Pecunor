# Interview guide

Read this until you can explain each part without looking. Small examples are used everywhere.

## 1. The project in 30 seconds
> "MuleTrace finds money laundering in synthetic bank transactions. I compared rules, Logistic Regression, LightGBM and
> a graph neural network. My question was how much graph information helps over a strong tabular model, and for which
> laundering patterns. I was strict about leakage: a feature may only use earlier transactions, and tests check this. The
> best alerts are grouped into cases with a money trail, and a human decides."

Then give your measured result from MODEL_CARD.md. **If it says "Not measured yet", say that the full run is not done.**

## 2. Money laundering patterns
A **mule** is a person whose account is used to move criminal money. Laundering has three steps: **placement** (dirty
money enters), **layering** (it moves around to hide the source) and **integration** (it is spent as clean money).

| Pattern | Picture | Example |
|---|---|---|
| Fan-out | A pays B, C, D | One account splits 9 lakh into many payments |
| Fan-in | B, C, D pay A | Many small payments reach one collector |
| Gather-scatter | Many pay A, then A pays many | A central mule |
| Scatter-gather | A pays B, C, D, and they all pay E | Money splits and meets again |
| Cycle | A pays B, B pays C, C pays A | Money returns to its owner |
| Bipartite | A group pays another group | 3 senders, 3 receivers |
| Stack | Two bipartite layers, one after the other | Extra layer to hide the path |
| Random | A chain without a shape | A pays B, B pays C, C pays D |

## 3. Leakage
**Leakage** means the model learns from information it would not have in real life.

Three examples from this project:
1. **Random split.** Payment 1 of a laundering ring is in training and payment 2 is in test. The model remembers the
   ring. So we split by time.
2. **Future features.** "Number of payments by this account in the whole file" includes tomorrow. We count only earlier
   minutes.
3. **The date trap.** After 10 September, normal activity stops but laundering rings finish. A model that learns "late
   date means laundering" looks brilliant and is useless.

**How we test it.** Compute all features. Delete everything after day 3. Compute again. Every feature up to day 3 must be
exactly equal. If one number changes, it used the future.

## 4. Class imbalance
In HI-Small about 1 payment in 1,000 is laundering. A model that always says "normal" is 99.9% accurate and finds nothing.

What we do: give laundering rows more weight in the loss; for the GNN, use all laundering rows and a random 10% of
normal rows per epoch; measure with PR-AUC, not accuracy. We do not use SMOTE, because fake transactions would
create fake graph links.

## 5. Metrics
- **Precision**: of the alerts, how many are laundering? 100 alerts, 40 correct: 0.40.
- **Recall**: of all laundering, how much did we find? 200 cases, 40 found: 0.20.
- **F1**: one number that is high only if both are high. Here 2 × 0.4 × 0.2 / 0.6 = 0.27.
- **PR-AUC**: sort by score and move down the list. After each correct hit, note the precision. Average them.
  Example: hits at places 1 and 3. (1/1 + 2/3) / 2 = 0.83. **A random model gets about the laundering rate, 0.001**, not 0.5.
- **Why not ROC-AUC?** It uses the false positive **rate**. With 1,000,000 normal payments, a rate of 1% sounds small, but
  it is 10,000 false alerts.
- **Precision and recall at a budget**: a team can check only 500 alerts per day. How good are the top 500?
- **Calibration**: if the model says 20% for 100 payments, about 20 should be laundering.

## 6. LightGBM
A decision tree asks questions: "Did the sender receive money less than 30 minutes ago?" **Boosting** builds many small
trees. Each new tree corrects the errors of the earlier ones. LightGBM is fast because it puts values into bins and
always grows the leaf that helps most.

Why it is strong here: it handles missing values, different scales and combinations of features, and it needs no GPU.

**SHAP values** split one prediction into a part for each feature. "Fast pass-through: +1.2, amount: +0.4". We show the
largest positive ones as reasons.

## 7. How the GNN works
Accounts are **nodes**. Payments are **edges**. The graph is a **directed multigraph**: direction matters, and two
accounts can have many payments.

**Message passing**, step by step:
1. Every account starts with a simple vector. The sender and the receiver of the scored payment get a special mark.
2. Each payment creates a message from its amount, type, currency and age.
3. Each account adds up the messages of its payments and updates its vector.
4. Repeat. After 2 rounds, an account knows about accounts 2 steps away.
5. A small network reads the vectors of both accounts and the payment itself, and gives a risk.

Example: B is paid by A1, A2 and A3 and then pays C. After one round, B's vector holds "three messages came in". When
we score B to C, the model can learn that this looks like gather-scatter.

- **Both directions.** Without reverse messages, B hears only from accounts that pay it, not from accounts it pays.
- **Neighbour sampling.** Some accounts have thousands of payments. We take the 10 most recent, then 5 for each
  neighbour, all strictly earlier than the scored payment.
- **GINE** is the layer type: it sums messages (a sum can count, an average cannot) and uses edge information.

## 8. Graph features against a GNN
Graph features: **I** tell the model what matters, for example "number of senders in 24 h". GNN: the model **learns** what
matters. Features are easy to explain and fast. A GNN can find shapes I did not think of, but needs more data, time and
tuning. Both start from the same tabular inputs, so the comparison is fair.

## 9. The engineering
- **Pipeline**: raw CSV, checks, quarantine, remove duplicates, Parquet by day. A second run gives the same result
  (**idempotent**), because the new data replaces the old data only after a full write.
- **Parquet**: stores data by column, is compressed, and reads only the needed columns and days.
- **Spark or DuckDB**: Spark spreads work over many cores or machines. DuckDB runs in one process. For 5M rows, DuckDB is
  enough. I used Spark to show a scalable version, and a test proves that both give equal rows.
- **API**: FastAPI with strict input checks, login token, rate limits, and an audit log that only grows.
- **Dashboard**: static Next.js. If the free server sleeps, it shows saved demo cases.

## 10. Thirty questions

**1. Why this project?** Laundering is a graph problem with rare labels, so it tests data engineering, ML and honest evaluation together.

**2. Is this real bank data?** No. It is synthetic data from IBM. Real results could be very different.

**3. Why transactions and not accounts?** The label is on transactions, and an investigator needs an exact payment. A busy mule account also has many normal payments.

**4. How did you split the data?** By time at whole days, close to 60/20/20. Train is the oldest part. The tail after 10 September is removed.

**5. Why not cross-validation?** Random folds would mix future and past. Rolling time folds are possible, but ten days are too short for many folds.

**6. What is the date trap?** After the main period almost only laundering is left. I removed those days and measured how much a date-only cheat would gain.

**7. How do you prove there is no leakage?** I cannot prove it completely. I test the main risks: delete the future, change the future, same-minute payments, labels, and the sampler of the GNN.

**8. Why is the same minute not visible?** The data has no seconds, so I do not know which came first. Using it could show the future.

**9. Which features are "graph"?** Fan-in, fan-out, pass-through, loops of 2 to 4 steps, activity of neighbours, and common sources.

**10. Pass-through uses only one account. Is it a graph feature?** It is a border case. I put it there because it describes flow through a node. The ablation shows each group alone, so you can move the border.

**11. How do you find cycles quickly?** For a payment S to D, I mark accounts that recently paid S. Then I walk one or two steps forward from D. If I meet a mark and the times go forward, there is a loop.

**12. What is the cost of that?** At most 50 × 50 steps per payment, because I read only the 50 latest payments of an account.

**13. What do you lose with this limit?** Loops through very busy accounts can be missed. I state this in the model card.

**14. Why Numba?** The logic needs loops and binary search. Python is too slow, and Numba compiles it to machine code.

**15. Why LightGBM and not XGBoost?** Both are fine. LightGBM is fast on CPU and handles categories directly. The paper reports XGBoost slightly higher on HI-Small.

**16. How did you tune fairly?** Random search with equal trial counts and the same validation metric. GNN trials had fewer epochs, which is a disadvantage I report.

**17. Why 3 seeds?** One lucky run can mislead. I report mean and spread.

**18. Why a cluster bootstrap?** Payments of one ring are related. If I resample single payments, the interval is too narrow. I resample whole rings.

**19. What does the interval of the difference tell you?** If it includes zero, I cannot claim that one model is better.

**20. Why does recall differ by pattern?** Fan-in and fan-out are visible one step away. Long chains need more steps. Laundering with no pattern leaves little graph signal. Check my table before claiming this.

**21. What if LightGBM beats the GNN?** Then I say it. In the dataset paper, boosted trees with graph features also beat the basic GNNs on HI-Small.

**22. Can you compare with the paper?** Not directly. I removed the tail, used no date and showed the GNN only the past.

**23. How is the threshold chosen?** Best F1 on validation, then fixed. The product uses a daily budget instead.

**24. What is Platt scaling?** A small logistic regression that turns scores into better probabilities. It keeps the order of the scores.

**25. How are cases made?** Alerts that share an account within 72 hours are joined with union-find, up to 40 payments.

**26. How did you open the test set only once?** The program writes the time to a log and refuses a second run without a written reason.

**27. Why no PyTorch on the server?** The free server has 512 MB. LightGBM is small and fast. A test checks that heavy libraries are not imported.

**28. How is the API protected?** Hashed password with scrypt, token for one hour, strict inputs, size and rate limits, and errors without internal details.

**29. How would this change for a real bank?** Late and missing labels, only one bank's view, drift checks, privacy, access control, fairness tests, model approval, and investigator feedback.

**30. What would you improve?** Longer data, rolling time tests, more GNN tuning, larger datasets, and a study of how useful the reasons are for people.

## 11. Be honest about help
If asked, say that you used an AI assistant to build this. Then show that you understand it: open
`muletrace/history.py`, explain `past_end`, and run `tests/test_leakage.py` live. Before the interview, change one feature
yourself and see which test reacts.
