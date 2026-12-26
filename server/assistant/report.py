"""The shape of a report, and the template report that needs no AI model."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from server.assistant.facts import CaseFile, usd, when

Section = Literal["what_happened", "money_trail", "why_flagged", "next_steps", "limits"]
SECTIONS: dict[str, str] = {
    "what_happened": "What happened",
    "money_trail": "Money trail",
    "why_flagged": "Why it was flagged",
    "next_steps": "What to check next",
    "limits": "Limits of this report",
}
WEAK = "The evidence in this case is weak"


class Claim(BaseModel):
    """One statement with its evidence. `case_totals` means that the numbers come from the totals of the whole case."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    section: Section
    text: str = Field(min_length=1, max_length=600)
    payments: list[str] = Field(max_length=60)
    documents: list[str] = Field(max_length=4)
    case_totals: bool


def plural(n: int, word: str) -> str:
    return f"{n} {word}" + ("" if n == 1 else "s")


def first_sentence(text: str) -> str:
    return text.split(". ")[0].rstrip(".") + "."


def template(case: CaseFile) -> list[Claim]:
    """Every sentence is filled from the case, so it always works and always passes the checker."""
    out: list[Claim] = []

    def add(section: Section, text: str, payments: list[str] | None = None, documents: list[str] | None = None) -> None:
        out.append(
            Claim(section=section, text=text, payments=payments or [], documents=documents or [],
                  case_totals=not payments and not documents)
        )  # fmt: skip

    f = case.case_facts()
    add(
        "what_happened",
        f"The model flagged {f['flagged_payments']} of {plural(f['payments'], 'payment')} in this case. "
        f"The flagged money adds up to {usd(f['flagged_total_usd'])}. "
        f"The case has {plural(f['accounts'], 'account')}.",
    )
    if f["payments"] > 1:
        add("what_happened", f"The first payment was on {f['first_time']} and the last on {f['last_time']}.")
    big = max(case.flagged, key=lambda p: case.payments[p]["amount_usd"])
    t = case.payments[big]
    add(
        "what_happened",
        f"The largest flagged payment is {big}: {usd(t['amount_usd'])} from {t['source']} to {t['target']} "
        f"on {when(t['time'])}, paid by {t['payment_format']}.",
        [big],
    )

    for account in case.middle[:3]:
        a = case.activity(account, case.flagged)
        add(
            "money_trail",
            f"{account} received {plural(a['received'], 'payment')} worth {usd(a['received_usd'])} and sent "
            f"{plural(a['sent'], 'payment')} worth {usd(a['sent_usd'])}. Money came in and went out again.",
            a["payments"],
        )
    hubs = [h for h in case.hubs if h[0] not in case.middle[:3]]
    for account, word, mine in hubs[:2]:
        side = "source" if word == "received" else "target"
        others = len({case.payments[p][side] for p in mine})
        money = sum(case.payments[p]["amount_usd"] for p in mine)
        way = "from" if word == "received" else "to"
        add(
            "money_trail",
            f"{account} {word} {plural(len(mine), 'payment')} worth {usd(money)} {way} {others} different accounts.",
            mine,
        )
    if not case.middle and not case.hubs:
        for p in case.flagged[:3]:
            t = case.payments[p]
            add("money_trail", f"{t['source']} paid {usd(t['amount_usd'])} to {t['target']} on {when(t['time'])}.", [p])

    by_risk = sorted(case.flagged, key=lambda p: -(case.payments[p]["risk"] or 0))
    for p in by_risk[:3]:
        reasons = [r["text"] for r in case.payments[p]["reasons"][:3]]
        if reasons:
            add("why_flagged", f"{p} was flagged because: {'; '.join(reasons)}.", [p])
    if not any(c.section == "why_flagged" for c in out):
        add("why_flagged", "The model gave these payments a high risk, but no reason was saved.", case.flagged)
    rest = [p for p in case.flagged if not any(p in c.payments for c in out)]
    if rest:
        add("why_flagged", "These other payments were flagged too.", rest)

    documents = case.library.notes
    rule = case.search_documents(case.question, 1)[0]
    add("next_steps", f"Section that may be relevant: {first_sentence(documents[rule]['note'])}", documents=[rule])
    add(
        "next_steps",
        "Compare these transactions with what the bank knows about the customer and the source of the funds.",
        documents=["rbi-kyc:39"],
    )
    add("next_steps", "Keep this check confidential, so that the customer is not tipped off.", documents=["rbi-kyc:20"])

    if case.weak:
        add("limits", f"{WEAK}. It has {plural(f['flagged_payments'], 'flagged payment')} and shows no clear pattern.")
    add("limits", "The payments are synthetic. A high risk is a reason to look closer, not proof of a crime.")
    return out
