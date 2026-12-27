import type { CaseSummary } from "./types";

export const ORDERS = {
  risk: { name: "Highest risk", by: (c: CaseSummary) => c.risk },
  amount: { name: "Largest flagged amount", by: (c: CaseSummary) => c.total_usd },
  accounts: { name: "Most accounts", by: (c: CaseSummary) => c.account_count },
  last: { name: "Latest payment", by: (c: CaseSummary) => Date.parse(c.last_time) },
  count: { name: "Most flagged payments", by: (c: CaseSummary) => c.flagged_count },
};
export type Order = keyof typeof ORDERS;

/** Cases whose number or accounts contain the text, in the chosen order. */
export function findCases(cases: CaseSummary[], text: string, order: Order, upwards = false): CaseSummary[] {
  const wanted = text.trim().toLowerCase();
  const { by } = ORDERS[order];
  return cases
    .filter((c) => [c.id, ...(c.trail ?? []).flatMap(([from, to]) => [from, to])].some((id) => id.toLowerCase().includes(wanted)))
    .sort((a, b) => (upwards ? by(a) - by(b) : by(b) - by(a)));
}
