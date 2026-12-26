import type { Reason, TrailLink } from "./types";

/** One plain line for each kind of reason, shown under it. */
const MEANING: Record<string, string> = {
  payment_format: "ACH is a common electronic bank transfer. This model leans on it strongly, so it is a weak reason on its own.",
  log_amount: "Payments of this size raised the risk in this model.",
  cycle_length: "A cycle is money that comes back to an account it left before.",
  pair_count_72h: "The model checks how often this sender paid this receiver before.",
  dst_fan_in_72h: "A fan-in is many accounts paying one.",
  dst_fan_in_24h: "A fan-in is many accounts paying one.",
  src_fan_in_72h: "A fan-in is many accounts paying one. Here the sender collected the money.",
  src_fan_out_72h: "A fan-out is one account paying many.",
  src_fan_out_24h: "A fan-out is one account paying many.",
  src_minutes_since_out: "The model checks how active the sender was before.",
  dst_minutes_since_in: "The model checks how active the receiver was before.",
  dst_minutes_since_out: "The model checks how active the receiver was before.",
  receivers_mean_in_count: "The model also looks at the next accounts in the chain.",
  src_matched_in: "Money that arrives and leaves in nearly the same amount may only be passing through.",
};
export const meaning = (reason: Reason): string | undefined => MEANING[reason.feature];

export const WORDS = {
  risk: "Risk is the model's estimate of how likely it is that a payment is laundering. It is a hint, not proof.",
  prAuc: "PR-AUC sums up in one number, from 0 to 1, how well a model finds rare cases without too many false alerts. Higher is better.",
  budget: "The budget is the number of alerts that a team can check in one day.",
};

/** The shape of a case in a few words, from its flagged payments only. */
export function shapeText(trail: TrailLink[]): string {
  const flagged = trail.filter(([from, to, flag]) => flag && from !== to);
  const most = (here: 0 | 1, there: 0 | 1) => {
    const others = new Map<string, Set<string>>();
    for (const link of flagged) others.set(link[here], (others.get(link[here]) ?? new Set()).add(link[there]));
    return Math.max(0, ...[...others.values()].map((s) => s.size));
  };
  const into = most(1, 0);
  const outOf = most(0, 1);
  if (into >= 3 && into >= outOf) return `${into} accounts pay into one`;
  if (outOf >= 3) return `One account pays ${outOf} others`;
  // Payments are in time order, so a later payment by the receiver passes the money on.
  const passed = flagged.some(([, to], i) => flagged.slice(i + 1).some(([from]) => from === to));
  if (passed) return "Money passes through an account";
  return flagged.length === 1 ? "One flagged payment" : flagged.length ? "Separate flagged payments" : "Transfer to the same account";
}
