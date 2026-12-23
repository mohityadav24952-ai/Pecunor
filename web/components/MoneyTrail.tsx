"use client";

import { useState } from "react";

import { money, time } from "@/lib/format";
import { bends, curve, layoutMap } from "@/lib/trail";
import type { Account, Transaction } from "@/lib/types";

type Props = {
  accounts: Account[];
  transactions: Transaction[];
  selected: string;
  onSelect: (id: string) => void;
};

/** Short account label. The full number is in the tooltip and in the table. */
const short = (id: string) => (id.length > 11 ? `…${id.slice(-9)}` : id);
const describe = (t: Transaction) =>
  `${t.flagged ? "Flagged payment" : "Payment that was not flagged"}, ${money(t.amount_usd)}, ${t.source} to ${t.target}, ${time(t.time)}`;

function Edge({ t, d, selected, onSelect }: { t: Transaction; d: string; selected: boolean; onSelect: Props["onSelect"] }) {
  return (
    <g className={`edge${t.flagged ? " flagged" : ""}${selected ? " selected" : ""}`} onClick={() => onSelect(t.tx_id)}>
      <title>{describe(t)}</title>
      <path className="hit" d={d} />
      <path className="line" d={d} markerEnd={`url(#arrow-${t.flagged ? "flag" : "plain"})`} />
    </g>
  );
}

function Arrows() {
  return (
    <defs>
      {[
        ["flag", "#b3361e"],
        ["plain", "#7f969f"],
      ].map(([name, colour]) => (
        <marker key={name} id={`arrow-${name}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10"
          markerUnits="userSpaceOnUse" orient="auto">
          <path d="M 0 0 L 10 5 L 0 10 z" fill={colour} />
        </marker>
      ))}
    </defs>
  );
}

/** The role of an account is shown by its shape and fill, not only by colour. */
function AccountMark({ account, x, y }: { account: Account; x: number; y: number }) {
  if (account.role === "pass-through") return <circle cx={x} cy={y} r="13" fill="#0b5c7a" />;
  if (account.role === "source") return <circle cx={x} cy={y} r="11.5" fill="#fff" stroke="#0b5c7a" strokeWidth="3" />;
  return <rect x={x - 11} y={y - 11} width="22" height="22" fill="#fff" stroke="#0b5c7a" strokeWidth="3" />;
}

function TrailMap({ accounts, transactions, selected, onSelect }: Props) {
  const { points, width, height } = layoutMap(accounts, transactions);
  const offsets = bends(transactions);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label={`Map of ${transactions.length} payments between ${accounts.length} accounts. The table below has the same data.`}>
      <Arrows />
      {transactions.map((t, i) => {
        const from = points.get(t.source);
        const to = points.get(t.target);
        if (!from || !to) return null;
        return (
          <Edge key={t.tx_id} t={t} d={curve(from, to, offsets[i] ?? 0)} selected={selected === t.tx_id} onSelect={onSelect} />
        );
      })}
      {accounts.map((a) => {
        const p = points.get(a.id);
        return p ? (
          <g key={a.id}>
            <title>{`${a.id}, ${a.role}`}</title>
            <AccountMark account={a} x={p.x} y={p.y} />
            <text className="halo" x={p.x} y={p.y + 30} textAnchor="middle">
              {short(a.id)}
            </text>
          </g>
        ) : null;
      })}
    </svg>
  );
}

function Timeline({ accounts, transactions, selected, onSelect }: Props) {
  // Each account has its own line. Lines are ordered by first use, so the money usually steps downwards.
  const order = [...new Set(transactions.flatMap((t) => [t.source, t.target]))];
  const lane = (id: string) => 52 + order.indexOf(id) * 30;
  const x = (i: number) => 150 + i * 46;
  const width = x(transactions.length) + 20;
  const height = 52 + order.length * 30;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label={`Payments in time order across ${accounts.length} accounts. The table below has the same data.`}>
      <Arrows />
      {order.map((id) => (
        <g key={id}>
          <title>{id}</title>
          <line x1="110" x2={width - 10} y1={lane(id)} y2={lane(id)} stroke="#cfdadd" />
          <text x="102" y={lane(id) + 4} textAnchor="end">
            {short(id)}
          </text>
        </g>
      ))}
      {transactions.map((t, i) => {
        const day = t.time.slice(0, 10);
        const newDay = i === 0 || transactions[i - 1]?.time.slice(0, 10) !== day;
        const self = t.source === t.target;
        const y1 = lane(t.source);
        return (
          <g key={t.tx_id}>
            {newDay && (
              <text x={x(i)} y="16" textAnchor="middle" fontWeight="700">
                {time(t.time).split(",")[0]}
              </text>
            )}
            <text x={x(i)} y="33" textAnchor="middle">
              {t.time.slice(11, 16)}
            </text>
            <Edge t={t} selected={selected === t.tx_id} onSelect={onSelect}
              d={self ? `M ${x(i) - 6} ${y1} c -10 -20 22 -20 12 0` : `M ${x(i)} ${y1} L ${x(i)} ${lane(t.target)}`} />
            <circle cx={x(i)} cy={y1} r="4" fill={t.flagged ? "#b3361e" : "#7f969f"} />
          </g>
        );
      })}
    </svg>
  );
}

export function MoneyTrail(props: Props) {
  const [view, setView] = useState<"map" | "time">("map");
  return (
    <section aria-labelledby="trail-title">
      <div className="trail-head">
        <h2 id="trail-title">Money trail</h2>
        <div className="actions" style={{ margin: 0 }}>
          <button aria-pressed={view === "map"} onClick={() => setView("map")}>
            Map
          </button>
          <button aria-pressed={view === "time"} onClick={() => setView("time")}>
            Timeline
          </button>
        </div>
      </div>
      <div className="trail" tabIndex={0} role="group" aria-label="Money trail, scrollable">
        {view === "map" ? <TrailMap {...props} /> : <Timeline {...props} />}
      </div>
      <ul className="legend">
        <li>
          <svg width="28" height="10" aria-hidden="true"><path d="M0 5H28" stroke="#b3361e" strokeWidth="2.5" /></svg>
          Flagged payment
        </li>
        <li>
          <svg width="28" height="10" aria-hidden="true"><path d="M0 5H28" stroke="#7f969f" strokeWidth="2" strokeDasharray="4 4" /></svg>
          Not flagged, for context
        </li>
        {view === "map" &&
          (["source", "pass-through", "destination"] as const).map((role) => (
            <li key={role}>
              <svg width="28" height="28" aria-hidden="true"><AccountMark account={{ id: role, role }} x={14} y={14} /></svg>
              {{ source: "Only sends", "pass-through": "Receives and sends", destination: "Only receives" }[role]}
            </li>
          ))}
      </ul>
    </section>
  );
}
