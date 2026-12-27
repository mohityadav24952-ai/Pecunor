"use client";

import { type ReactNode, useState } from "react";

import { AccountMark, drawMap, drawTimeline } from "@/components/TrailMap";
import { usePlayback } from "@/components/usePlayback";
import { useViewport } from "@/components/Viewport";
import { money, time } from "@/lib/format";
import { journey } from "@/lib/trail";
import type { Account, Transaction } from "@/lib/types";

type Props = {
  accounts: Account[];
  transactions: Transaction[];
  /** The payment that is described beside the map. */
  selected?: string;
  /** Show only the journey of the selected payment. Everything else becomes pale. */
  focused?: boolean;
  /** Show only the payments of this account. */
  account?: string;
  onSelect?: (id: string) => void;
  onAccount?: (id: string) => void;
  onShowAll?: () => void;
  /** The opening screen: only the map, with amounts on the lines. */
  simple?: boolean;
  head?: ReactNode;
  /** The panel beside the map. It gets the number of payments that the replay has shown. */
  side?: (shown: number) => ReactNode;
};

function Legend({ roles }: { roles: boolean }) {
  return (
    <ul className="legend">
      <li><svg width="24" height="8" aria-hidden="true"><path className="key-flag" d="M0 4H24" /></svg>Flagged, thicker for a larger amount</li>
      <li><svg width="24" height="8" aria-hidden="true"><path className="key-plain" d="M0 4H24" /></svg>Not flagged, for context</li>
      {roles &&
        (["source", "pass-through", "destination"] as const).map((role) => (
          <li key={role}>
            <svg width="18" height="18" viewBox="0 0 28 28" aria-hidden="true"><AccountMark account={{ id: role, role }} x={14} y={14} /></svg>
            {{ source: "Only sends", "pass-through": "Receives and sends", destination: "Only receives" }[role]}
          </li>
        ))}
    </ul>
  );
}

export function MoneyTrail({
  accounts, transactions, selected, focused = false, account, onSelect, onAccount, onShowAll, simple = false, head, side,
}: Props) {
  const [mode, setMode] = useState<"map" | "time">("map");
  const { shown, moving, playing, toggle, seek } = usePlayback(transactions.length);
  const path = focused && selected ? journey(transactions, selected) : null;
  const state = (t: Transaction, i: number) => {
    if (i >= shown) return " hidden";
    if (account) return t.source === account || t.target === account ? "" : " pale";
    if (path && !path.has(t.tx_id)) return " pale";
    if (!path) return "";
    return t.tx_id === selected ? " journey selected" : " journey";
  };
  const latest = transactions[shown - 1];
  // Money counts only after it arrives.
  const arrived = moving === null ? shown : shown - 1;
  const total = transactions.reduce((sum, t, i) => (t.flagged && i < arrived ? sum + t.amount_usd : sum), 0);
  const reached = playing && moving === null ? latest?.target : undefined;
  const parts = { accounts, transactions, onSelect, onAccount, account, state, moving, reached };
  const { width, height, label, content } = mode === "map" ? drawMap(parts, simple ? 270 : undefined) : drawTimeline(parts);
  const { drawing, buttons } = useViewport({ width, height, label, tall: simple ? 430 : undefined, className: simple ? "labelled" : "", children: content });
  return (
    <div className={`board${side ? " with-side" : ""}${simple ? " simple" : ""}`}>
      {head && <div className="board-head">{head}</div>}
      <div className="board-main">
        {drawing}
        <div className="player">
          <button className="play" onClick={toggle}>
            <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true">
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
          {(focused || account) && onShowAll && <button onClick={onShowAll}>Show all</button>}
          {!simple && buttons}
          {!simple && (
            <div className="switch" role="group" aria-label="View">
              <button aria-pressed={mode === "map"} onClick={() => setMode("map")}>Map</button>
              <button aria-pressed={mode === "time"} onClick={() => setMode("time")}>Timeline</button>
            </div>
          )}
        </div>
        <Legend roles={mode === "map" && !simple} />
      </div>
      {side?.(shown)}
    </div>
  );
}
