"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { CaseWork } from "@/components/CaseWork";
import { MoneyTrail } from "@/components/MoneyTrail";
import { DemoMessage, Risk, Status } from "@/components/Risk";
import { useLoad } from "@/components/useLoad";
import { getCase, type Loaded } from "@/lib/api";
import { money, plural, riskText, span, time } from "@/lib/format";
import type { CaseDetails, Transaction } from "@/lib/types";

/** The bar compares the reasons of one payment with each other. It is not a percentage of the risk. */
function Reasons({ payment }: { payment: Transaction }) {
  const strongest = Math.max(...payment.reasons.map((r) => r.impact));
  return (
    <>
      <p className="quiet">What raised the score, strongest first:</p>
      <ol className="reasons">
        {payment.reasons.map((r) => (
          <li key={r.feature}>
            {r.text}
            <span className="weight" aria-hidden="true"><span style={{ width: `${(r.impact / strongest) * 100}%` }} /></span>
          </li>
        ))}
      </ol>
    </>
  );
}

function PaymentTable({ items, selected, onSelect }: { items: Transaction[]; selected: string; onSelect: (id: string) => void }) {
  return (
    <div className="scroll" tabIndex={0} role="group" aria-label="Payments table, scrollable">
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
          {items.map((t) => (
            <tr key={t.tx_id} className={t.tx_id === selected ? "selected" : undefined}>
              <td><button className="link" aria-pressed={t.tx_id === selected} onClick={() => onSelect(t.tx_id)}>{time(t.time)}</button></td>
              <td>{t.source}</td>
              <td>{t.target}</td>
              <td className="number">{money(t.amount_usd)}</td>
              <td>{t.payment_format}</td>
              <td className={t.flagged ? "flag-text" : "quiet"}>{t.risk === null ? "Context" : riskText(t.risk)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CaseView({ loaded, onChange }: { loaded: Loaded<CaseDetails>; onChange: (c: CaseDetails) => void }) {
  const item = loaded.data;
  const riskiest = item.transactions.reduce((a, b) => ((b.risk ?? 0) > (a.risk ?? 0) ? b : a));
  const [selected, setSelected] = useState(riskiest.tx_id);
  const [focused, setFocused] = useState(false);
  const payment = item.transactions.find((t) => t.tx_id === selected) ?? riskiest;
  const choose = (id: string) => {
    setSelected(id);
    setFocused(true);
  };
  return (
    <>
      <div className="band">
        <p className="back"><Link href="/">All cases</Link></p>
        <div className="case-head">
          <div>
            <h1>Case {item.id}</h1>
            <p>
              {plural(item.flagged_count, "flagged payment")} worth {money(item.total_usd)}, across{" "}
              {plural(item.accounts.length, "account")} in {span(item.first_time, item.last_time)}.
            </p>
          </div>
          <dl className="facts">
            <div><dt>Status</dt><dd><Status value={item.status} /></dd></div>
            <div><dt>Risk</dt><dd><Risk value={item.risk} /></dd></div>
            <div><dt>First payment</dt><dd>{time(item.first_time)}</dd></div>
            <div><dt>Last payment</dt><dd>{time(item.last_time)}</dd></div>
          </dl>
        </div>
        <div className="desk">
          <section aria-labelledby="trail-title">
            <h2 id="trail-title" className="sr-only">Money trail</h2>
            <MoneyTrail accounts={item.accounts} transactions={item.transactions} selected={payment.tx_id} focused={focused}
              onSelect={choose} onShowAll={() => setFocused(false)} />
          </section>
          <section aria-labelledby="payment-title" aria-live="polite">
            <h2 id="payment-title">Selected payment</h2>
            <p className="amount">{money(payment.amount_usd)}</p>
            <dl className="pairs">
              <div><dt>From</dt><dd>{payment.source}</dd></div>
              <div><dt>To</dt><dd>{payment.target}</dd></div>
              <div><dt>Time</dt><dd>{time(payment.time)} UTC</dd></div>
              <div><dt>Risk</dt><dd>{payment.risk === null ? "Not flagged, shown for context" : riskText(payment.risk)}</dd></div>
            </dl>
            {payment.reasons.length > 0 && <Reasons payment={payment} />}
          </section>
        </div>
      </div>
      {loaded.origin === "demo" && <DemoMessage />}
      <div className="desk">
        <section aria-labelledby="payments-title">
          <h2 id="payments-title">All payments in this case</h2>
          <PaymentTable items={item.transactions} selected={payment.tx_id} onSelect={choose} />
        </section>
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
      {error && (
        <p className="message error" role="alert">{error} <Link href="/">Show all cases</Link></p>
      )}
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
