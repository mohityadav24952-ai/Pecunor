"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { Assistant } from "@/components/Assistant";
import { CaseWork } from "@/components/CaseWork";
import { MoneyTrail } from "@/components/MoneyTrail";
import { ConnectionLine, Risk, Status } from "@/components/Risk";
import { type Connection, useLive } from "@/components/useLive";
import { motionAllowed } from "@/components/usePlayback";
import { getDemoCase, getLiveCase, isLoggedIn } from "@/lib/api";
import { money, plural, riskText, span, time } from "@/lib/format";
import type { CaseDetails, Transaction } from "@/lib/types";
import { meaning, WORDS } from "@/lib/words";

/** The bar compares the reasons of one payment with each other. It is not a percentage of the risk. */
function Reasons({ payment }: { payment: Transaction }) {
  const strongest = Math.max(...payment.reasons.map((r) => r.impact));
  return (
    <>
      <p className="quiet">What raised the risk, strongest first. Counts can include payments outside this case. {WORDS.risk}</p>
      <ol className="reasons">
        {payment.reasons.map((r) => (
          <li key={r.feature}>
            {r.text}
            {meaning(r) && <span className="meaning">{meaning(r)}</span>}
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
            <th scope="col">No.</th>
            <th scope="col">Time (UTC)</th>
            <th scope="col">From</th>
            <th scope="col">To</th>
            <th scope="col" className="number">Amount</th>
            <th scope="col">Type</th>
            <th scope="col">Risk</th>
          </tr>
        </thead>
        <tbody>
          {items.map((t, i) => (
            <tr key={t.tx_id} className={t.tx_id === selected ? "selected" : undefined}>
              <td className="mono">P{i + 1}</td>
              <td><button className="link" aria-pressed={t.tx_id === selected} onClick={() => onSelect(t.tx_id)}>{time(t.time)}</button></td>
              <td className="mono">{t.source}</td>
              <td className="mono">{t.target}</td>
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

/** The account that flagged money enters and leaves, if there is one. */
function middleAccount(payments: Transaction[]): string | undefined {
  const flagged = payments.filter((t) => t.flagged && t.source !== t.target);
  const worth = (id: string) => flagged.reduce((s, t) => (t.source === id || t.target === id ? s + t.amount_usd : s), 0);
  return [...new Set(flagged.map((t) => t.source))]
    .filter((id) => flagged.some((a) => a.target === id && flagged.some((b) => b.source === id && b.time >= a.time)))
    .sort((a, b) => worth(b) - worth(a))[0];
}

type ViewProps = { item: CaseDetails; connection: Connection; onChange: (c: CaseDetails) => void };

function CaseView({ item, connection, onChange }: ViewProps) {
  const [loggedIn, setLoggedIn] = useState(isLoggedIn);
  const lookAgain = () => setLoggedIn(isLoggedIn());
  const [fromReport, setFromReport] = useState(false);
  const riskiest = item.transactions.reduce((a, b) => ((b.risk ?? 0) > (a.risk ?? 0) ? b : a));
  const [selected, setSelected] = useState(riskiest.tx_id);
  const [focused, setFocused] = useState(false);
  const payment = item.transactions.find((t) => t.tx_id === selected) ?? riskiest;
  const number = item.transactions.indexOf(payment) + 1;
  const middle = middleAccount(item.transactions);
  const choose = (id: string) => {
    setSelected(id);
    setFocused(true);
    setFromReport(false);
  };
  const showFromReport = (id: string) => {
    choose(id);
    setFromReport(true);
    document.getElementById("trail")?.scrollIntoView?.({ behavior: motionAllowed() ? "smooth" : "auto", block: "start" });
  };
  return (
    <>
      <div className="band case-page">
        <Link className="back" href="/">Back to all cases</Link>
        <div className="case-head">
          <div>
            <div className="case-title"><h1>Case {item.id}</h1><Status value={item.status} /></div>
            <p>
              {plural(item.flagged_count, "flagged payment")} worth {money(item.total_usd)}, across{" "}
              {plural(item.accounts.length, "account")} in {span(item.first_time, item.last_time)}.
              {middle && ` Flagged money entered and left account ${middle}.`}
            </p>
          </div>
          <dl className="facts">
            <div><dt>Highest risk</dt><dd><Risk value={item.risk} /></dd></div>
            <div><dt>Flagged amount</dt><dd className="mono flag-text">{money(item.total_usd)}</dd></div>
            <div><dt>Flagged payments</dt><dd className="mono">{item.flagged_count} of {item.transactions.length}</dd></div>
            <div><dt>Accounts</dt><dd className="mono">{item.accounts.length}</dd></div>
            <div><dt>First payment (UTC)</dt><dd className="mono">{time(item.first_time)}</dd></div>
            <div><dt>Last payment (UTC)</dt><dd className="mono">{time(item.last_time)}</dd></div>
          </dl>
        </div>
        <div className="desk">
          <section className="panel" aria-labelledby="trail-title" id="trail">
            <h2 id="trail-title">Money trail</h2>
            <MoneyTrail accounts={item.accounts} transactions={item.transactions} selected={payment.tx_id} focused={focused}
              onSelect={choose} onShowAll={() => setFocused(false)} />
          </section>
          <section className="panel" aria-labelledby="payment-title" aria-live="polite">
            <h2 id="payment-title">{payment.flagged ? `Why payment P${number} was flagged` : `Payment P${number} was not flagged`}</h2>
            <p className="amount">{money(payment.amount_usd)}</p>
            {fromReport && <p><a href="#report">Back to the report</a></p>}
            <dl className="pairs">
              <div><dt>From</dt><dd className="mono">{payment.source}</dd></div>
              <div><dt>To</dt><dd className="mono">{payment.target}</dd></div>
              <div><dt>Time</dt><dd className="mono">{time(payment.time)} UTC</dd></div>
              <div><dt>Type</dt><dd>{payment.payment_format}, {payment.currency}</dd></div>
              <div><dt>Risk</dt><dd>{payment.risk === null ? "Not flagged, shown for context" : riskText(payment.risk)}</dd></div>
              <div><dt>Payment ID</dt><dd className="mono">{payment.tx_id}</dd></div>
            </dl>
            {payment.reasons.length > 0 && <Reasons payment={payment} />}
          </section>
        </div>
      </div>
      <div className="connection-space"><ConnectionLine value={connection} /></div>
      <div className="desk work">
        <CaseWork item={item} connection={connection} loggedIn={loggedIn} onLogin={lookAgain} onChange={onChange} />
        <Assistant item={item} connection={connection} loggedIn={loggedIn} onLogin={lookAgain} onPayment={showFromReport}
          onSaved={() => void getLiveCase(item.id).then(onChange, () => undefined)} />
      </div>
      <section aria-labelledby="payments-title" className="no-print">
        <h2 id="payments-title">All payments in this case</h2>
        <PaymentTable items={item.transactions} selected={payment.tx_id} onSelect={choose} />
      </section>
    </>
  );
}

function CaseLoader() {
  const id = useSearchParams().get("id") ?? "";
  const { loaded, error, connection, set } = useLive(`case-${id}`, () => getDemoCase(id), () => getLiveCase(id));
  return (
    <>
      {error && !loaded && (
        <p className="message error" role="alert">{error} <Link href="/">Show all cases</Link></p>
      )}
      {!loaded && !error && <p role="status">Loading case…</p>}
      {loaded && <CaseView key={id} item={loaded.data} connection={connection} onChange={set} />}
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
