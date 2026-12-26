import { money } from "./format";
import type { Transaction } from "./types";

export const TOUR_CASE = "PC-0001";
export type Step = { title: string; text: string; show: number[] };

/** The steps follow real payments of the case. Amounts are added up from the data, never typed in. */
export function tourSteps(payments: Transaction[]): Step[] {
  const sum = (...numbers: number[]) => money(numbers.reduce((s, n) => s + (payments[n - 1]?.amount_usd ?? 0), 0));
  const end = (id = "") => `…${id.slice(-6)}`;
  const splitter = end(payments[6]?.source);
  const middle = end(payments[8]?.target);
  const last = end(payments[6]?.target);
  return [
    {
      title: "Each line is a payment",
      text: `This case has ${payments.length} payments. Solid red lines are the ones the model flagged. Dashed grey lines are other payments of the same accounts. A thicker red line is a larger amount.`,
      show: payments.map((_, i) => i + 1),
    },
    {
      title: "Where did the money come from?",
      text: `Look at account ${splitter}. In this case it receives only ${sum(5, 8)}. Soon after, it sends out ${sum(7, 9, 10)}. The case does not show where the rest came from, and that is a good question to ask.`,
      show: [5, 8],
    },
    {
      title: "Here the money splits",
      text: `The same account sends ${sum(7)} straight to account ${last}. It also sends ${sum(9, 10)} to account ${middle}, in two smaller payments.`,
      show: [7, 9, 10],
    },
    {
      title: "Here it meets again",
      text: `Account ${middle} then sends ${sum(11, 12)} to account ${last}. So both ways end in the same place. One payment alone looks normal. The path does not.`,
      show: [7, 9, 10, 11, 12],
    },
    {
      title: "Why it was flagged",
      text: "The model saw money that returns to accounts it had left before, large amounts, and the payment type. It only suggests where to look. Now a person reads the case and decides.",
      show: payments.flatMap((t, i) => (t.flagged ? [i + 1] : [])),
    },
  ];
}
