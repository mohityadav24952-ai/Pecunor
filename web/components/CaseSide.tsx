import { Weight } from "@/components/Weight";
import { money, plural, riskText, time } from "@/lib/format";
import type { AccountTotals } from "@/lib/trail";
import type { Transaction } from "@/lib/types";
import { meaning, WORDS } from "@/lib/words";

const ROLES = { source: "Only sends in this case", "pass-through": "Receives and sends", destination: "Only receives in this case" };

/** The selected payment and why the model flagged it. */
export function PaymentPanel({ payment, number, count, fromReport, onAccount, onStep }: {
  payment: Transaction; number: number; count: number; fromReport: boolean; onAccount: (id: string) => void;
  /** Go to another payment by its number. */
  onStep: (number: number) => void;
}) {
  const most = Math.max(...payment.reasons.map((r) => r.impact));
  return (
    <section className="board-side" aria-labelledby="payment-title" aria-live="polite">
      <div className="stepper">
        <span className="quiet small">Payment {number} of {count}</span>
        <button aria-label="Previous payment" disabled={number === 1} onClick={() => onStep(number - 1)}>‹</button>
        <button aria-label="Next payment" disabled={number === count} onClick={() => onStep(number + 1)}>›</button>
      </div>
      <h2 id="payment-title">{payment.flagged ? `Why payment P${number} was flagged` : `Payment P${number} was not flagged`}</h2>
      <p className="amount">{money(payment.amount_usd)}</p>
      {fromReport && <p><a href="#report">Back to the report</a></p>}
      {payment.reasons.length > 0 && (
        <>
          <p className="quiet small">What raised the risk, strongest first</p>
          <ol className="reasons">
            {payment.reasons.map((r) => (
              <li key={r.feature}>{r.text}<span className="meaning">{meaning(r)}</span><Weight value={r.impact} most={most} /></li>
            ))}
          </ol>
          <p className="quiet small side-note">{WORDS.risk} Counts can include payments outside this case.</p>
        </>
      )}
      <dl className="pairs">
        <div><dt>From</dt><dd><button className="link mono" onClick={() => onAccount(payment.source)}>{payment.source}</button></dd></div>
        <div><dt>To</dt><dd><button className="link mono" onClick={() => onAccount(payment.target)}>{payment.target}</button></dd></div>
        <div><dt>Time</dt><dd>{time(payment.time)} UTC</dd></div>
        <div><dt>Type</dt><dd>{payment.payment_format}, {payment.currency}</dd></div>
        <div><dt>Risk</dt><dd>{payment.risk === null ? "Not flagged, shown for context" : riskText(payment.risk)}</dd></div>
        <div><dt>Reference</dt><dd className="mono">{payment.tx_id}</dd></div>
      </dl>
    </section>
  );
}

/** The selected account: what came in, what went out, and each of its payments. */
export function AccountPanel({ account, payments, onPayment }: {
  account: AccountTotals; payments: Transaction[]; onPayment: (id: string) => void;
}) {
  return (
    <section className="board-side" aria-labelledby="account-title" aria-live="polite">
      <h2 id="account-title" className="mono">{account.id}</h2>
      <p className="quiet">{ROLES[account.role]}</p>
      <dl className="pairs">
        <div><dt>Received</dt><dd>{money(account.received)} in {plural(account.in, "payment")}</dd></div>
        <div><dt>Sent</dt><dd>{money(account.sent)} in {plural(account.out, "payment")}</dd></div>
        <div><dt>Flagged</dt><dd>{plural(account.flagged, "payment")}</dd></div>
      </dl>
      <div className="balance" aria-hidden="true">
        <span>In</span><Weight value={account.received} most={Math.max(account.received, account.sent, 1)} />
        <span>Out</span><Weight value={account.sent} most={Math.max(account.received, account.sent, 1)} />
      </div>
      <p className="quiet small">Totals of this case only. The account can have other payments.</p>
      <ul className="touching">
        {payments.map((t, i) => (t.source === account.id || t.target === account.id) && (
          <li key={t.tx_id}>
            <span>
              <button className="link" onClick={() => onPayment(t.tx_id)}>P{i + 1}</button>{" "}
              {t.source === t.target ? "to itself" : t.source === account.id ? "sent" : "received"}, {time(t.time)}
            </span>
            <span className={t.flagged ? "flag-text" : undefined}>{money(t.amount_usd)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
