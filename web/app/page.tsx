"use client";

import Link from "next/link";
import { useState } from "react";

import { MoneyTrail } from "@/components/MoneyTrail";
import { ConnectionLine, Risk, Status } from "@/components/Risk";
import { TrailShape } from "@/components/TrailShape";
import { useLive } from "@/components/useLive";
import { useLoad } from "@/components/useLoad";
import { getDemoCase, getDemoCases, getLiveCases } from "@/lib/api";
import { money, plural, span, STATUS_TEXT, time } from "@/lib/format";
import type { CaseSummary, Status as StatusName } from "@/lib/types";
import { shapeText, WORDS } from "@/lib/words";

const STATUSES = ["all", "new", "open", "escalated", "dismissed"] as const;

/** What Pecunor is, and its riskiest case as a moving money trail. */
function Opening({ first }: { first?: CaseSummary }) {
  const { data } = useLoad(`top-${first?.id ?? ""}`, async () => (first ? getDemoCase(first.id) : null));
  return (
    <section className="band top-case" aria-labelledby="top-title">
      <div className="top-text">
        <h1 id="top-title">See where suspicious money goes</h1>
        <div>
          <p>
            Pecunor checks bank payments, groups the suspicious ones into cases and shows the path of the money. A person makes
            every decision.
          </p>
          <Link className="button primary large" href="/tour">See how a case works</Link>
        </div>
      </div>
      {data ? (
        <MoneyTrail accounts={data.accounts} transactions={data.transactions} autoplay simple />
      ) : (
        <div className="stage loading" />
      )}
      <p className="caption">
        {first && (
          <>
            This is <Link href={`/case?id=${first.id}`}>case {first.id}</Link>: {plural(first.flagged_count, "flagged payment")} worth{" "}
            {money(first.total_usd)}, across {plural(first.account_count, "account")} in {span(first.first_time, first.last_time)}.
          </>
        )}
      </p>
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
              <span className="reason">{shapeText(c.trail ?? [])}</span>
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
  const { loaded, error, connection } = useLive("cases", getDemoCases, getLiveCases);
  const [filter, setFilter] = useState<StatusName | "all">("all");
  const cases = loaded?.data ?? [];
  const shown = cases.filter((c) => filter === "all" || c.status === filter);
  return (
    <>
      <Opening first={cases[0]} />
      {error && <p className="message error" role="alert">{error} Reload the page to try again.</p>}
      <section aria-labelledby="all-title">
        <ConnectionLine value={connection} />
        <div className="section-head">
          <div>
            <h2 id="all-title">All cases</h2>
            <p className="quiet">Flagged payments that share accounts are grouped into one case. The highest risk is first. {WORDS.risk}</p>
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
        {shown.length > 0 && <div className="panel"><CaseTable cases={shown} /></div>}
        {loaded && !shown.length && <p className="message">No cases have this status. Choose another filter.</p>}
        {!loaded && !error && <p role="status">Loading cases…</p>}
      </section>
    </>
  );
}
