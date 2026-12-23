"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { CaseWork } from "@/components/CaseWork";
import { MoneyTrail } from "@/components/MoneyTrail";
import { DemoMessage, Risk, Status } from "@/components/Risk";
import { useLoad } from "@/components/useLoad";
import { getCase, type Loaded } from "@/lib/api";
import { money, riskText, time } from "@/lib/format";
import type { CaseDetails } from "@/lib/types";

function CaseView({ loaded, onChange }: { loaded: Loaded<CaseDetails>; onChange: (c: CaseDetails) => void }) {
  const item = loaded.data;
  const riskiest = item.transactions.reduce((a, b) => ((b.risk ?? 0) > (a.risk ?? 0) ? b : a));
  const [selected, setSelected] = useState(riskiest.tx_id);
  const payment = item.transactions.find((t) => t.tx_id === selected) ?? riskiest;
  return (
    <>
      <h1>Case {item.id}</h1>
      <dl className="facts">
        <div><dt>Status</dt><dd><Status value={item.status} /></dd></div>
        <div><dt>Risk</dt><dd><Risk value={item.risk} /></dd></div>
        <div><dt>Flagged amount</dt><dd>{money(item.total_usd)}</dd></div>
        <div><dt>Accounts</dt><dd>{item.accounts.length}</dd></div>
        <div><dt>Period</dt><dd>{time(item.first_time)} to {time(item.last_time)} UTC</dd></div>
      </dl>
      {loaded.origin === "demo" && <DemoMessage />}
      <MoneyTrail accounts={item.accounts} transactions={item.transactions} selected={payment.tx_id} onSelect={setSelected} />
      <div className="columns">
        <div>
          <section aria-labelledby="payment-title" aria-live="polite">
            <h2 id="payment-title">Selected payment</h2>
            <p>
              {money(payment.amount_usd)} from {payment.source} to {payment.target} on {time(payment.time)} UTC
              {payment.risk === null ? ". Not flagged: shown for context." : `, risk ${riskText(payment.risk)}.`}
            </p>
            {payment.reasons.length > 0 && (
              <>
                <p className="quiet" style={{ marginBottom: "0.4rem" }}>What raised the score, strongest first:</p>
                <ol className="reasons">
                  {payment.reasons.map((r) => <li key={r.feature}>{r.text}</li>)}
                </ol>
              </>
            )}
          </section>
          <section aria-labelledby="payments-title">
            <h2 id="payments-title">All payments in this case</h2>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Time (UTC)</th>
                    <th scope="col">From</th>
                    <th scope="col">To</th>
                    <th scope="col" className="number">Amount</th>
                    <th scope="col">Type</th>
                    <th scope="col">Risk</th>
                  </tr>
                </thead>
                <tbody>
                  {item.transactions.map((t) => (
                    <tr key={t.tx_id} className={t.tx_id === payment.tx_id ? "selected" : undefined}>
                      <td>
                        <button aria-pressed={t.tx_id === payment.tx_id} onClick={() => setSelected(t.tx_id)}>
                          {time(t.time)}
                        </button>
                      </td>
                      <td>{t.source}</td>
                      <td>{t.target}</td>
                      <td className="number">{money(t.amount_usd)}</td>
                      <td>{t.payment_format}</td>
                      <td className="status-cell">{t.risk === null ? "Context" : riskText(t.risk)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
        <CaseWork item={item} live={loaded.origin === "live"} onChange={onChange} />
      </div>
    </>
  );
}

function CaseLoader() {
  const id = useSearchParams().get("id") ?? "";
  const { data, error, set } = useLoad(`case-${id}`, () => getCase(id));
  return (
    <>
      <p><Link href="/">Back to alerts</Link></p>
      {error && <p className="message error" role="alert">{error}</p>}
      {!data && !error && <p role="status">Loading case…</p>}
      {data && <CaseView key={id} loaded={data} onChange={(c) => set({ data: c, origin: "live" })} />}
    </>
  );
}

export default function CasePage() {
  return (
    <Suspense fallback={<p role="status">Loading case…</p>}>
      <CaseLoader />
    </Suspense>
  );
}
