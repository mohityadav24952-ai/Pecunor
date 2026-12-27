"""Plain-code fact checker. It compares every number, date and id in a claim with the evidence that the claim cites.

It can prove that a number is wrong. It cannot prove that a sentence has the right meaning, so a person must read it.
"""

import re
from datetime import datetime
from typing import Any

from server.assistant.facts import CaseFile, when
from server.assistant.report import WEAK, Claim
from server.assistant.search import stem, words

ACCOUNT = r"\b\d{1,7}_[0-9A-Za-z]{1,12}\b"
AMOUNT = r"(?:USD|\$)\s?(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s?(?:USD|US dollars|dollars)\b"
NUMBER_WORDS = {
    w: str(i)
    for i, w in enumerate("two three four five six seven eight nine ten eleven twelve".split(), 2)  # noqa: SIM905
}
MONTHS = "January February March April May June July August September October November December".split()  # noqa: SIM905
VERDICT = re.compile(
    r"\b(guilt\w*|innocen\w*|criminals?|launderers?|culprits?|fraudsters?|convict\w*|legitimate|harmless|safe"
    r"|(?:is|are|was|were|committed|proves?|proven|confirms?|confirmed) (?:clearly |definitely )?(?:money )?laundering"
    r"|no (?:risk|suspicion|need to (?:check|review|investigate))|false (?:alarm|positive)"
    r"|(?:must|should|can) be (?:closed|dismissed|escalated|frozen|blocked|arrested|reported)"
    r"|(?:close|dismiss|escalate|approve) (?:the|this) case"
    r"|(?:report|str) (?:was|has been|is) (?:filed|sent|submitted))\b",
    re.IGNORECASE,
)
LINK = re.compile(r"https?:|www\.|[<>`{}]|\bignore (?:all|the|any|previous)\b", re.IGNORECASE)


def number(text: str) -> float:
    return float(text.replace(",", ""))


def same_amount(text: str, allowed: set[float]) -> bool:
    """1,234 matches 1,234.40, but 1,234.50 does not match 1,234.40: compare at the precision that was written."""
    digits = len(text.split(".")[1]) if "." in text else 0
    return any(abs(number(text) - a) <= 0.5 * 10**-digits + 1e-6 for a in allowed)


def plain_dates(text: str) -> str:
    """'9 September 2022' and 'September 9, 2022' become '2022-09-09'."""

    def swap(m: re.Match[str]) -> str:
        month = next(i for i, name in enumerate(MONTHS, 1) if name[:3].lower() == m["m"][:3].lower())
        return f"{m['y']}-{month:02d}-{int(m['d']):02d}"

    names = "|".join(f"{m}|{m[:3]}" for m in MONTHS)
    text = re.sub(rf"\b(?P<d>\d{{1,2}}) (?P<m>{names})\.?,? (?P<y>\d{{4}})\b", swap, text, flags=re.IGNORECASE)
    return re.sub(rf"\b(?P<m>{names})\.? (?P<d>\d{{1,2}}),? (?P<y>\d{{4}})\b", swap, text, flags=re.IGNORECASE)


class Evidence:
    """All values that a claim may use, taken only from what it cites."""

    def __init__(self, claim: Claim, case: CaseFile) -> None:
        cited = [p for p in dict.fromkeys(claim.payments) if p in case.payments]
        rows = [case.payments[p] for p in cited]
        self.cited, self.rows, self.case = cited, rows, case
        flagged = [t for t in rows if t["flagged"]]
        self.accounts = {t["source"] for t in rows} | {t["target"] for t in rows}
        self.times = {when(t["time"]) for t in rows}
        self.amounts = {t["amount_usd"] for t in rows}
        self.payment_counts, self.account_counts, self.hours = {len(rows), len(flagged)}, set[int](), set[float]()
        self.flagged_counts = {len(flagged)} if rows else set[int]()
        if rows:
            self.amounts |= {round(sum(t["amount_usd"] for t in group), 2) for group in (rows, flagged)}
            self.account_counts = {
                len(self.accounts),
                len({t["source"] for t in rows}),
                len({t["target"] for t in rows}),
            }
            moments = sorted(datetime.fromisoformat(t["time"]) for t in rows)
            self.hours.add((moments[-1] - moments[0]).total_seconds() / 3600)
        for account in self.accounts:
            a = case.activity(account, cited)
            self.amounts |= {a["received_usd"], a["sent_usd"]}
            self.payment_counts |= {a["received"], a["sent"]}
        if claim.case_totals:
            f = case.case_facts()
            self.accounts |= set(case.accounts)
            self.times |= {f["first_time"], f["last_time"]}
            self.amounts |= {f["flagged_total_usd"], f["all_total_usd"]}
            self.payment_counts |= {f["payments"], f["flagged_payments"], *f["flagged_types"].values()}
            self.flagged_counts.add(f["flagged_payments"])
            self.account_counts.add(f["accounts"])
            self.hours.add(f["hours"])
        self.percents = {100 * t["risk"] for t in rows if t["risk"] is not None}


def check_activity(text: str, evidence: Evidence) -> list[str]:
    """'A received 3 payments worth X and sent 2 payments worth Y' and 'A paid X to B' must fit the cited payments."""
    problems, subject = [], ""
    pattern = (
        rf"(?P<who>{ACCOUNT})|\b(?P<verb>received|got|sent|made|paid)\s+(?:only |just )?"
        r"(?P<n>\d+)\s+(?:\w+\s)?payments?"
        r"(?:\s+(?:worth|totalling|totaling|of)\s+(?P<usd>\d[\d,]*(?:\.\d+)?) USD)?"
    )
    for m in re.finditer(pattern, text):
        if m["who"]:
            subject = m["who"]
        elif subject:
            a = evidence.case.activity(subject, evidence.cited)
            way = "received" if m["verb"] in ("received", "got") else "sent"
            if int(m["n"]) != a[way]:
                problems.append(f"{subject} {way} {a[way]} of the cited payments, not {m['n']}.")
            elif m["usd"] and not same_amount(m["usd"], {a[f"{way}_usd"]}):
                problems.append(
                    f"{subject} {way} {a[f'{way}_usd']:,.2f} USD in the cited payments, not {m['usd']} USD."
                )

    pairs = {(t["source"], t["target"]) for t in evidence.rows}
    gap = r"(?:[^.;]|\.\d)*?"  # any words of the same sentence; a dot inside a number is fine
    forward = rf"({ACCOUNT})(?: (?:paid|sent|transferred|moved)\b{gap})? to ({ACCOUNT})"
    backward = rf"({ACCOUNT}) (?:received|got|was paid)\b{gap} (?:from|by) ({ACCOUNT})"
    found = [(m[1], m[2]) for m in re.finditer(forward, text)] + [(m[2], m[1]) for m in re.finditer(backward, text)]
    for source, target in found:
        if evidence.rows and (source, target) not in pairs:
            problems.append(f"No cited payment goes from {source} to {target}.")
    return problems


def check_claim(claim: Claim, case: CaseFile) -> list[str]:
    problems: list[str] = []
    if not (claim.payments or claim.documents or claim.case_totals):
        problems.append("It has no citation.")
    problems += [f"Payment {p} is not in this case." for p in claim.payments if p not in case.payments]
    problems += [f"Document section {d} does not exist." for d in claim.documents if d not in case.library.notes]
    if problems:
        return problems
    if m := VERDICT.search(claim.text):
        problems.append(f"'{m[0]}' is a verdict or a decision. Only a person may decide.")
    if LINK.search(claim.text):
        problems.append("It contains a link, code or an instruction.")
    if WEAK.lower() in claim.text.lower() and not case.weak:
        problems.append("The evidence in this case is not weak by the fixed rule. Leave this sentence out.")
    said = words(claim.text)
    for note in case.notes:
        typed = " ".join(words(note))
        if any(" ".join(said[i : i + 5]) in typed for i in range(len(said) - 4)):
            problems.append("It copies an investigator note. Notes are not evidence.")

    evidence = Evidence(claim, case)
    notes = [case.library.notes[d] for d in claim.documents]
    text = claim.text
    # A saved reason that is copied word for word is correct as a whole.
    for reason in sorted({r["text"] for t in evidence.rows for r in t["reasons"]}, key=len, reverse=True):
        text = re.sub(re.escape(reason), " ", text, flags=re.IGNORECASE)
    for m in list(
        re.finditer(r"\b(?:paragraph|para|rule|section|question)s? (\d+[A-Za-z]?(?:\(\w+\))*)", text, re.IGNORECASE)
    ):
        if not any(re.search(rf"\b{re.escape(m[1])}(?![\w(])", n["section"]) for n in notes):
            problems.append(f"'{m[0]}' is not the cited document section.")
        text = text.replace(m[0], " ", 1)
    text = re.sub(r"\b[Oo]ne (?=(?:\w+ )?(?:payment|account)\b)", "1 ", plain_dates(text))
    text = re.sub(rf"\b({'|'.join(NUMBER_WORDS)})\b", lambda m: NUMBER_WORDS[m[0].lower()], text, flags=re.IGNORECASE)
    problems += check_activity(text, evidence)

    def take(pattern: str, ok: Any, problem: str, flags: int = 0) -> None:
        """Check every match, then remove it, so that only unexplained numbers are left at the end."""
        nonlocal text
        for m in re.finditer(pattern, text, flags):
            if not ok(m):
                problems.append(problem.format(m[0].strip()))
        text = re.sub(pattern, " ", text, flags=flags)

    days = {t[:10] for t in evidence.times}
    take(r"\bPC-\d+\b", lambda m: m[0] == case.id, "Case {} is another case.")
    take(ACCOUNT, lambda m: m[0] in evidence.accounts, "Account {} is not in the cited evidence.")
    take(r"\bP\d+\b", lambda m: m[0] in evidence.cited, "Payment {} is named but not cited.")
    take(r"\b\d{4}-\d{2}-\d{2}(?:[ T]| at )\d{2}:\d{2}\b",
         lambda m: m[0][:10] + " " + m[0][-5:] in evidence.times, "Time {} is not in the cited evidence.")  # fmt: skip
    take(r"\b\d{4}-\d{2}-\d{2}\b", lambda m: m[0] in days, "Date {} is not in the cited evidence.")
    take(
        r"\b\d{1,2}:\d{2}\b",
        lambda m: any(t.endswith(m[0]) for t in evidence.times),
        "Time {} is not in the cited evidence.",
    )
    take(
        AMOUNT,
        lambda m: same_amount(m[1] or m[2], evidence.amounts),
        "Amount {} is not in the cited evidence.",
        re.IGNORECASE,
    )
    note_text = " ".join(n["note"] for n in notes).replace(",", "")
    if notes:
        # Limits such as 'seven days' must stand in the cited note, as a digit or as a word.
        for word, digit in NUMBER_WORDS.items():
            note_text = re.sub(rf"\b{word}\b", digit, note_text)
        take(r"\d[\d,]*", lambda m: re.search(rf"\b{m[0].replace(',', '')}\b", note_text),
             "Number {} is not in the cited document section.")  # fmt: skip
    take(r"\d+(?:\.\d+)?\s?(?:%|percent\b)", lambda m: same_amount(re.split(r"\s|%|p", m[0])[0], evidence.percents),
         "Percentage {} is not in the cited evidence.")  # fmt: skip
    take(r"\d+(?:\.\d+)?\s?(?:hours?|h)\b", lambda m: same_amount(re.split(r"\s|h", m[0])[0], evidence.hours),
         "Duration {} is not in the cited evidence.")  # fmt: skip
    wrong_count = "Count '{}' does not fit the cited evidence."
    take(r"\b\d+ of (?:the )?\d+(?=[\w\s]*payment)",
         lambda m: {int(n) for n in re.findall(r"\d+", m[0])} <= evidence.payment_counts, wrong_count)  # fmt: skip
    take(r"\b\d+ (?:is|are|was|were) flagged\b",
         lambda m: int(m[0].split()[0]) in evidence.flagged_counts, wrong_count)  # fmt: skip
    take(r"\b\d+ (?:[a-z]+ ){0,2}(?:payment|transaction|transfer)s?\b",
         lambda m: int(m[0].split()[0]) in evidence.payment_counts, wrong_count)  # fmt: skip
    take(r"\b\d+ (?:[a-z-]+ ){0,2}(?:account|sender|receiver)s?\b",
         lambda m: int(m[0].split()[0]) in evidence.account_counts, wrong_count)  # fmt: skip
    problems += [f"Number {n} is not in the cited evidence." for n in re.findall(r"\d[\d,.]*", text)]

    if notes and not claim.payments and not claim.case_totals:
        known = {stem(w) for n in notes for w in words(f"{n['title']} {n['note']}")}
        used = {stem(w) for w in said}
        if len(used & known) < min(3, len(used)):
            problems.append("The sentence shares almost no words with the cited document section.")
    return problems


FILLER = set(
    """a an the this that these those is are was were be been has have had there it its of in on at to for and with
    by""".split()  # noqa: SIM905
)


def contents(text: str) -> tuple[set[str], list[str]]:
    """The words and numbers of a sentence without its form, and its accounts in order (who paid whom)."""
    text = re.sub(
        rf"\b({'|'.join(NUMBER_WORDS)}|one)\b", lambda m: NUMBER_WORDS.get(m[0].lower(), "1"), text, flags=re.I
    )
    accounts = re.findall(ACCOUNT, text)
    numbers = {n.replace(",", "") for n in re.findall(r"\d[\d,]*(?:\.\d+)?", re.sub(ACCOUNT, " ", text))}
    plain = {stem(w) for w in re.findall(r"[a-z]+", re.sub(ACCOUNT, " ", text).lower()) if w not in FILLER}
    return numbers | plain | set(accounts), accounts


def says_the_same(claim: Claim, other: Claim) -> bool:
    """`other` has every word, number, account and citation of `claim`. Case totals stand for all payments."""
    (what, order), (all_of_it, other_order) = contents(claim.text), contents(other.text)
    return (
        claim.section == other.section
        and what <= all_of_it
        and order == other_order
        and set(claim.documents) <= set(other.documents)
        and (other.case_totals or set(claim.payments) <= set(other.payments))
    )


def without_repeats(claims: list[Claim], case: CaseFile) -> list[Claim]:
    """Leave out a sentence when another one in the same section already says all of it.

    It is a careful rule: a sentence with one new word stays, and the shorter report must still pass every check.
    """
    kept = list(claims)
    # The sentence with fewer citations goes first, so that the better proof stays.
    for claim in sorted(claims, key=lambda c: len(c.payments) + len(c.documents) + c.case_totals):
        rest = [c for c in kept if c is not claim]
        if any(says_the_same(claim, c) for c in rest) and check(rest, case)["passed"]:
            kept = rest
    return kept


def missing(claims: list[Claim], case: CaseFile) -> list[str]:
    """Facts that every report must contain."""
    problems = [
        f"The report has no part '{part}'."
        for part in ("what_happened", "money_trail", "why_flagged", "next_steps")
        if not any(c.section == part for c in claims)
    ]
    totals = [c.text for c in claims if c.case_totals]
    f = case.case_facts()
    if not any(re.search(rf"\b{f['flagged_payments']}\b", t) for t in totals):
        problems.append(f"The number of flagged payments ({f['flagged_payments']}) is missing.")
    if not any(same_amount(m[1] or m[2], {f["flagged_total_usd"]}) for t in totals for m in re.finditer(AMOUNT, t)):
        problems.append(f"The flagged total ({f['flagged_total_usd']:,.2f} USD) is missing.")
    if left := [p for p in case.flagged if not any(p in c.payments for c in claims)]:
        problems.append(f"No claim cites the flagged payments {', '.join(left)}.")
    if case.weak and not any(WEAK.lower() in c.text.lower() for c in claims):
        problems.append(f"The report must say: '{WEAK}'.")
    return problems


def check(claims: list[Claim], case: CaseFile) -> dict[str, Any]:
    """`errors` has one list per claim. The report passes only if every list is empty and nothing is missing."""
    errors = [check_claim(c, case) for c in claims]
    lost = missing(claims, case)
    return {"passed": not lost and not any(errors), "errors": errors, "missing": lost}
