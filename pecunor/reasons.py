"""Plain-English reasons for a score. Uses only the standard library, because the small server imports it."""

import math
import re
from collections.abc import Callable

# Fixed lists, so that a code means the same thing in every dataset. Codes start at 1. Code 0 means unknown.
CURRENCIES = [
    "Australian Dollar", "Bitcoin", "Brazil Real", "Canadian Dollar", "Euro", "Mexican Peso", "Ruble", "Rupee",
    "Saudi Riyal", "Shekel", "Swiss Franc", "UK Pound", "US Dollar", "Yen", "Yuan",
]  # fmt: skip
PAYMENT_FORMATS = ["ACH", "Bitcoin", "Cash", "Cheque", "Credit Card", "Reinvestment", "Wire"]


def money(value: float) -> str:
    return f"{math.expm1(value):,.0f} USD"


def minutes(value: float) -> str:
    if value < 60:
        return f"{value:.0f} min"
    return f"{value / 60:.1f} h" if value < 2880 else f"{value / 1440:.1f} days"


def count(value: float) -> str:
    return f"{value:.0f}"


def name_of(names: list[str]) -> Callable[[float], str]:
    return lambda code: names[int(code) - 1] if 1 <= code <= len(names) else "unknown"


def choose(yes: str, no: str) -> Callable[[float], str]:
    return lambda value: yes if value else no


# Feature name: (text, how to print the value)
TEXT = {
    "log_amount": ("Payment amount is {}", money),
    "pay_currency": ("Currency paid is {}", name_of(CURRENCIES)),
    "recv_currency": ("Currency received is {}", name_of(CURRENCIES)),
    "payment_format": ("Payment type is {}", name_of(PAYMENT_FORMATS)),
    "cross_currency": ("{}", choose("The payment changes currency", "The payment does not change currency")),
    "same_bank": ("{}", choose("Both accounts are at the same bank", "The accounts are at different banks")),
    "is_self": ("{}", choose("Transfer to the same account", "Transfer to a different account")),
    "hour": ("Time of day is {}:00", count),
    "src_out_count_24h": ("Sender made {} payments in the last 24 h", count),
    "src_out_count_72h": ("Sender made {} payments in the last 72 h", count),
    "src_out_sum_24h": ("Sender paid out {} in the last 24 h", money),
    "dst_in_count_24h": ("Receiver got {} payments in the last 24 h", count),
    "dst_in_count_72h": ("Receiver got {} payments in the last 72 h", count),
    "dst_in_sum_24h": ("Receiver got {} in the last 24 h", money),
    "src_amount_ratio": ("Amount is {} times the sender's recent average", lambda v: f"{v:.1f}"),
    "src_minutes_since_out": ("Sender's previous payment was {} earlier", minutes),
    "dst_minutes_since_in": ("Receiver was last paid {} earlier", minutes),
    "src_fan_out_24h": ("Sender paid {} different accounts in 24 h", count),
    "src_fan_out_72h": ("Sender paid {} different accounts in 72 h", count),
    "src_fan_in_72h": ("Sender was paid by {} different accounts in 72 h", count),
    "dst_fan_in_24h": ("Receiver was paid by {} different accounts in 24 h", count),
    "dst_fan_in_72h": ("Receiver was paid by {} different accounts in 72 h", count),
    "dst_fan_out_72h": ("Receiver paid {} different accounts in 72 h", count),
    "pair_count_72h": ("These two accounts had {} payments in 72 h", count),
    "src_in_sum_24h": ("Sender received {} in the last 24 h", money),
    "src_pass_ratio": ("Payment is {} of what the sender received in 24 h", lambda v: f"{v:.0%}"),
    "src_minutes_since_in": ("Sender received money {} before this payment", minutes),
    "src_matched_in": ("Sender received {} payments of nearly the same amount in 24 h", count),
    "src_out_count_6h": ("Sender made {} payments in 6 h", count),
    "dst_in_count_6h": ("Receiver got {} payments in 6 h", count),
    "dst_minutes_since_out": ("Receiver last paid someone {} earlier", minutes),
    "cycle_length": ("Money returns to an earlier account after {} steps", count),
    "senders_mean_out_count": ("Accounts that paid the sender made {} payments each on average", count),
    "receivers_mean_in_count": ("Accounts paid by the receiver got {} payments each on average", count),
    "common_sources": ("{} accounts funded both this sender and other senders to this receiver", count),
}


# Used when a feature has no value, because the account has no earlier payment of that kind.
MISSING = {
    "src_amount_ratio": "Sender has no earlier payment to compare the amount with",
    "src_pass_ratio": "Sender received no money in the last 24 h",
    "src_minutes_since_out": "Sender has no earlier outgoing payment",
    "src_minutes_since_in": "Sender has no earlier incoming payment",
    "dst_minutes_since_in": "Receiver has no earlier incoming payment",
    "dst_minutes_since_out": "Receiver has no earlier outgoing payment",
}


# Wording that visitors found hard to read. The saved cases still contain the old sentences.
CLEARER: list[tuple[str, str | Callable[[re.Match[str]], str]]] = [
    # The feature counts payments from this sender to this receiver, not the other way.
    (
        r"^These two accounts had (\d+) payments in 72 h$",
        lambda m: {
            "0": "The sender had not paid this receiver in the previous 72 hours",
            "1": "The sender had already paid this receiver once in the previous 72 hours",
        }.get(m[1], f"The sender had already paid this receiver {m[1]} times in the previous 72 hours"),
    ),
    (r"^Payment is (.+) of what the sender received in 24 h$",
     r"This payment equals \1 of the money the sender received in the previous 24 hours"),
    (r" in (?:the last )?(\d+) h$", r" in the previous \1 hours"),
    (r"(\d) h (earlier|before)", r"\1 hours \2"),
    (r"(\d) min (earlier|before)", r"\1 minutes \2"),
    (r"\b1 different accounts\b", "1 account"),
    (r"\b1 payments\b", "1 payment"),
]  # fmt: skip


def clearer(text: str) -> str:
    """The same fact in easier words. Safe to use twice."""
    for old, new in CLEARER:
        text = re.sub(old, new, text)
    return text


def explain(names: list[str], values: list[float], impact: list[float], limit: int = 4) -> list[dict[str, object]]:
    """The features that raised the score most. `impact` is the SHAP value from LightGBM, in log-odds."""
    order = sorted(range(len(names)), key=lambda i: -impact[i])
    reasons: list[dict[str, object]] = []
    for i in order[:limit]:
        if impact[i] <= 0:
            break
        text, show = TEXT[names[i]]
        value = values[i]
        if math.isnan(value):
            text = MISSING.get(names[i], "No earlier activity")
        elif names[i] == "cycle_length" and value == 0:
            text = "No money loop found"
        else:
            text = text.format(show(value))
        reasons.append({"feature": names[i], "text": clearer(text), "impact": round(impact[i], 3)})
    return reasons
