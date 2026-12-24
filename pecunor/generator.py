"""Make a small fake dataset in the same file format as the IBM data.

It is written from scratch and holds no IBM rows. The laundering here is easy on purpose, so scores on this data
only prove that the code runs.
"""

import csv
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np

HEADER = [
    "Timestamp", "From Bank", "Account", "To Bank", "Account", "Amount Received", "Receiving Currency",
    "Amount Paid", "Payment Currency", "Payment Format", "Is Laundering",
]  # fmt: skip
PATTERNS = [
    "FAN-OUT", "FAN-IN", "CYCLE", "SCATTER-GATHER", "GATHER-SCATTER", "BIPARTITE", "STACK", "RANDOM",
]  # fmt: skip
USD_VALUE = {"US Dollar": 1.0, "Euro": 1.17, "Rupee": 0.0136, "Yuan": 0.149}
FORMATS = ["Cheque", "Credit Card", "ACH", "Cash", "Wire", "Reinvestment"]
START = datetime(2022, 9, 1)

Edge = tuple[int, int, float]  # sender, receiver, hours after the scheme starts


def pattern_edges(pattern: str, accounts: np.ndarray, rng: np.random.Generator) -> list[Edge]:
    """Return the transactions of one laundering scheme."""
    a = [int(x) for x in accounts]
    if pattern == "FAN-OUT":
        return [(a[0], x, i * 0.5) for i, x in enumerate(a[1:7])]
    if pattern == "FAN-IN":
        return [(x, a[0], i * 0.5) for i, x in enumerate(a[1:7])]
    if pattern == "CYCLE":
        ring = a[:4]
        return [(ring[i], ring[(i + 1) % 4], i * 5.0) for i in range(4)]
    if pattern == "SCATTER-GATHER":
        middle = a[2:7]
        return [(a[0], m, i * 0.3) for i, m in enumerate(middle)] + [
            (m, a[1], 8 + i * 0.3) for i, m in enumerate(middle)
        ]
    if pattern == "GATHER-SCATTER":
        return [(x, a[0], i * 0.3) for i, x in enumerate(a[1:5])] + [
            (a[0], x, 8 + i * 0.3) for i, x in enumerate(a[5:9])
        ]
    if pattern == "BIPARTITE":
        return [(s, r, float(rng.uniform(0, 10))) for s in a[:3] for r in a[3:6]]
    if pattern == "STACK":
        first = [(s, m, float(rng.uniform(0, 5))) for s in a[:2] for m in a[2:5]]
        return first + [(m, r, 8 + float(rng.uniform(0, 5))) for m in a[2:5] for r in a[5:7]]
    return [(a[i], a[i + 1], i * 4.0) for i in range(5)]  # RANDOM: a simple walk


def generate(
    csv_path: Path, patterns_path: Path, n_normal: int = 30_000, n_accounts: int = 1_500, seed: int = 7
) -> None:
    """Write the transactions CSV and the patterns text file."""
    rng = np.random.default_rng(seed)
    names = list(USD_VALUE)
    banks = [f"{b:03d}" for b in rng.integers(1, 40, n_accounts)]
    accounts = [f"8{i:07X}0" for i in range(n_accounts)]
    home_currency = rng.choice(names, n_accounts, p=[0.55, 0.25, 0.1, 0.1])

    def row(when: datetime, s: int, r: int, usd: float, fmt: str, label: int, same_currency: bool) -> list[str]:
        pay = home_currency[s]
        recv = pay if same_currency else home_currency[r]
        return [
            when.strftime("%Y/%m/%d %H:%M"), banks[s], accounts[s], banks[r], accounts[r],
            f"{usd / USD_VALUE[recv]:.2f}", recv, f"{usd / USD_VALUE[pay]:.2f}", pay, fmt, str(label),
        ]  # fmt: skip

    # Normal activity: a few busy accounts and many quiet ones, all inside the 10 day period.
    weight = rng.pareto(2.5, n_accounts) + 0.2
    weight /= weight.sum()
    senders = rng.choice(n_accounts, n_normal, p=weight)
    receivers = rng.choice(n_accounts, n_normal, p=weight)
    minutes = rng.integers(0, 10 * 24 * 60, n_normal)
    amounts = np.maximum(rng.lognormal(5.5, 1.8, n_normal), 1.0)
    formats = rng.choice(FORMATS, n_normal, p=[0.35, 0.3, 0.12, 0.1, 0.05, 0.08])
    same = rng.random(n_normal) > 0.1
    rows = []
    for i in range(n_normal):
        s = int(senders[i])
        r = s if formats[i] == "Reinvestment" else int(receivers[i])
        when = START + timedelta(minutes=int(minutes[i]))
        rows.append(row(when, s, r, float(amounts[i]), str(formats[i]), 0, bool(same[i])))

    # Laundering schemes. Late ones run past 10 September, which copies the date trap in the real data.
    text: list[str] = []
    for i in range(96):
        pattern = PATTERNS[i % len(PATTERNS)]
        members = rng.choice(n_accounts, 9, replace=False)
        begin = START + timedelta(hours=float(rng.uniform(2, 239) if i < 84 else rng.uniform(231, 239)))
        usd = float(rng.lognormal(8.8, 0.6))
        text.append(f"BEGIN LAUNDERING ATTEMPT - {pattern}:  fake sample")
        for s, r, hours in pattern_edges(pattern, members, rng):
            item = row(begin + timedelta(hours=hours), s, r, usd * float(rng.uniform(0.9, 1.0)), "ACH", 1, False)
            rows.append(item)
            text.append(",".join(item))
        text += [f"END LAUNDERING ATTEMPT - {pattern}", ""]

    # Laundering that follows no named pattern.
    for _ in range(60):
        s, r = (int(x) for x in rng.choice(n_accounts, 2, replace=False))
        when = START + timedelta(minutes=int(rng.integers(0, 10 * 24 * 60)))
        rows.append(row(when, s, r, float(rng.lognormal(7, 1)), "Cheque", 1, False))

    rng.shuffle(rows)
    # Dirty rows that the pipeline must handle: 5 exact copies and 3 broken rows.
    rows += [list(r) for r in rows[:5]]
    broken = [list(r) for r in rows[10:13]]
    broken[0][0] = "not a date"
    broken[1][5] = "abc"
    broken[2][10] = "7"
    rows += broken

    csv_path.parent.mkdir(parents=True, exist_ok=True)
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(HEADER)
        writer.writerows(rows)
    patterns_path.write_text("\n".join(text) + "\n", encoding="utf-8")
