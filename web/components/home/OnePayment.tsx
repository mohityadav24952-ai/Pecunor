import { Weight } from "@/components/Weight";
import { money, riskText, time } from "@/lib/format";
import type { CaseDetails } from "@/lib/types";
import { meaning } from "@/lib/words";

/** The riskiest payment of the example case, with the reasons that the model gave. */
export function OnePayment({ example }: { example: CaseDetails }) {
  const payment = example.transactions.reduce((a, b) => ((b.risk ?? 0) > (a.risk ?? 0) ? b : a));
  const most = Math.max(...payment.reasons.map((r) => r.impact));
  return (
    <section aria-labelledby="payment-title">
      <h2 id="payment-title">Every flagged payment comes with its reasons</h2>
      <p className="quiet">
        This is payment P{example.transactions.indexOf(payment) + 1} of case {example.id}. The model gave it a risk of {riskText(payment.risk ?? 0)}.
      </p>
      <div className="slip">
        <div className="slip-end"><span className="quiet small">Sender</span><span className="mono">{payment.source}</span></div>
        <div className="slip-way">
          <strong>{money(payment.amount_usd)}</strong>
          <span className="quiet small">{payment.payment_format}, {time(payment.time)} UTC</span>
        </div>
        <div className="slip-end"><span className="quiet small">Receiver</span><span className="mono">{payment.target}</span></div>
      </div>
      <ol className="why">
        {payment.reasons.map((r) => (
          <li key={r.feature}><Weight value={r.impact} most={most} />{r.text}<span className="meaning">{meaning(r)}</span></li>
        ))}
      </ol>
    </section>
  );
}
