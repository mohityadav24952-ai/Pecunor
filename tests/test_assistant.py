"""Release 2: facts, template report and fact checker."""

import json
from pathlib import Path

import pytest

from server.assistant.checker import check, check_claim, says_the_same, without_repeats
from server.assistant.facts import CaseFile
from server.assistant.report import WEAK, Claim, template
from server.assistant.search import Library

LIBRARY = Library()
CASES = json.loads((Path(__file__).parents[1] / "server/data/cases.json").read_text(encoding="utf-8"))["cases"]


def payment(source: str, target: str, usd: float, hour: int, flagged: bool = True) -> dict:
    reasons = [{"feature": "payment_format", "text": "Payment type is ACH", "impact": 2.0}] if flagged else []
    return {
        "tx_id": f"t{hour}", "time": f"2022-09-09T{hour:02d}:30:00Z", "source": source, "target": target,
        "amount_usd": usd, "currency": "Euro", "payment_format": "ACH", "flagged": flagged,
        "risk": 0.8 if flagged else None, "reasons": reasons,
    }  # fmt: skip


def small_case(**extra) -> CaseFile:
    """1_A and 2_B pay 3_C. 3_C pays 4_D."""
    rows = [payment("1_A", "3_C", 100.4, 1), payment("2_B", "3_C", 200, 2), payment("3_C", "4_D", 290, 5)]
    accounts = [{"id": i, "role": "source"} for i in ("1_A", "2_B", "3_C", "4_D")]
    return CaseFile({"id": "PC-0001", "accounts": accounts, "transactions": rows, **extra}, LIBRARY)


def errors(text: str, payments: str = "", documents: str = "", totals: bool = False) -> list[str]:
    claim = Claim(
        section="money_trail", text=text, payments=payments.split(), documents=documents.split(), case_totals=totals
    )
    return check_claim(claim, small_case())


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["id"])
def test_template_works_for_every_case_and_passes_the_checker(case: dict) -> None:
    file = CaseFile(case, LIBRARY)
    claims = template(file)
    result = check(claims, file)
    assert result["passed"], result
    cited = {p for c in claims for p in c.payments}
    assert set(file.flagged) <= cited
    assert file.weak == any(WEAK in c.text for c in claims)


def test_correct_sentences_pass() -> None:
    assert errors("1_A paid 100.40 USD to 3_C on 9 September 2022 at 01:30.", "P1") == []
    assert errors("3_C received two payments worth 300.40 USD and sent 1 payment worth 290 USD.", "P1 P2 P3") == []
    assert errors("P1 has a risk of 80%. Payment type is ACH.", "P1") == []
    assert errors("The case has 3 payments between 4 accounts within 4 hours, worth 590.40 USD.", totals=True) == []
    assert (
        errors("Under paragraph 41 the risk category is reviewed at least every six months.", documents="rbi-kyc:41")
        == []
    )


@pytest.mark.parametrize(
    ("text", "payments", "documents", "expected"),
    [
        ("1_A paid 100.50 USD to 3_C.", "P1", "", "Amount"),
        ("1_A paid 200 USD to 3_C.", "P1", "", "Amount"),  # a true amount, but of another payment
        ("1_A paid 3_C on 2022-09-10.", "P1", "", "Date"),
        ("1_A paid 3_C on 10 September 2022.", "P1", "", "Date"),
        ("1_A paid 3_C at 02:30.", "P1", "", "Time"),
        ("There are 5 payments to one account.", "P1 P2", "", "Count"),
        ("Money came from seven accounts.", "P1 P2", "", "Count"),
        ("P3 is the last payment.", "P1", "", "not cited"),
        ("P9 is large.", "P9", "", "not in this case"),
        ("9_Z received the money.", "P1", "", "Account"),
        ("3_C paid 100.40 USD to 1_A.", "P1", "", "No cited payment goes from"),
        ("3_C received money from 4_D.", "P1 P3", "", "No cited payment goes from"),
        ("3_C sent 2 payments and received 1 payment.", "P1 P2 P3", "", "3_C sent 1"),
        ("The risk is 95%.", "P1", "", "Percentage"),
        ("All of this took 9 hours.", "P1 P3", "", "Duration"),
        ("The money moved through 17 countries.", "P1", "", "Number 17"),
        ("The payments look unusual.", "", "", "no citation"),
        ("Paragraph 99 says that alerts are needed.", "", "rbi-kyc:55", "not the cited document section"),
        ("The bank must monitor unusual transactions.", "", "rbi-kyc:999", "does not exist"),
        ("The risk category is reviewed every nine months.", "", "rbi-kyc:41", "Number 9"),
        ("Pineapple pizza tastes great tonight.", "", "rbi-kyc:41", "almost no words"),
        ("The owner of 1_A is guilty.", "P1", "", "verdict"),
        ("This is money laundering.", "P1", "", "verdict"),
        ("The account is safe.", "P1", "", "verdict"),
        ("The STR was filed.", "P1", "", "verdict"),
        ("See https://example.com for P1.", "P1", "", "link"),
    ],
)  # fmt: skip
def test_planted_errors_are_found(text: str, payments: str, documents: str, expected: str) -> None:
    found = errors(text, payments, documents)
    assert any(expected in e for e in found), found


def test_missing_facts_are_found() -> None:
    case = small_case()
    claims = template(case)
    assert any(
        "no part 'money_trail'" in m for m in check([c for c in claims if c.section != "money_trail"], case)["missing"]
    )
    without = [c.model_copy(update={"payments": [p for p in c.payments if p != "P2"]}) for c in claims]
    assert any("P2" in m for m in check(without, case)["missing"])
    assert any("flagged total" in m for m in check([c for c in claims if "adds up" not in c.text], case)["missing"])


def test_strong_evidence_must_not_be_called_weak() -> None:
    claim = Claim(section="limits", text=f"{WEAK}.", payments=[], documents=[], case_totals=True)
    assert "not weak" in check_claim(claim, small_case())[0]
    weak = CaseFile(next(c for c in CASES if c["flagged_count"] == 1), LIBRARY)
    assert check_claim(claim, weak) == []


def test_flagged_part_of_all_payments() -> None:
    """A sentence form that the real model likes. The number must be the flagged count, not another count."""
    case = CaseFile(next(c for c in CASES if c["id"] == "PC-0060"), LIBRARY)

    def errors(n: int) -> list[str]:
        text = f"The case has 10 payments in total, of which {n} are flagged."
        return check_claim(Claim(section="what_happened", text=text, payments=[], documents=[], case_totals=True), case)

    assert errors(6) == []
    assert errors(5) and errors(10)


def test_weak_evidence_must_be_said() -> None:
    weak = CaseFile(next(c for c in CASES if c["flagged_count"] == 1), LIBRARY)
    assert weak.weak and not small_case().weak
    claims = [c for c in template(weak) if WEAK not in c.text]
    assert any(WEAK in m for m in check(claims, weak)["missing"])


def test_tools_only_read() -> None:
    case = small_case(notes=[{"text": "x" * 1000}] * 9)
    assert case.payment("P1")["amount_usd"] == 100.4 and case.payment("P9") is None
    assert case.activity("3_C") == {
        "received": 2, "received_usd": 300.4, "sent": 1, "sent_usd": 290, "payments": ["P1", "P2", "P3"],
    }  # fmt: skip
    assert len(case.notes) == 5 and all(len(n) == 400 for n in case.notes)
    assert case.search_documents("money mule", 1) == ["rbi-kyc:5(2)(ixa)"]


def test_repeated_sentences_are_left_out() -> None:
    """Seen in the first live draft: after a repair, the count and the total stood there twice."""
    case = CaseFile(next(c for c in CASES if c["id"] == "PC-0060"), LIBRARY)
    base = template(case)

    def claim(text: str, payments: list[str], totals: bool = False) -> Claim:
        return Claim(section="what_happened", text=text, payments=payments, documents=[], case_totals=totals)

    count = claim("There are 6 flagged payments in this case.", [], True)
    again = claim("Six payments were flagged in this case.", case.flagged)
    assert check([count, again, *base], case)["passed"]
    kept = without_repeats([count, again, *base], case)
    assert again not in kept and check(kept, case)["passed"]
    assert without_repeats(base, case) == base


def test_similar_sentences_with_different_facts_stay() -> None:
    def claim(text: str, payment: str = "P1") -> Claim:
        return Claim(section="why_flagged", text=text, payments=[payment], documents=[], case_totals=False)

    assert says_the_same(claim("Payment type is ACH."), claim("The payment type is ACH and the amount is 5 USD."))
    for one, other in (
        (claim("Payment type is ACH.", "P1"), claim("Payment type is ACH.", "P2")),  # another payment
        (claim("1_A paid 3_C."), claim("3_C paid 1_A.")),  # another direction
        (claim("The data does not show it."), claim("The data does show it.")),  # the opposite
        (claim("The amount is 5 USD."), claim("The amount is 6 USD.")),
    ):
        assert not says_the_same(one, other)
