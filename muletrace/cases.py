"""Group flagged transactions into cases and export the files that the app needs."""

import shutil
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import lightgbm as lgb
import numpy as np

from muletrace.data import CURRENCIES, PAYMENT_FORMATS, account_names
from muletrace.experiment import LGBM_MODELS, Experiment, calibrate, read_json, write_json
from muletrace.metrics import daily_alerts
from muletrace.reasons import explain

LINK_MINUTES = 72 * 60
MAX_CASE_SIZE = 40
MAX_CONTEXT = 10
NOTICES = {
    "sample": "Fake data made by the MuleTrace generator. No real people, accounts or banks.",
    "ibm": (
        "Synthetic data. Contains rows from 'IBM Transactions for Anti Money Laundering (AML)' by Erik Altman (IBM), "
        "https://www.kaggle.com/datasets/ealtman2019/ibm-transactions-for-anti-money-laundering-aml , selected and "
        "changed by MuleTrace. This file is shared under the Community Data License Agreement - Sharing - 1.0, "
        "https://cdla.dev/sharing-1-0/"
    ),
}


def group_alerts(src: np.ndarray, dst: np.ndarray, minute: np.ndarray) -> list[list[int]]:
    """Join alerts that share an account and are at most 72 hours apart. Inputs hold flagged rows, in time order."""
    parent = list(range(len(src)))
    size = [1] * len(src)

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    latest: dict[int, int] = {}
    for i in range(len(src)):
        for account in {int(src[i]), int(dst[i])}:
            j = latest.get(account)
            if j is not None and minute[i] - minute[j] <= LINK_MINUTES:
                a, b = find(i), find(j)
                if a != b and size[a] + size[b] <= MAX_CASE_SIZE:
                    parent[a] = b
                    size[b] += size[a]
            latest[account] = i
    groups: dict[int, list[int]] = {}
    for i in range(len(src)):
        groups.setdefault(find(i), []).append(i)
    return list(groups.values())


def context_rows(exp: Experiment, rows: np.ndarray) -> list[int]:
    """The latest earlier payment into each sender of the case, within 24 h. It shows where the money came from."""
    d, led, found = exp.data, exp.ledger, set()
    inside = set(rows.tolist())
    for r in rows:
        account = d.src[r]
        incoming = led.in_rows[led.in_start[account] : led.in_start[account + 1]]
        earlier = incoming[(d.minute[incoming] < d.minute[r]) & (d.minute[incoming] >= d.minute[r] - 1440)]
        if len(earlier) and int(earlier[-1]) not in inside:
            found.add(int(earlier[-1]))
    return sorted(found)[:MAX_CONTEXT]


def role_of(account: int, senders: set[int], receivers: set[int]) -> str:
    if account in senders and account in receivers:
        return "pass-through"
    return "source" if account in senders else "destination"


def build_cases(exp: Experiment, limit: int = 60) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Return the highest-risk cases and a summary that uses the labels of all cases."""
    d = exp.data
    frozen = read_json(exp.cfg.output_dir / "frozen.json")
    model, seed = frozen["served_model"], frozen["served_seed"]
    fixed = frozen["models"][f"{model}_s{seed}"]
    risk = calibrate(exp.load_score(model, seed, "test"), fixed)
    flagged = np.nonzero(daily_alerts(risk, d.day[exp.test], exp.cfg.daily_budget))[0]
    rows = exp.test[flagged]
    risk_of = dict(zip(rows.tolist(), risk[flagged].tolist(), strict=True))
    groups = [rows[g] for g in group_alerts(d.src[rows], d.dst[rows], d.minute[rows])]
    groups.sort(key=lambda g: (-max(risk_of[r] for r in g.tolist()), -len(g), int(g[0])))
    good = sum(bool(exp.y[g].any()) for g in groups)
    summary = {
        "alerts": len(rows),
        "cases": len(groups),
        "cases_with_laundering": good,
        "case_precision": good / max(len(groups), 1),
    }

    booster = lgb.Booster(model_file=str(exp.model_path(model, seed)))
    columns = LGBM_MODELS[model]
    names = account_names(exp.cfg)
    cases = []
    for number, group in enumerate(groups[:limit], start=1):
        extra = context_rows(exp, group)
        members = sorted([*group.tolist(), *extra], key=lambda r: (d.minute[r], r))
        values, _ = exp.part(np.array(members), columns)
        impact = np.asarray(booster.predict(values, pred_contrib=True))[:, :-1]
        transactions = []
        for k, r in enumerate(members):
            transactions.append(
                {
                    "tx_id": str(d.tx_id[r]),
                    "time": datetime.fromtimestamp(int(d.minute[r]) * 60, UTC).strftime("%Y-%m-%dT%H:%M:00Z"),
                    "source": names[d.src[r]],
                    "target": names[d.dst[r]],
                    "amount_usd": round(float(d.amount[r]), 2),
                    "currency": ["Unknown", *CURRENCIES][d.pay_currency[r]],
                    "payment_format": ["Unknown", *PAYMENT_FORMATS][d.payment_format[r]],
                    "flagged": r in risk_of,
                    "risk": round(risk_of[r], 6) if r in risk_of else None,
                    "reasons": explain(columns, values[k].tolist(), impact[k].tolist()) if r in risk_of else [],
                }
            )
        flagged_tx = [t for t in transactions if t["flagged"]]
        top = max(flagged_tx, key=lambda t: t["risk"])
        senders, receivers = set(d.src[members].tolist()), set(d.dst[members].tolist())
        cases.append(
            {
                "id": f"MT-{number:04d}",
                "risk": top["risk"],
                "flagged_count": len(flagged_tx),
                "total_usd": round(sum(t["amount_usd"] for t in flagged_tx), 2),
                "first_time": transactions[0]["time"],
                "last_time": transactions[-1]["time"],
                "reasons": top["reasons"],
                "accounts": [
                    {"id": names[a], "role": role_of(a, senders, receivers)} for a in sorted(senders | receivers)
                ],
                "transactions": transactions,
            }
        )
    return cases, summary


def export(exp: Experiment) -> Path:
    """Write the small bundle used by the server and the dashboard."""
    folder = exp.cfg.output_dir / "export"
    folder.mkdir(parents=True, exist_ok=True)
    frozen = read_json(exp.cfg.output_dir / "frozen.json")
    model, seed = frozen["served_model"], frozen["served_seed"]
    cases, summary = build_cases(exp)
    results = read_json(exp.cfg.output_dir / "results.json") | {"case_summary": summary}
    results["robustness"] = read_json(exp.cfg.output_dir / "robustness.json")
    results["quality"] = read_json(exp.cfg.output_dir / "quality_report.json")
    write_json(folder / "results.json", results)
    notice = NOTICES["sample" if exp.cfg.data_kind == "sample" else "ibm"]
    write_json(folder / "cases.json", {"notice": notice, "data_kind": exp.cfg.data_kind, "cases": cases})
    write_json(
        folder / "model_info.json",
        {
            "model": model,
            "data_kind": exp.cfg.data_kind,
            "features": LGBM_MODELS[model],
            "calibration": frozen["models"][f"{model}_s{seed}"],
        },
    )
    shutil.copyfile(exp.model_path(model, seed), folder / "model.txt")
    return folder
