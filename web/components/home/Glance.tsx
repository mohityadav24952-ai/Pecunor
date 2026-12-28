import Link from "next/link";

import { SavedNote } from "@/components/Risk";
import { TrailShape } from "@/components/TrailShape";
import type { Connection } from "@/components/useLive";
import { money, plural, riskText, span } from "@/lib/format";
import type { CaseSummary, Status } from "@/lib/types";
import { shapeOf } from "@/lib/words";

/** The first case of each shape, so that a visitor sees three different stories. The list is sorted by risk. */
function pick(cases: CaseSummary[]): CaseSummary[] {
  const kinds = new Set<string>();
  const first = cases.filter((c) => {
    const { kind } = shapeOf(c.trail ?? []);
    return !kinds.has(kind) && kinds.add(kind);
  });
  return first.slice(0, 3);
}

/** Where to start, and how much work is waiting. */
export function Glance({ cases, connection }: { cases?: CaseSummary[]; connection: Connection }) {
  const count = (s: Status) => cases?.filter((c) => c.status === s).length;
  const sum = (key: "total_usd" | "flagged_count") => (cases ?? []).reduce((n, c) => n + c[key], 0);
  const rows: [string, number | string | undefined, string?][] = [
    ["Cases", cases?.length],
    ["New", count("new")],
    ["Open", count("open")],
    ["Escalated", count("escalated")],
    ["Dismissed", count("dismissed")],
    ["Flagged payments", cases && sum("flagged_count")],
    ["Flagged amount", cases && money(sum("total_usd")), "flag"],
  ];
  return (
    <section className="glance" aria-labelledby="glance-title">
      <div className="section-head">
        <div>
          <h2 id="glance-title">Three trails to follow</h2>
          <p>Money moves in a different shape in each case. Red lines are flagged payments, green lines are other payments of the same accounts.</p>
        </div>
        <Link className="button" href="/cases">See all cases</Link>
      </div>
      <ul className="starters">
        {pick(cases ?? []).map((c, i) => (
          <li key={c.id}>
            <TrailShape links={c.trail ?? []} width={i ? 300 : 560} height={i ? 190 : 300} zoom={i ? 0.7 : 1.1} />
            <div className="starter-text">
              <h3><Link href={`/case?id=${c.id}`}>{shapeOf(c.trail ?? []).text}</Link></h3>
              <p className="quiet">{plural(c.flagged_count, "flagged payment")} within {span(c.first_time, c.last_time)}</p>
              <p className="starter-sum"><strong>{money(c.total_usd)}</strong><span className="quiet">Risk {riskText(c.risk)}</span></p>
            </div>
          </li>
        ))}
      </ul>
      <dl className="tally">
        {rows.map(([name, value, kind]) => (
          <div key={name} className={kind}><dt>{name}</dt><dd>{value ?? "…"}</dd></div>
        ))}
      </dl>
      <SavedNote value={connection} />
    </section>
  );
}
