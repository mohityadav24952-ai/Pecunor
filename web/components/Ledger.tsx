import { money, time } from "@/lib/format";
import { shortId } from "@/lib/trail";
import type { Transaction } from "@/lib/types";

/** All payments of a case in time order. A click shows the way of that money on the map. */
export function Ledger({ payments, shown, selected, onSelect }: {
  payments: Transaction[]; shown: number; selected?: string; onSelect: (id: string) => void;
}) {
  return (
    <div className="board-side ledger">
      <h3><span>Payments, in time order</span><span>Amount</span></h3>
      <ol>
        {payments.map((t, i) => (
          <li key={t.tx_id} className={`${t.flagged ? "flagged" : ""}${i >= shown ? " later" : ""}`}>
            <button aria-pressed={t.tx_id === selected} onClick={() => onSelect(t.tx_id)}>
              <span>{time(t.time)}</span>
              <span>{shortId(t.source)} to {shortId(t.target)}</span>
              <span className="number">{money(t.amount_usd)}{t.flagged && <span className="sr-only">, flagged</span>}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
