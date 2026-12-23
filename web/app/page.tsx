"use client";

import Link from "next/link";
import { useState } from "react";

import { MoneyTrail } from "@/components/MoneyTrail";
import { DemoMessage, Risk, Status } from "@/components/Risk";
import { TrailShape } from "@/components/TrailShape";
import { useLoad } from "@/components/useLoad";
import { getCase, getCases } from "@/lib/api";
import { money, plural, span, STATUS_TEXT, time } from "@/lib/format";
import type { CaseSummary, Status as StatusName } from "@/lib/types";

const STATUSES = ["all", "new", "open", "escalated", "dismissed"] as const;

/** The first case of the list, shown as a moving money trail. */
function TopCase({ first }: { first: CaseSummary }) {
  const { data } = useLoad(`top-${first.id}`, () => getCase(first.id));
  return (
    <section className="band top-case" aria-labelledby="top-title">
      <div className="top-text">
        <h1 id="top-title">
          {plural(first.flagged_count, "flagged payment")} worth {money(first.total_usd)}, across{" "}
          {plural(first.account_count, "account")} in {span(first.first_time, first.last_time)}
        </h1>
        <div>
          <p>Case {first.id} has the highest risk on the list. The model only suggests where to look: a person decides.</p>
          <Link className="button primary" href={`/case?id=${first.id}`}>Open this case</Link>
        </div>
      </div>
      {data ? (
        <MoneyTrail accounts={data.data.accounts} transactions={data.data.transactions} autoplay simple />
      ) : (
        <div className="stage loading" />
      )}
    </section>
  );
}

function CaseTable({ cases }: { cases: CaseSummary[] }) {
  return (
    <table className="cases stack">
      <caption className="sr-only">Cases, highest risk first</caption>
      <thead>
        <tr>
          <th scope="col">Money trail</th>
          <th scope="col">Case</th>
          <th scope="col" className="number">Flagged</th>
          <th scope="col" className="number">Amount</th>
          <th scope="col">Last payment (UTC)</th>
          <th scope="col">Risk</th>
          <th scope="col">Status</th>
        </tr>
      </thead>
      <tbody>
        {cases.map((c) => (
          <tr key={c.id}>
            <td className="shape-cell"><TrailShape links={c.trail ?? []} width={140} height={68} /></td>
            <th scope="row">
              <Link href={`/case?id=${c.id}`}>{c.id}</Link>
              <span className="reason">{c.reasons[0]?.text ?? "No single strong reason"}</span>
            </th>
            <td className="number" data-label="Flagged">{c.flagged_count}</td>
            <td className="number" data-label="Amount">{money(c.total_usd)}</td>
            <td data-label="Last payment (UTC)">{time(c.last_time)}</td>
            <td><Risk value={c.risk} /></td>
            <td><Status value={c.status} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function CasesPage() {
  const { data, error } = useLoad("cases", getCases);
  const [filter, setFilter] = useState<StatusName | "all">("all");
  const cases = data?.data ?? [];
  const shown = cases.filter((c) => filter === "all" || c.status === filter);
  const first = cases[0];
  return (
    <>
      {error && <p className="message error" role="alert">{error} Reload the page to try again.</p>}
      {!data && !error && <p role="status">Loading cases…</p>}
      {first && <TopCase first={first} />}
      {data?.origin === "demo" && <DemoMessage />}
      {data && (
        <section aria-labelledby="all-title">
          <div className="section-head">
            <div>
              <h2 id="all-title">All cases</h2>
              <p className="quiet">Flagged payments that share accounts are grouped into one case. The highest risk is first.</p>
            </div>
            <div className="switch" role="group" aria-label="Filter by status">
              {STATUSES.map((s) => (
                <button key={s} aria-pressed={filter === s} onClick={() => setFilter(s)}>
                  {s === "all" ? "All" : STATUS_TEXT[s]}{" "}
                  <span className="count">{s === "all" ? cases.length : cases.filter((c) => c.status === s).length}</span>
                </button>
              ))}
            </div>
          </div>
          {shown.length ? <div className="panel"><CaseTable cases={shown} /></div> : <p className="message">No cases have this status. Choose another filter.</p>}
        </section>
      )}
    </>
  );
}
