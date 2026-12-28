"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { Assistant } from "@/components/Assistant";
import { AccountPanel, PaymentPanel } from "@/components/CaseSide";
import { AccountTable, PaymentTable } from "@/components/CaseTables";
import { CaseWork } from "@/components/CaseWork";
import { Findings } from "@/components/Findings";
import { MoneyTrail } from "@/components/MoneyTrail";
import { SavedNote, Status } from "@/components/Risk";
import { type Connection, useLive } from "@/components/useLive";
import { motionAllowed } from "@/components/usePlayback";
import { getDemoCase, getLiveCase, isLoggedIn } from "@/lib/api";
import { money, riskText, span, time } from "@/lib/format";
import { accountTotals, middleAccount } from "@/lib/trail";
import type { CaseDetails } from "@/lib/types";
import { shapeText } from "@/lib/words";

type ViewProps = { item: CaseDetails; connection: Connection; onChange: (c: CaseDetails) => void };

function CaseView({ item, connection, onChange }: ViewProps) {
  const [loggedIn, setLoggedIn] = useState(isLoggedIn);
  const lookAgain = () => setLoggedIn(isLoggedIn());
  const [fromReport, setFromReport] = useState(false);
  const riskiest = item.transactions.reduce((a, b) => ((b.risk ?? 0) > (a.risk ?? 0) ? b : a));
  const [selected, setSelected] = useState(riskiest.tx_id);
  const [focused, setFocused] = useState(false);
  const [accountId, setAccountId] = useState("");
  const [table, setTable] = useState<"payments" | "accounts">("payments");
  const payment = item.transactions.find((t) => t.tx_id === selected) ?? riskiest;
  const totals = accountTotals(item.accounts, item.transactions);
  const middle = middleAccount(item.transactions);
  const account = totals.find((a) => a.id === accountId);

  const choose = (id: string) => {
    setSelected(id);
    setFocused(true);
    setAccountId("");
    setFromReport(false);
  };
  const chooseAccount = (id: string) => {
    setAccountId(id);
    setFocused(false);
    setFromReport(false);
  };
  const showAll = () => {
    setAccountId("");
    setFocused(false);
  };
  const toTrail = () => document.getElementById("trail")?.scrollIntoView?.({ behavior: motionAllowed() ? "smooth" : "auto", block: "start" });
  const showFromReport = (id: string) => {
    choose(id);
    setFromReport(true);
    toTrail();
  };
  return (
    <>
      <div className="band case-page">
        <div className="crumbs">
          <nav aria-label="Breadcrumb"><Link href="/cases">Cases</Link> <span className="quiet" aria-hidden="true">/</span> <span aria-current="page">{item.id}</span></nav>
          <SavedNote value={connection} />
        </div>
        <div className="case-head">
          <div>
          <p className="case-id"><span>Case {item.id}</span><Status value={item.status} /></p>
          <h1>{shapeText(item.transactions.map((t) => [t.source, t.target, t.flagged]))}</h1>
          <p className="lead">
            All within {span(item.first_time, item.last_time)}.
            {middle && <> Flagged money entered and left account <span className="mono">{middle}</span>.</>}
          </p>
          </div>
          <div className="actions">
            <a className="button" href="#work">Notes and decision</a>
            <a className="button primary" href="#report">Case report</a>
          </div>
        </div>
        <dl className="facts">
          <div><dt>Highest risk</dt><dd>{riskText(item.risk)}</dd></div>
          <div><dt>Flagged amount</dt><dd className="flag-text">{money(item.total_usd)}</dd></div>
          <div><dt>Flagged payments</dt><dd>{item.flagged_count} of {item.transactions.length}</dd></div>
          <div><dt>Accounts</dt><dd>{item.accounts.length}</dd></div>
          <div><dt>First payment (UTC)</dt><dd>{time(item.first_time)}</dd></div>
          <div><dt>Last payment (UTC)</dt><dd>{time(item.last_time)}</dd></div>
        </dl>
        <section id="trail" className="trail-section" aria-label="Money trail and evidence">
          <MoneyTrail accounts={item.accounts} transactions={item.transactions} selected={payment.tx_id} focused={focused} account={account?.id}
            onSelect={choose} onAccount={chooseAccount} onShowAll={showAll}
            head={<><h2>Money trail</h2><p className="quiet small">Select a payment or an account</p></>}
            side={() => account
              ? <AccountPanel account={account} payments={item.transactions} onPayment={choose} />
              : <PaymentPanel payment={payment} number={item.transactions.indexOf(payment) + 1} count={item.transactions.length}
                  onStep={(n) => choose(item.transactions[n - 1]!.tx_id)} fromReport={fromReport} onAccount={chooseAccount} />} />
        </section>
      </div>
      <div className="case-rest">
        <Findings item={item} totals={totals} />
        <section aria-labelledby="records-title">
          <div className="section-head">
            <h2 id="records-title">{table === "payments" ? "All payments in this case" : "All accounts in this case"}</h2>
            <div className="switch" role="group" aria-label="Table">
              <button aria-pressed={table === "payments"} onClick={() => setTable("payments")}>Payments</button>
              <button aria-pressed={table === "accounts"} onClick={() => setTable("accounts")}>Accounts</button>
            </div>
          </div>
          {table === "payments"
            ? <PaymentTable items={item.transactions} selected={account ? undefined : payment.tx_id} onSelect={(id) => { choose(id); toTrail(); }} />
            : <AccountTable items={totals} selected={account?.id} onSelect={(id) => { chooseAccount(id); toTrail(); }} />}
        </section>
      </div>
      <div className="work" id="work">
        <CaseWork item={item} connection={connection} loggedIn={loggedIn} onLogin={lookAgain} onChange={onChange} />
        <Assistant item={item} connection={connection} loggedIn={loggedIn} onLogin={lookAgain} onPayment={showFromReport}
          onSaved={() => void getLiveCase(item.id).then(onChange, () => undefined)} />
      </div>
    </>
  );
}

function CaseLoader() {
  const id = useSearchParams().get("id") ?? "";
  const { loaded, error, connection, set } = useLive(`case-${id}`, () => getDemoCase(id), () => getLiveCase(id));
  return (
    <>
      {error && !loaded && (
        <p className="message error" role="alert">{error} <Link href="/cases">Show all cases</Link></p>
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
