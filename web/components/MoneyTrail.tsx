"use client";

import { type CSSProperties, useState } from "react";

import { usePlayback } from "@/components/usePlayback";
import { money, time } from "@/lib/format";
import { ARROW, bends, curve, journey, layoutMap, widths } from "@/lib/trail";
import type { Account, Transaction } from "@/lib/types";

type Props = {
  accounts: Account[];
  transactions: Transaction[];
  /** The payment that is described beside the map. */
  selected?: string;
  /** Show only the journey of the selected payment. Everything else becomes pale. */
  focused?: boolean;
  onSelect?: (id: string) => void;
  onShowAll?: () => void;
  autoplay?: boolean;
  /** The opening screen shows only the map. */
  simple?: boolean;
};

type ViewProps = Pick<Props, "accounts" | "transactions" | "onSelect"> & {
  state: (t: Transaction, i: number) => string;
  moving: number | null;
  /** The replay has just brought money to this account. */
  reached?: string;
};

/** Short account label. The full number is in the tooltip and in the table. */
const short = (id: string) => (id.length > 8 ? `…${id.slice(-6)}` : id);
const describe = (t: Transaction) =>
  `${t.flagged ? "Flagged payment" : "Payment that was not flagged"}, ${money(t.amount_usd)}, ${t.source} to ${t.target}, ${time(t.time)}`;

function Arrows() {
  return (
    <defs>
      {["flag", "plain"].map((name) => (
        <marker key={name} id={`arrow-${name}`} viewBox="0 0 10 10" refX="0.5" refY="5" markerWidth={ARROW} markerHeight={ARROW}
          markerUnits="userSpaceOnUse" orient="auto">
          <path className={`arrow-${name}`} d="M 0 0.6 L 10 5 L 0 9.4 z" />
        </marker>
      ))}
    </defs>
  );
}

function Edge({ t, d, width, className, moving, onSelect }: {
  t: Transaction; d: string; width: number; className: string; moving: boolean; onSelect?: Props["onSelect"];
}) {
  return (
    <g className={`edge${t.flagged ? " flagged" : ""}${onSelect ? " choice" : ""}${moving ? " moving" : ""}${className}`}
      onClick={onSelect && (() => onSelect(t.tx_id))}>
      <title>{describe(t)}</title>
      <path className="hit" d={d} />
      <path className="line" d={d} pathLength={moving ? 1 : undefined} strokeWidth={width}
        markerEnd={moving ? undefined : `url(#arrow-${t.flagged ? "flag" : "plain"})`} />
      {(moving || className) && <circle className="coin" r={width / 2 + 4} style={{ offsetPath: `path("${d}")` } as CSSProperties} />}
    </g>
  );
}

/** The role of an account is shown by its shape and fill, not only by colour. */
function AccountMark({ account, x, y }: { account: Account; x: number; y: number }) {
  if (account.role === "pass-through") return <circle className="mark solid" cx={x} cy={y} r="13" />;
  if (account.role === "source") return <circle className="mark" cx={x} cy={y} r="11.5" />;
  return <rect className="mark" x={x - 11} y={y - 11} width="22" height="22" rx="3" />;
}

/** A drawing grows with the page, but not past the height where it would need its own scrollbar. */
const TALL = 600;
const scaled = (width: number, height: number) =>
  ({ "--small": `${width * 0.44}px`, minWidth: Math.min(width * 0.72, 620), maxWidth: Math.min(width * 1.45, Math.max(width, (width * TALL) / height)) }) as CSSProperties;

export function TrailMap({ accounts, transactions, onSelect, state, moving, reached }: ViewProps) {
  const { points, width, height } = layoutMap(accounts, transactions);
  const offsets = bends(transactions);
  const lines = widths(transactions);
  const visible = new Set(transactions.flatMap((t, i) => (/hidden|pale/.test(state(t, i)) ? [] : [t.source, t.target])));
  return (
    <svg style={scaled(width, height)} viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label={`Map of ${transactions.length} payments between ${accounts.length} accounts.`}>
      <Arrows />
      {/* Flagged payments are drawn last, so they are always on top. */}
      {[false, true].map((flagged) =>
        transactions.map((t, i) =>
          t.flagged === flagged ? (
            <Edge key={t.tx_id} t={t} d={curve(points.get(t.source)!, points.get(t.target)!, offsets[i] ?? 0)}
              width={lines[i] ?? 2} className={state(t, i)} moving={moving === i} onSelect={onSelect} />
          ) : null,
        ),
      )}
      {accounts.map((a) => {
        const p = points.get(a.id)!;
        return (
          <g key={a.id} className={visible.has(a.id) ? "account" : "account waiting"}>
            <title>{`${a.id}, ${a.role}`}</title>
            {a.id === reached && <circle className="ring" cx={p.x} cy={p.y} r="15" />}
            <AccountMark account={a} x={p.x} y={p.y} />
            <text x={p.x} y={p.y + 32} textAnchor="middle">{short(a.id)}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Timeline({ accounts, transactions, onSelect, state, moving }: ViewProps) {
  // Each account has its own line. Lines are ordered by first use, so the money usually steps downwards.
  const order = [...new Set(transactions.flatMap((t) => [t.source, t.target]))];
  const lane = (id: string) => 62 + order.indexOf(id) * 34;
  const x = (i: number) => 124 + i * 62;
  const width = x(transactions.length) + 4;
  const height = 52 + order.length * 34;
  const lines = widths(transactions);
  return (
    <svg style={scaled(width, height)} viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label={`Payments in time order across ${accounts.length} accounts.`}>
      <Arrows />
      {order.map((id) => (
        <g key={id}>
          <title>{id}</title>
          <line className="lane" x1="88" x2={width - 10} y1={lane(id)} y2={lane(id)} />
          <text x="78" y={lane(id) + 5} textAnchor="end">{short(id)}</text>
        </g>
      ))}
      {transactions.map((t, i) => {
        const newDay = i === 0 || transactions[i - 1]?.time.slice(0, 10) !== t.time.slice(0, 10);
        const y1 = lane(t.source);
        return (
          <g key={t.tx_id}>
            {newDay && <text className="day" x={x(i)} y="16" textAnchor="middle">{time(t.time).split(",")[0]}</text>}
            <text x={x(i)} y="36" textAnchor="middle">{t.time.slice(11, 16)}</text>
            <Edge t={t} width={lines[i] ?? 2} className={state(t, i)} moving={moving === i} onSelect={onSelect}
              d={t.source === t.target ? `M ${x(i) - 8} ${y1} c -12 -26 34 -30 20 -9` : `M ${x(i)} ${y1} L ${x(i)} ${lane(t.target) - Math.sign(lane(t.target) - y1) * ARROW}`} />
          </g>
        );
      })}
    </svg>
  );
}

function Legend({ roles }: { roles: boolean }) {
  return (
    <ul className="legend">
      <li><svg width="26" height="8" aria-hidden="true"><path className="key-flag" d="M0 4H26" /></svg>Flagged</li>
      <li><svg width="26" height="8" aria-hidden="true"><path className="key-plain" d="M0 4H26" /></svg>Not flagged, for context</li>
      {roles &&
        (["source", "pass-through", "destination"] as const).map((role) => (
          <li key={role}>
            <svg width="28" height="28" aria-hidden="true"><AccountMark account={{ id: role, role }} x={14} y={14} /></svg>
            {{ source: "Only sends", "pass-through": "Receives and sends", destination: "Only receives" }[role]}
          </li>
        ))}
      {roles && <li>Thicker red line: larger amount</li>}
    </ul>
  );
}

export function MoneyTrail({
  accounts, transactions, selected, focused = false, onSelect, onShowAll, autoplay = false, simple = false,
}: Props) {
  const [view, setView] = useState<"map" | "time">("map");
  const { shown, moving, playing, toggle, seek } = usePlayback(transactions.length, autoplay);
  const path = focused && selected ? journey(transactions, selected) : null;
  const state = (t: Transaction, i: number) => {
    if (i >= shown) return " hidden";
    if (path && !path.has(t.tx_id)) return " pale";
    if (!path) return "";
    return t.tx_id === selected ? " journey selected" : " journey";
  };
  const latest = transactions[shown - 1];
  // Money counts only after it arrives.
  const arrived = moving === null ? shown : shown - 1;
  const total = transactions.reduce((sum, t, i) => (t.flagged && i < arrived ? sum + t.amount_usd : sum), 0);
  const reached = playing && moving === null ? latest?.target : undefined;
  const View = view === "map" ? TrailMap : Timeline;
  return (
    <div className={simple ? "stage simple" : "stage"}>
      <div className="trail" tabIndex={0} role="group" aria-label="Money trail, scrollable">
        <View {...{ accounts, transactions, onSelect, state, moving, reached }} />
      </div>
      <div className="player">
        <button className="play" onClick={toggle}>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d={playing ? "M2 1h3.5v12H2zM8.5 1H12v12H8.5z" : "M2.5 0.8 13 7 2.5 13.2z"} fill="currentColor" />
          </svg>
          {playing ? "Pause" : "Replay"}
        </button>
        <input type="range" min={0} max={transactions.length} value={shown} aria-label="Payments shown"
          aria-valuetext={`${shown} of ${transactions.length} payments`} onChange={(e) => seek(Number(e.target.value))} />
        <span className="player-text">
          <strong>{money(total)}</strong> flagged
          <span className="quiet">{latest ? `${time(latest.time)} UTC` : "Start"}</span>
        </span>
        {focused && onShowAll && <button onClick={onShowAll}>Show all</button>}
        {!simple && (
          <div className="switch" role="group" aria-label="View">
            <button aria-pressed={view === "map"} onClick={() => setView("map")}>Map</button>
            <button aria-pressed={view === "time"} onClick={() => setView("time")}>Timeline</button>
          </div>
        )}
      </div>
      {!simple && <Legend roles={view === "map"} />}
    </div>
  );
}
