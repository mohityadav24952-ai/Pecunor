"""Read-only facts about one case. These are the only tools the assistant has.

The class works on a plain copy of the case, not on a database session, so nothing here can change a case.
It never sees the true laundering labels: the server does not have them.
"""

from collections import Counter
from datetime import datetime
from typing import Any

from server.assistant.search import Library

MAX_NOTES, MAX_NOTE_CHARS = 5, 400


def when(time: str) -> str:
    return time[:16].replace("T", " ")


def usd(value: float) -> str:
    return f"{value:,.2f} USD"


class CaseFile:
    def __init__(self, case: dict[str, Any], library: Library) -> None:
        self.id: str = case["id"]
        self.library = library
        self.accounts: dict[str, str] = {a["id"]: a["role"] for a in case["accounts"]}
        # P1 is the first payment in time. The page shows the same numbers.
        self.payments: dict[str, dict[str, Any]] = {f"P{i}": t for i, t in enumerate(case["transactions"], 1)}
        self.notes: list[str] = [n["text"][:MAX_NOTE_CHARS] for n in case.get("notes", [])][-MAX_NOTES:]
        self.flagged = [p for p, t in self.payments.items() if t["flagged"]]

    def case_facts(self) -> dict[str, Any]:
        """Tool 1: totals of the case."""
        every = list(self.payments.values())
        hours = (
            datetime.fromisoformat(every[-1]["time"]) - datetime.fromisoformat(every[0]["time"])
        ).total_seconds() / 3600
        flagged = [self.payments[p] for p in self.flagged]
        return {
            "payments": len(every),
            "flagged_payments": len(flagged),
            "accounts": len(self.accounts),
            "flagged_total_usd": round(sum(t["amount_usd"] for t in flagged), 2),
            "all_total_usd": round(sum(t["amount_usd"] for t in every), 2),
            "first_time": when(every[0]["time"]),
            "last_time": when(every[-1]["time"]),
            "hours": round(hours, 1),
            "flagged_types": dict(Counter(t["payment_format"] for t in flagged)),
            "weak_evidence": self.weak,
        }

    def payment(self, number: str) -> dict[str, Any] | None:
        """Tool 2: one payment by its number."""
        return self.payments.get(number)

    def activity(self, account: str, only: list[str] | None = None) -> dict[str, Any]:
        """Tool 3: what one account received and sent, inside this case only."""
        chosen = {p: self.payments[p] for p in (self.payments if only is None else only)}
        got = {p: t for p, t in chosen.items() if t["target"] == account}
        sent = {p: t for p, t in chosen.items() if t["source"] == account}
        return {
            "received": len(got),
            "received_usd": round(sum(t["amount_usd"] for t in got.values()), 2),
            "sent": len(sent),
            "sent_usd": round(sum(t["amount_usd"] for t in sent.values()), 2),
            "payments": [p for p in chosen if p in got or p in sent],
        }

    def search_documents(self, query: str, top: int = 3) -> list[str]:
        """Tool 4: ids of the document notes that fit the question."""
        return self.library.search(query, top)

    @property
    def middle(self) -> list[str]:
        """Accounts where flagged money arrives and flagged money leaves later, most money first."""
        found = []
        for account in self.accounts:
            got = [t for p in self.flagged if (t := self.payments[p])["target"] == account]
            sent = [t for p in self.flagged if (t := self.payments[p])["source"] == account]
            if got and sent and min(t["time"] for t in got) <= max(t["time"] for t in sent):
                found.append((-sum(t["amount_usd"] for t in got + sent), account))
        return [account for _, account in sorted(found)]

    @property
    def hubs(self) -> list[tuple[str, str, list[str]]]:
        """Accounts that got flagged money from, or sent it to, at least 3 others: (account, direction, payments)."""
        found = []
        for account in self.accounts:
            for word, here, there in (("received", "target", "source"), ("sent", "source", "target")):
                mine = [p for p in self.flagged if self.payments[p][here] == account]
                if len({self.payments[p][there] for p in mine}) >= 3:
                    found.append((account, word, mine))
        return sorted(found, key=lambda f: -len(f[2]))

    @property
    def weak(self) -> bool:
        """One flagged payment, or two without money passing through an account, is too little to show a pattern."""
        return len(self.flagged) < 2 or (len(self.flagged) == 2 and not self.middle)

    @property
    def question(self) -> str:
        """The search question that fits the shape of this case."""
        parts = ["suspicious transactions with unusual patterns and no economic reason"]
        if self.middle:
            parts.append("money passes through the account, high turnover, layer or transfer money")
        if self.hubs:
            parts.append("large and complex transactions")
        return ". ".join(parts)
