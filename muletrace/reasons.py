"""Plain-English reasons for a score. Uses only the standard library, because the small server imports it."""

import math


def money(value: float) -> str:
    return f"{math.expm1(value):,.0f} USD"


def minutes(value: float) -> str:
    if value < 60:
        return f"{value:.0f} min"
    return f"{value / 60:.1f} h" if value < 2880 else f"{value / 1440:.1f} days"


def count(value: float) -> str:
    return f"{value:.0f}"


# Feature name: (text, how to print the value)
TEXT = {
    "log_amount": ("Payment amount is {}", money),
    "pay_currency": ("Currency paid", None),
    "recv_currency": ("Currency received", None),
    "payment_format": ("Payment type", None),
    "cross_currency": ("Currency exchange in this payment", None),
    "same_bank": ("Whether both accounts are at the same bank", None),
    "is_self": ("Transfer to the same account", None),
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
            text = text.split(" {}")[0].strip() + ": no earlier activity" if "{}" in text else text
        elif names[i] == "cycle_length" and value == 0:
            text = "No money loop found"
        elif show:
            text = text.format(show(value))
        reasons.append({"feature": names[i], "text": text, "impact": round(impact[i], 3)})
    return reasons
