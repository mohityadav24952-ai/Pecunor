import type { Account, Transaction } from "./types";

export type Point = { x: number; y: number };
export type MapLayout = { points: Map<string, Point>; width: number; height: number };
type Link = { source: string; target: string; time?: string };

const COLUMN = 220;
const ROW = 66;
const MARGIN = 62;
const RADIUS = 17; // lines stop here, just outside the account mark
/** Length of an arrow head. Lines stop this much earlier, so a thick line never hides its arrow. */
export const ARROW = 13;
const FULL_SIZE = { radius: RADIUS, arrow: ARROW, lift: 70 };
const LAST_COLUMN = 6;

const ROUNDS = 6;

/** How many pairs of payments cross between the same two columns, and how many accounts a payment inside one column has to pass. */
export function crossings(links: Link[], points: Map<string, Point>): number {
  const lines = links.map((t) => {
    const [a, b] = [points.get(t.source)!, points.get(t.target)!];
    return a.x <= b.x ? [a, b] as const : [b, a] as const;
  });
  let count = 0;
  lines.forEach(([a, b], i) => {
    if (a.x === b.x) for (const p of points.values()) if (p.x === a.x && (p.y - a.y) * (p.y - b.y) < 0) count++;
    for (const [c, d] of lines.slice(i + 1)) if (a.x === c.x && b.x === d.x && (a.y - c.y) * (b.y - d.y) < 0) count++;
  });
  return count;
}

/**
 * Place accounts in columns, so money moves from left to right.
 * An account moves to the right of everyone who paid it, until it starts to pay others. Loops then point back left.
 */
export function layoutMap(accounts: Pick<Account, "id">[], payments: Link[], columnWidth = COLUMN): MapLayout {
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
  let points = new Map<string, Point>();
  const place = (c: number, ids: string[]) => {
    const top = (height - (ids.length - 1) * ROW) / 2;
    ids.forEach((id, i) => points.set(id, { x: MARGIN + used.indexOf(c) * columnWidth, y: top + i * ROW }));
  };
  // Accounts stand at the average height of the accounts they trade with. Going over the columns a few times, from left to right
  // and back, removes many crossing lines. The best picture is kept.
  let best = points;
  let fewest = Infinity;
  for (let round = 0; round < ROUNDS; round++) {
    const back = round % 2 === 1;
    for (const c of back ? [...used].reverse() : used) {
      const ids = columns.get(c) ?? [];
      const pull = new Map(ids.map((id) => {
        const ys = links.flatMap((t) => {
          const other = t.target === id ? t.source : t.source === id ? t.target : "";
          const place = other && points.get(other);
          // In the first round only the columns on the left have a place.
          return place && (round < 1 || (column.get(other)! > c) === back) && column.get(other) !== c ? [place.y] : [];
        });
        return [id, ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : (points.get(id)?.y ?? height / 2)];
      }));
      place(c, [...ids].sort((a, b) => pull.get(a)! - pull.get(b)! || (points.get(a)?.y ?? 0) - (points.get(b)?.y ?? 0)));
    }
    const crossed = crossings(links, points);
    if (crossed < fewest) [best, fewest] = [new Map(points), crossed];
  }
  points = best;
  return { points, width: MARGIN * 2 + Math.max(0, used.length - 1) * columnWidth, height };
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

/** A point on a line made by `curve`, from 0 (sender) to 1 (receiver). */
export function pointOn(d: string, at: number): Point {
  const n = (d.match(/-?[\d.]+/g) ?? []).map(Number);
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0, x2 = 0, y2 = 0, x3 = 0, y3 = 0] = n;
  if (d.includes("c")) return { x: x0 + 9, y: y0 - 40 }; // a loop back to the same account
  const u = 1 - at;
  const mix = (a: number, b: number, c: number, e: number) => u ** 3 * a + 3 * u * u * at * b + 3 * u * at * at * c + at ** 3 * e;
  return { x: mix(x0, x1, x2, x3), y: mix(y0, y1, y2, y3) };
}

type Box = [left: number, top: number, right: number, bottom: number];
const LETTER = 7.6;

/**
 * Where each amount stands, so that no amount covers another amount or an account. Flagged and large payments choose first.
 * An amount without a free place is left out of the result.
 */
export function placeAmounts(items: { id: string; d: string; text: string; at: number; weight: number }[], accounts: Iterable<Point>): Map<string, Point> {
  const taken: Box[] = [...accounts].flatMap(({ x, y }): Box[] => [[x - 13, y - 13, x + 13, y + 13], [x - 28, y + 18, x + 28, y + 33]]);
  const places = new Map<string, Point>();
  for (const { id, d, text, at } of [...items].sort((a, b) => b.weight - a.weight)) {
    const half = (text.length * LETTER) / 2;
    for (const place of [at, 1 - at, 0.5, 0.4, 0.6, 0.2, 0.8]) {
      const point = pointOn(d, place);
      const [x, y] = [point.x, point.y - 7];
      const box: Box = [x - half, y - 11, x + half, y + 3];
      if (taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      taken.push(box);
      places.set(id, { x, y });
      break;
    }
  }
  return places;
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

/** The account that flagged money enters and leaves, if there is one. */
export function middleAccount(payments: Transaction[]): string | undefined {
  const flagged = payments.filter((t) => t.flagged && t.source !== t.target);
  const worth = (id: string) => flagged.reduce((s, t) => (t.source === id || t.target === id ? s + t.amount_usd : s), 0);
  return [...new Set(flagged.map((t) => t.source))]
    .filter((id) => flagged.some((a) => a.target === id && flagged.some((b) => b.source === id && b.time >= a.time)))
    .sort((a, b) => worth(b) - worth(a))[0];
}

export type AccountTotals = { id: string; role: Account["role"]; received: number; sent: number; in: number; out: number; flagged: number };

/** What each account received and sent inside this case. */
export function accountTotals(accounts: Account[], payments: Transaction[]): AccountTotals[] {
  const sum = (list: Transaction[]) => list.reduce((s, t) => s + t.amount_usd, 0);
  return accounts.map(({ id, role }) => {
    const [into, outOf] = [payments.filter((t) => t.target === id), payments.filter((t) => t.source === id)];
    const flagged = payments.filter((t) => t.flagged && (t.source === id || t.target === id)).length;
    return { id, role, received: sum(into), sent: sum(outOf), in: into.length, out: outOf.length, flagged };
  }).sort((a, b) => b.flagged - a.flagged || b.received + b.sent - a.received - a.sent);
}

/** Short account label. The full number is in the tables. */
export const shortId = (id: string) => (id.length > 8 ? `…${id.slice(-6)}` : id);
