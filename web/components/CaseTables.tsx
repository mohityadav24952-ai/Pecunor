import { money, riskText, time } from "@/lib/format";
import type { AccountTotals } from "@/lib/trail";
import type { Transaction } from "@/lib/types";

export function PaymentTable({ items, selected, onSelect }: { items: Transaction[]; selected?: string; onSelect: (id: string) => void }) {
  return (
    <div className="scroll" tabIndex={0} role="group" aria-label="Payments table, scrollable">
      <table>
        <thead>
          <tr>
            <th scope="col">No.</th>
            <th scope="col">Time (UTC)</th>
            <th scope="col">From</th>
            <th scope="col">To</th>
            <th scope="col" className="number">Amount</th>
            <th scope="col">Type</th>
            <th scope="col">Reference</th>
            <th scope="col">Risk</th>
          </tr>
        </thead>
        <tbody>
          {items.map((t, i) => (
            <tr key={t.tx_id} className={t.tx_id === selected ? "selected" : undefined}>
              <td><button className="link" aria-pressed={t.tx_id === selected} onClick={() => onSelect(t.tx_id)}>P{i + 1}</button></td>
              <td>{time(t.time)}</td>
              <td className="mono">{t.source}</td>
              <td className="mono">{t.target}</td>
              <td className="number">{money(t.amount_usd)}</td>
              <td>{t.payment_format}</td>
              <td className="mono quiet">{t.tx_id}</td>
              <td className={t.flagged ? "flag-text" : "quiet"}>{t.risk === null ? "Context" : riskText(t.risk)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AccountTable({ items, selected, onSelect }: { items: AccountTotals[]; selected?: string; onSelect: (id: string) => void }) {
  return (
    <div className="scroll" tabIndex={0} role="group" aria-label="Accounts table, scrollable">
      <table>
        <thead>
          <tr>
            <th scope="col">Account</th>
            <th scope="col" className="number">Received</th>
            <th scope="col" className="number">Payments in</th>
            <th scope="col" className="number">Sent</th>
            <th scope="col" className="number">Payments out</th>
            <th scope="col" className="number">Flagged</th>
          </tr>
        </thead>
        <tbody>
          {items.map((a) => (
            <tr key={a.id} className={a.id === selected ? "selected" : undefined}>
              <td><button className="link mono" aria-pressed={a.id === selected} onClick={() => onSelect(a.id)}>{a.id}</button></td>
              <td className="number">{a.in ? money(a.received) : <span className="quiet">None</span>}</td>
              <td className="number">{a.in}</td>
              <td className="number">{a.out ? money(a.sent) : <span className="quiet">None</span>}</td>
              <td className="number">{a.out}</td>
              <td className={a.flagged ? "number flag-text" : "number"}>{a.flagged}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
