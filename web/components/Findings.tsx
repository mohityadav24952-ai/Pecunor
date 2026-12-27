import { Weight } from "@/components/Weight";
import { money, plural, riskText } from "@/lib/format";
import { type AccountTotals, middleAccount } from "@/lib/trail";
import type { CaseDetails } from "@/lib/types";
import { shapeOf, SIGNALS } from "@/lib/words";

/** Facts come from the payments. Signals come from the model. They stand apart, because only the first can be checked by adding up. */
export function Findings({ item, totals }: { item: CaseDetails; totals: AccountTotals[] }) {
  const flagged = item.transactions.filter((t) => t.flagged);
  const largest = flagged.reduce<(typeof flagged)[number] | undefined>((a, b) => (a && a.amount_usd >= b.amount_usd ? a : b), undefined);
  const middle = totals.find((a) => a.id === middleAccount(item.transactions));
  const others = item.transactions.length - flagged.length;

  const signals = new Map<string, { text: string; impact: number; count: number }>();
  for (const r of flagged.flatMap((t) => t.reasons)) {
    const old = signals.get(r.feature) ?? { text: SIGNALS[r.feature] ?? r.text, impact: 0, count: 0 };
    signals.set(r.feature, { ...old, impact: old.impact + r.impact, count: old.count + 1 });
  }
  const strongest = [...signals].sort(([, a], [, b]) => b.impact - a.impact).slice(0, 6);
  const most = strongest[0]?.[1].impact ?? 1;
  return (
    <section className="findings">
      <div>
        <h2>What the payments show</h2>
        <p className="quiet">Facts from the data of this case.</p>
        <ul>
          <li>{shapeOf(item.transactions.map((t) => [t.source, t.target, t.flagged])).text}.</li>
          {middle && (
            <li>
              Account <span className="mono">{middle.id}</span> received {money(middle.received)} in {plural(middle.in, "payment")} and sent{" "}
              {money(middle.sent)} in {plural(middle.out, "payment")}.
            </li>
          )}
          {largest && <li>The largest flagged payment is P{item.transactions.indexOf(largest) + 1}, with {money(largest.amount_usd)}.</li>}
          <li>{others ? `${plural(others, "other payment")} of these accounts ${others === 1 ? "is" : "are"} shown for context.` : "Every payment in this case was flagged."}</li>
        </ul>
      </div>
      <div>
        <h2>What the model reacted to</h2>
        <p className="quiet">
          Its estimate, not proof. The highest risk in this case is {riskText(item.risk)}. The number shows in how many flagged payments it was a
          main reason.
        </p>
        <ul>
          {strongest.map(([feature, s]) => (
            <li key={feature} className="signal">
              <span>{s.text}</span><Weight value={s.impact} most={most} /><span className="number">{s.count} of {flagged.length}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
