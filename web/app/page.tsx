"use client";

import Link from "next/link";
import { useState } from "react";

import { HeroArt } from "@/components/HeroArt";
import { Metric } from "@/components/Metric";
import { MoneyTrail } from "@/components/MoneyTrail";
import { ConnectionLine, Risk, Status } from "@/components/Risk";
import { TrailShape } from "@/components/TrailShape";
import { useLive } from "@/components/useLive";
import { useLoad } from "@/components/useLoad";
import { useSeen } from "@/components/useSeen";
import { getDemoCase, getDemoCases, getLiveCases } from "@/lib/api";
import { BRAND } from "@/lib/brand";
import { findCases, type Order, ORDERS } from "@/lib/cases";
import { money, plural, span, STATUS_TEXT, time } from "@/lib/format";
import type { CaseSummary, Status as StatusName } from "@/lib/types";
import { shapeText, WORDS } from "@/lib/words";

const STATUSES = ["all", "new", "open", "escalated", "dismissed"] as const;
const FIRST = 12;

function Hero() {
  return (
    <section className="band hero" aria-labelledby="top-title">
      <div className="hero-text">
        <p className="eyebrow">Financial crime intelligence</p>
        <h1 id="top-title">Follow the money. <br />Uncover the network.</h1>
        <p>
          {BRAND} looks for signs of money laundering in synthetic bank payments. It groups suspicious payments into cases and shows
          how the money moves between connected accounts.
        </p>
        <p className="decides">A human investigator makes every final decision.</p>
        <div className="actions">
          <a className="button primary large" href="#cases">Explore investigations</a>
          <Link className="button large" href="/how-it-works">See how it works</Link>
        </div>
        <p>New here? <Link href="/tour">Follow one case in five short steps</Link></p>
      </div>
      <HeroArt />
    </section>
  );
}

function Overview({ cases }: { cases: CaseSummary[] | undefined }) {
  const count = (s: StatusName) => cases?.filter((c) => c.status === s).length;
  const sum = (key: "total_usd" | "flagged_count") => (cases ?? []).reduce((n, c) => n + c[key], 0);
  const wait = <span className="bone" />;
  return (
    <section className="overview" aria-labelledby="overview-title">
      <h2 id="overview-title">Investigation overview</h2>
      <dl className="metrics">
        <Metric icon="cases" label="Total cases" value={cases?.length ?? wait} note="Groups of payments that share accounts" />
        <Metric icon="new" label="New cases" value={count("new") ?? wait} note="Nobody has opened them yet" />
        <Metric icon="escalated" label="Escalated cases" value={count("escalated") ?? wait} note="Passed on for a deeper check" />
        <Metric icon="flag" label="Flagged amount" value={cases ? money(sum("total_usd")) : wait}
          note={cases ? `In ${plural(sum("flagged_count"), "flagged payment")}` : "In all flagged payments"} />
      </dl>
    </section>
  );
}

/** The riskiest case as a moving money trail. */
function Featured({ first }: { first?: CaseSummary }) {
  const { data } = useLoad(`top-${first?.id ?? ""}`, async () => (first ? getDemoCase(first.id) : null));
  const { ref, seen } = useSeen<HTMLDivElement>();
  return (
    <section aria-labelledby="featured-title">
      <div className="panel featured" ref={ref}>
        {data ? (
          <MoneyTrail key={String(seen)} accounts={data.accounts} transactions={data.transactions} autoplay={seen} simple />
        ) : (
          <div className="stage loading" />
        )}
        <div>
          <h2 id="featured-title">Watch the riskiest case</h2>
          <p className="quiet">Each line is a payment. Solid red lines were flagged. Dashed lines are other payments of the same accounts.</p>
          {first && (
            <>
              <dl className="pairs">
                <div><dt>Case</dt><dd className="mono">{first.id}</dd></div>
                <div><dt>Flagged</dt><dd>{plural(first.flagged_count, "payment")}, {money(first.total_usd)}</dd></div>
                <div><dt>Accounts</dt><dd>{first.account_count}</dd></div>
                <div><dt>Within</dt><dd>{span(first.first_time, first.last_time)}</dd></div>
              </dl>
              <Link className="button" href={`/case?id=${first.id}`}>Open this case</Link>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function CaseTable({ cases, order }: { cases: CaseSummary[]; order: Order }) {
  return (
    <table className="cases stack">
      <caption className="sr-only">Cases, sorted by {ORDERS[order].name.toLowerCase()}</caption>
      <thead>
        <tr>
          <th scope="col">Money trail</th>
          <th scope="col">Case</th>
          <th scope="col" className="number">Flagged payments</th>
          <th scope="col" className="number">Flagged amount</th>
          <th scope="col">Last payment (UTC)</th>
          <th scope="col">Risk</th>
          <th scope="col">Status</th>
          <td aria-hidden="true" />
        </tr>
      </thead>
      <tbody>
        {cases.map((c) => (
          <tr key={c.id}>
            <td className="shape-cell"><TrailShape links={c.trail ?? []} width={140} height={62} /></td>
            <th scope="row">
              <Link href={`/case?id=${c.id}`}>{c.id}</Link>
              <span className="reason">{shapeText(c.trail ?? [])}</span>
            </th>
            <td className="number" data-label="Flagged payments">{c.flagged_count}</td>
            <td className="number" data-label="Flagged amount">{money(c.total_usd)}</td>
            <td data-label="Last payment (UTC)"><time dateTime={c.last_time}>{time(c.last_time)}</time></td>
            <td className="risk-cell" data-label="Risk"><Risk value={c.risk} /></td>
            <td className="status-cell"><Status value={c.status} /></td>
            <td className="go" aria-hidden="true">View case</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function LoadingRows() {
  return (
    <div className="panel bones">
      <p className="sr-only" role="status">Loading cases…</p>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} aria-hidden="true"><span className="bone" /><span className="bone" /><span className="bone" /><span className="bone" /></div>
      ))}
    </div>
  );
}

export default function CasesPage() {
  const { loaded, error, connection } = useLive("cases", getDemoCases, getLiveCases);
  const [filter, setFilter] = useState<StatusName | "all">("all");
  const [search, setSearch] = useState("");
  const [order, setOrder] = useState<Order>("risk");
  const [all, setAll] = useState(false);
  const cases = loaded?.data ?? [];
  const found = findCases(cases, search, order);
  const matching = found.filter((c) => filter === "all" || c.status === filter);
  const shown = all ? matching : matching.slice(0, FIRST);
  const riskiest = findCases(cases, "", "risk")[0];
  return (
    <>
      <Hero />
      <Overview cases={loaded?.data} />
      <Featured first={riskiest} />
      {error && <p className="message error" role="alert">{error} Reload the page to try again.</p>}
      <section aria-labelledby="all-title" id="cases">
        <div className="section-head">
          <div>
            <h2 id="all-title">Investigations</h2>
            <p className="quiet">Flagged payments that share accounts are grouped into one case. {WORDS.risk}</p>
          </div>
        </div>
        <ConnectionLine value={connection} />
        <div className="tools">
          <div>
            <label htmlFor="search">Search</label>
            <input id="search" type="search" value={search} placeholder="Case or account number" onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="switch" role="group" aria-label="Filter by status">
            {STATUSES.map((s) => (
              <button key={s} aria-pressed={filter === s} onClick={() => setFilter(s)}>
                {s === "all" ? "All" : STATUS_TEXT[s]}{" "}
                <span className="count">{s === "all" ? found.length : found.filter((c) => c.status === s).length}</span>
              </button>
            ))}
          </div>
          <div>
            <label htmlFor="order">Sort by</label>
            <select id="order" value={order} onChange={(e) => setOrder(e.target.value as Order)}>
              {Object.entries(ORDERS).map(([key, o]) => <option key={key} value={key}>{o.name}</option>)}
            </select>
          </div>
        </div>
        {loaded && <p className="sr-only" role="status">{plural(matching.length, "case")} found</p>}
        {shown.length > 0 && <div className="panel"><CaseTable cases={shown} order={order} /></div>}
        {matching.length > shown.length && (
          <p className="more"><button onClick={() => setAll(true)}>Show all {matching.length} cases</button></p>
        )}
        {loaded && !matching.length && (
          <div className="panel empty">
            <svg viewBox="0 0 80 40" aria-hidden="true"><path d="M14 20h52" /><circle cx="8" cy="20" r="6" /><circle cx="72" cy="20" r="6" /></svg>
            <h3>No case matches</h3>
            <p className="quiet">No case has this status and this search text.</p>
            <button onClick={() => { setFilter("all"); setSearch(""); }}>Show every case</button>
          </div>
        )}
        {!loaded && !error && <LoadingRows />}
      </section>
    </>
  );
}
