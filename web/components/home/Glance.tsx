import Link from "next/link";

import { SavedNote } from "@/components/Risk";
import type { Connection } from "@/components/useLive";
import { money, percent, plural, riskText, shortMoney } from "@/lib/format";
import type { CaseSummary, Status } from "@/lib/types";

const [W, H] = [820, 330];
const PAD = { left: 60, right: 30, top: 16, bottom: 60 };
const LOW_RISK = 0.85;
const STEP = 0.05;

/** Every case as one dot: amount to the right, risk upwards. */
function CasePlot({ cases }: { cases: CaseSummary[] }) {
  const powers = cases.map((c) => Math.log10(Math.max(c.total_usd, 1)));
  const from = Math.floor(Math.min(...powers, 3));
  const to = Math.ceil(Math.max(...powers, from + 1));
  const bottom = Math.min(LOW_RISK, ...cases.map((c) => Math.floor(c.risk * 20) / 20));
  const x = (usd: number) => PAD.left + ((Math.log10(Math.max(usd, 1)) - from) / (to - from)) * (W - PAD.left - PAD.right);
  const y = (risk: number) => H - PAD.bottom - ((risk - bottom) / (1 - bottom)) * (H - PAD.top - PAD.bottom);
  const largest = new Set([...cases].sort((a, b) => b.total_usd - a.total_usd).slice(0, 3).map((c) => c.id));
  return (
    <figure className="plot">
      <figcaption>
        <strong>Every case by amount and risk</strong>
        <span className="quiet">Select a dot to open the case</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Cases by flagged amount and highest risk">
        {Array.from({ length: Math.round((1 - bottom) / STEP) + 1 }, (_, i) => 1 - i * STEP).map((r) => (
          <g key={r}>
            <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={y(r)} y2={y(r)} />
            <text x={PAD.left - 8} y={y(r) + 4} textAnchor="end">{percent(r)}</text>
          </g>
        ))}
        {Array.from({ length: to - from + 1 }, (_, i) => 10 ** (from + i)).map((usd) => (
          <text key={usd} x={x(usd)} y={H - PAD.bottom + 24} textAnchor="middle">{shortMoney(usd)}</text>
        ))}
        <text x={W - PAD.right} y={H - 6} textAnchor="end">Flagged amount. Each step is ten times more.</text>
        {/* The dots repeat the case table, so the keyboard skips them. */}
        {cases.map((c) => (
          <Link key={c.id} href={`/case?id=${c.id}`} tabIndex={-1} aria-label={`Case ${c.id}`}>
            <title>{`${c.id}: ${money(c.total_usd)} in ${plural(c.flagged_count, "flagged payment")}, highest risk ${riskText(c.risk)}`}</title>
            <circle cx={x(c.total_usd)} cy={y(c.risk)} r="6" />
            {largest.has(c.id) && <text className="name" x={x(c.total_usd) - 14} y={y(c.risk) + 5} textAnchor="end">{c.id}</text>}
          </Link>
        ))}
      </svg>
    </figure>
  );
}

export function Glance({ cases, connection }: { cases?: CaseSummary[]; connection: Connection }) {
  const count = (s: Status) => cases?.filter((c) => c.status === s).length;
  const sum = (key: "total_usd" | "flagged_count") => (cases ?? []).reduce((n, c) => n + c[key], 0);
  const rows: [string, number | string | undefined, string?][] = [
    ["Cases", cases?.length, "main"],
    ["New", count("new")],
    ["Open", count("open")],
    ["Escalated", count("escalated")],
    ["Dismissed", count("dismissed")],
    ["Flagged payments", cases && sum("flagged_count")],
    ["Flagged amount", cases && money(sum("total_usd")), "flag"],
  ];
  return (
    <section className="glance" aria-labelledby="glance-title">
      <div>
        <h2 id="glance-title">Cases to investigate</h2>
        <dl className="tally">
          {rows.map(([name, value, kind]) => (
            <div key={name} className={kind}><dt>{name}</dt><dd>{value ?? "…"}</dd></div>
          ))}
        </dl>
        <SavedNote value={connection} />
      </div>
      <CasePlot cases={cases ?? []} />
    </section>
  );
}
