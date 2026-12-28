import type { CSSProperties } from "react";

import { money, time } from "@/lib/format";
import { ARROW, bends, curve, layoutMap, placeAmounts, pointOn, shortId, widths, type Point } from "@/lib/trail";
import type { Account, Transaction } from "@/lib/types";

export type DrawProps = {
  accounts: Account[];
  transactions: Transaction[];
  /** Class names of one payment: hidden, pale, journey, selected. */
  state: (t: Transaction, i: number) => string;
  moving: number | null;
  /** The replay has just brought money to this account. */
  reached?: string;
  account?: string;
  onSelect?: (id: string) => void;
  onAccount?: (id: string) => void;
};
export type Drawing = { width: number; height: number; label: string; content: React.ReactNode };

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

function Edge({ t, d, width, className, moving, onSelect, amountAt }: {
  t: Transaction; d: string; width: number; className: string; moving: boolean; onSelect?: DrawProps["onSelect"];
  /** Where the amount stands when the payment is selected or under the mouse. */
  amountAt?: Point;
}) {
  return (
    <g className={`edge${t.flagged ? " flagged" : ""}${onSelect ? " choice" : ""}${moving ? " moving" : ""}${className}`}
      onClick={onSelect && (() => onSelect(t.tx_id))}>
      <title>{describe(t)}</title>
      <path className="hit" d={d} />
      <path className="line" d={d} pathLength={moving ? 1 : undefined} strokeWidth={width}
        markerEnd={moving ? undefined : `url(#arrow-${t.flagged ? "flag" : "plain"})`} />
      {(moving || className) && <circle className="coin" r={width / 2 + 3.5} style={{ offsetPath: `path("${d}")` } as CSSProperties} />}
      {amountAt && <text className="sum" x={amountAt.x} y={amountAt.y} textAnchor="middle">{money(t.amount_usd)}</text>}
    </g>
  );
}

/** The role of an account is shown by its shape and fill, not only by colour. */
export function AccountMark({ account, x, y }: { account: Account; x: number; y: number }) {
  if (account.role === "pass-through") return <circle className="mark solid" cx={x} cy={y} r="12" />;
  if (account.role === "source") return <circle className="mark" cx={x} cy={y} r="10.5" />;
  return <rect className="mark" x={x - 10} y={y - 10} width="20" height="20" rx="2" />;
}

/** Accounts as marks, payments as arrows from left to right. */
export function drawMap({ accounts, transactions, onSelect, onAccount, account, state, moving, reached }: DrawProps): Drawing {
  const { points, width, height } = layoutMap(accounts, transactions);
  const offsets = bends(transactions);
  const lines = widths(transactions);
  const visible = new Set(transactions.flatMap((t, i) => (/hidden|pale/.test(state(t, i)) ? [] : [t.source, t.target])));
  const chosen = transactions.find((t, i) => /selected/.test(state(t, i)));
  const links = (id: string) => transactions.filter((t) => t.source === id || t.target === id).length;
  const ways = transactions.map((t, i) => curve(points.get(t.source)!, points.get(t.target)!, offsets[i] ?? 0));
  const amounts = placeAmounts(transactions.map((t, i) => ({
    id: t.tx_id, d: ways[i]!, text: money(t.amount_usd), weight: t.amount_usd + (t.flagged ? 1e12 : 0),
    at: links(t.source) > links(t.target) ? 0.7 : 0.3, // near the quieter end, where the lines are apart
  })), points.values());
  return {
    width, height, label: `Map of ${transactions.length} payments between ${accounts.length} accounts.`,
    content: (
      <>
        <Arrows />
        {/* Flagged payments are drawn last, so they are always on top. */}
        {[false, true].map((flagged) =>
          transactions.map((t, i) =>
            t.flagged === flagged ? (
              <Edge key={t.tx_id} t={t} d={ways[i]!} width={lines[i] ?? 2} className={state(t, i)} moving={moving === i} onSelect={onSelect}
                amountAt={amounts.get(t.tx_id) ?? pointOn(ways[i]!, 0.5)} />
            ) : null,
          ),
        )}
        {/* Amounts that always show stand above all lines. */}
        {transactions.map((t, i) => {
          const at = amounts.get(t.tx_id);
          return at && (
            <g key={t.tx_id} className={`edge${t.flagged ? " flagged" : ""}${moving === i ? " moving" : ""}${state(t, i)}`} aria-hidden="true">
              <text className="sum top" x={at.x} y={at.y} textAnchor="middle">{money(t.amount_usd)}</text>
            </g>
          );
        })}
        {accounts.map((a) => {
          const p = points.get(a.id)!;
          return (
            <g key={a.id} className={`account${visible.has(a.id) ? "" : " waiting"}${onAccount ? " choice" : ""}${a.id === account ? " selected" : a.id === chosen?.source || a.id === chosen?.target ? " end" : ""}`}
              onClick={onAccount && (() => onAccount(a.id))}>
              <title>{`${a.id}, ${a.role}`}</title>
              {(a.id === account || a.id === chosen?.source || a.id === chosen?.target) && <circle className="aura" cx={p.x} cy={p.y} r="20" />}
              {a.id === reached && <circle className="ring" cx={p.x} cy={p.y} r="14" />}
              <AccountMark account={a} x={p.x} y={p.y} />
              <text x={p.x} y={p.y + 29} textAnchor="middle">{shortId(a.id)}</text>
            </g>
          );
        })}
      </>
    ),
  };
}

/** Each account has its own line. Lines are ordered by first use, so the money usually steps downwards. */
export function drawTimeline({ accounts, transactions, onSelect, state, moving }: DrawProps): Drawing {
  const order = [...new Set(transactions.flatMap((t) => [t.source, t.target]))];
  const lane = (id: string) => 62 + order.indexOf(id) * 34;
  const x = (i: number) => 124 + i * 62;
  const width = x(transactions.length) + 4;
  const lines = widths(transactions);
  return {
    width, height: 52 + order.length * 34, label: `Payments in time order across ${accounts.length} accounts.`,
    content: (
      <>
        <Arrows />
        {order.map((id) => (
          <g key={id}>
            <title>{id}</title>
            <line className="lane" x1="88" x2={width - 10} y1={lane(id)} y2={lane(id)} />
            <text x="78" y={lane(id) + 5} textAnchor="end">{shortId(id)}</text>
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
      </>
    ),
  };
}
