"use client";

import Link from "next/link";
import { useState } from "react";

import { DemoMessage, Risk, Status } from "@/components/Risk";
import { useLoad } from "@/components/useLoad";
import { getCases } from "@/lib/api";
import { money, STATUS_TEXT, time } from "@/lib/format";
import type { Status as StatusName } from "@/lib/types";

export default function AlertsPage() {
  const { data, error } = useLoad("cases", getCases);
  const [filter, setFilter] = useState<StatusName | "all">("all");
  const cases = data?.data ?? [];
  const shown = cases.filter((c) => filter === "all" || c.status === filter);
  return (
    <>
      <h1>Alerts</h1>
      <p>
        Flagged payments that share accounts are grouped into cases. The highest risk is first. The model only suggests
        where to look: a person decides.
      </p>
      {data?.origin === "demo" && <DemoMessage />}
      {error && <p className="message error" role="alert">{error} Reload the page to try again.</p>}
      {!data && !error && <p role="status">Loading cases…</p>}
      {data && (
        <>
          <div className="filters" role="group" aria-label="Filter by status">
            {(["all", "new", "open", "escalated", "dismissed"] as const).map((s) => (
              <button key={s} aria-pressed={filter === s} onClick={() => setFilter(s)}>
                {s === "all" ? "All" : STATUS_TEXT[s]} ({s === "all" ? cases.length : cases.filter((c) => c.status === s).length})
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="message">No cases have this status. Choose another filter.</p>
          ) : (
            <div className="scroll">
              <table className="stack">
                <caption className="sr-only">Cases, highest risk first</caption>
                <thead>
                  <tr>
                    <th scope="col">Case</th>
                    <th scope="col">Risk</th>
                    <th scope="col">Main reason</th>
                    <th scope="col" className="number">Flagged payments</th>
                    <th scope="col" className="number">Amount</th>
                    <th scope="col">Last payment (UTC)</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((c) => (
                    <tr key={c.id}>
                      <th scope="row"><Link href={`/case?id=${c.id}`}>{c.id}</Link></th>
                      <td><Risk value={c.risk} /></td>
                      <td>{c.reasons[0]?.text ?? "No single strong reason"}</td>
                      <td className="number" data-label="Flagged payments">{c.flagged_count}</td>
                      <td className="number" data-label="Amount">{money(c.total_usd)}</td>
                      <td data-label="Last payment (UTC)">{time(c.last_time)}</td>
                      <td><Status value={c.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
