import type { Account, Transaction } from "./types";

export type Point = { x: number; y: number };
export type MapLayout = { points: Map<string, Point>; width: number; height: number };
type Link = { source: string; target: string; time?: string };

const COLUMN = 220;
const ROW = 86;
const MARGIN = 62;
const RADIUS = 17; // lines stop here, just outside the account mark
/** Length of an arrow head. Lines stop this much earlier, so a thick line never hides its arrow. */
export const ARROW = 13;
const FULL_SIZE = { radius: RADIUS, arrow: ARROW, lift: 70 };
const LAST_COLUMN = 6;

/**
 * Place accounts in columns, so money moves from left to right.
 * An account moves to the right of everyone who paid it, until it starts to pay others. Loops then point back left.
 */
export function layoutMap(accounts: Pick<Account, "id">[], payments: Link[]): MapLayout {
  const links = [...payments]
    .sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""))
    .filter((t) => t.source !== t.target);
  const column = new Map<string, number>();
  const hasPaid = new Set<string>();
  const wasPaid = new Set<string>();
  for (const { source, target } of links) {
    const from = column.get(source) ?? 0;
    column.set(source, from);
    hasPaid.add(source);
    if (!hasPaid.has(target)) column.set(target, Math.min(Math.max(column.get(target) ?? 0, from + 1), LAST_COLUMN));
    wasPaid.add(target);
  }
  // An account that only sends stands next to its first receiver, not far away on the left.
  for (const id of hasPaid) {
    if (wasPaid.has(id)) continue;
    const next = Math.min(...links.filter((t) => t.source === id).map((t) => column.get(t.target) ?? 1));
    column.set(id, Math.max(next - 1, 0));
  }

  const columns = new Map<number, string[]>();
  for (const { id } of accounts) {
    const c = column.get(id) ?? 0;
    columns.set(c, [...(columns.get(c) ?? []), id]);
  }
  const used = [...columns.keys()].sort((a, b) => a - b);
  const tallest = Math.max(1, ...[...columns.values()].map((c) => c.length));
  const height = MARGIN * 2 + (tallest - 1) * ROW;
  const points = new Map<string, Point>();
  used.forEach((c, position) => {
    // Accounts stand at the average height of the accounts that paid them. This avoids many crossing lines.
    const pull = (id: string) => {
      const ys = links.flatMap((t) => (t.target === id ? [points.get(t.source)?.y ?? height / 2] : []));
      return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : height / 2;
    };
    const ids = [...(columns.get(c) ?? [])].sort((a, b) => pull(a) - pull(b));
    const top = (height - (ids.length - 1) * ROW) / 2;
    ids.forEach((id, i) => points.set(id, { x: MARGIN + position * COLUMN, y: top + i * ROW }));
  });
  return { points, width: MARGIN * 2 + Math.max(0, used.length - 1) * COLUMN, height };
}

/** Smooth line between two accounts. `bend` keeps repeated payments apart from each other. */
export function curve(from: Point, to: Point, bend: number, { radius, arrow, lift } = FULL_SIZE): string {
  if (from.x === to.x && from.y === to.y) {
    return `M ${from.x - 9} ${from.y - 15} c -26 -38 46 -44 24 -9`;
  }
  if (from.x === to.x) {
    // Same column: leave and arrive at the side, because the account label is below the mark.
    const side = from.x + radius;
    return `M ${side} ${from.y} C ${side + 50 + bend} ${from.y}, ${side + 50 + bend} ${to.y}, ${side + arrow} ${to.y}`;
  }
  const way = Math.sign(to.x - from.x);
  const start = from.x + way * radius;
  const end = to.x - way * (radius + arrow);
  const middle = (start + end) / 2;
  // Money that goes back to an earlier account takes a high road, so it is easy to see.
  const rise = way < 0 ? -lift - bend : bend;
  return `M ${start} ${from.y} C ${middle} ${from.y + rise}, ${middle} ${to.y + rise}, ${end} ${to.y}`;
}

/** Repeated payments between the same two accounts get different bends. */
export function bends(payments: Link[]): number[] {
  const seen = new Map<string, number>();
  return payments.map((t) => {
    const key = `${t.source}>${t.target}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return n * 26;
  });
}

/** Flagged lines are 2 to 6 wide, by amount. The square root keeps small payments visible. */
export function widths(transactions: Pick<Transaction, "amount_usd" | "flagged">[]): number[] {
  const most = Math.max(1, ...transactions.map((t) => (t.flagged ? t.amount_usd : 0)));
  return transactions.map((t) => (t.flagged ? 2 + 4 * Math.sqrt(Math.max(t.amount_usd, 0) / most) : 2));
}

/**
 * All payments that can belong to the same journey of money as one payment.
 * Backwards: payments that reached the sender before it. Forwards: payments that left the receiver after it.
 */
export function journey(transactions: Transaction[], id: string): Set<string> {
  const start = transactions.find((t) => t.tx_id === id);
  if (!start) return new Set();
  const found = new Set([id]);
  const walk = (next: (at: Transaction, t: Transaction) => boolean) => {
    const queue = [start];
    const seen = new Set([id]);
    for (let at = queue.pop(); at; at = queue.pop()) {
      for (const t of transactions) {
        if (seen.has(t.tx_id) || !next(at, t)) continue;
        seen.add(t.tx_id);
        found.add(t.tx_id);
        queue.push(t);
      }
    }
  };
  walk((at, t) => t.target === at.source && t.time < at.time);
  walk((at, t) => t.source === at.target && t.time > at.time);
  return found;
}
