import { money, plural, span } from "./format";
import { middleAccount } from "./trail";
import type { CaseDetails, Transaction } from "./types";

export type Chapter = { title: string; text: string; show: Set<string> };
export type Story = { payments: Transaction[]; middle: string; received: number; sent: number; into: number; onward: number; chapters: Chapter[] };

const sum = (list: Transaction[]) => list.reduce((s, t) => s + t.amount_usd, 0);
const ids = (list: Transaction[]) => new Set(list.map((t) => t.tx_id));

/**
 * A case in four short steps, for a visitor who sees the site for the first time.
 * It needs a case where flagged money enters and leaves one account. Every number comes from the payments.
 */
export function tellStory(item: CaseDetails): Story | null {
  const middle = middleAccount(item.transactions);
  if (!middle) return null;
  const into = item.transactions.filter((t) => t.flagged && t.target === middle && t.source !== middle);
  const out = item.transactions.filter((t) => t.flagged && t.source === middle && t.target !== middle);
  const first = into.reduce((a, b) => (b.amount_usd > a.amount_usd ? b : a));
  const senders = new Set(into.map((t) => t.source)).size;
  const receivers = new Set(out.map((t) => t.target)).size;
  const payments = [...into, ...out];
  return {
    payments, middle, received: sum(into), sent: sum(out), into: senders, onward: receivers,
    chapters: [
      { title: "One payment", text: `${money(first.amount_usd)} goes from one account to another. On its own, it says very little.`, show: ids([first]) },
      {
        title: "A pattern emerges",
        text: `${plural(senders, "account")} pay the same account within ${span(into[0]!.time, into.at(-1)!.time)}. Together they send ${money(sum(into))}.`,
        show: ids(into),
      },
      { title: "The money moves on", text: `That account sends ${money(sum(out))} to ${plural(receivers, "other account")}.`, show: ids(payments) },
      { title: "A human investigates", text: `The model flags these ${payments.length} payments as one case. An investigator checks the evidence and decides.`, show: ids(payments) },
    ],
  };
}
