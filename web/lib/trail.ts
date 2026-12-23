import type { Account, Transaction } from "./types";

export type Point = { x: number; y: number };
export type MapLayout = { points: Map<string, Point>; width: number; height: number };

const COLUMN = 190;
const ROW = 74;
const MARGIN = 60;

/**
 * Place accounts in columns, so money moves from left to right.
 * An account sits one column after the first account that paid it. Loops then point back to the left.
 */
export function layoutMap(accounts: Account[], transactions: Transaction[]): MapLayout {
  const column = new Map<string, number>();
  const ordered = [...transactions].sort((a, b) => a.time.localeCompare(b.time));
  for (const t of ordered) {
    if (!column.has(t.source)) column.set(t.source, 0);
    if (!column.has(t.target)) column.set(t.target, Math.min((column.get(t.source) ?? 0) + 1, 6));
  }
  const columns = new Map<number, string[]>();
  for (const { id } of accounts) {
    const c = column.get(id) ?? 0;
    columns.set(c, [...(columns.get(c) ?? []), id]);
  }
  const tallest = Math.max(1, ...[...columns.values()].map((c) => c.length));
  const height = MARGIN * 2 + (tallest - 1) * ROW;
  const points = new Map<string, Point>();
  for (const [c, ids] of columns) {
    const top = (height - (ids.length - 1) * ROW) / 2;
    ids.forEach((id, i) => points.set(id, { x: MARGIN + c * COLUMN, y: top + i * ROW }));
  }
  return { points, width: MARGIN * 2 + Math.max(0, ...columns.keys()) * COLUMN, height };
}

/** Curved line between two accounts. `bend` keeps repeated payments apart from each other. */
export function curve(from: Point, to: Point, bend: number): string {
  if (from.x === to.x && from.y === to.y) {
    return `M ${from.x - 8} ${from.y - 14} c -26 -40 42 -40 16 0`;
  }
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0) {
    // Same column: leave and arrive at the side, because the account label is below the circle.
    const side = from.x + 18;
    return `M ${side} ${from.y} Q ${side + 45 + bend} ${(from.y + to.y) / 2} ${side} ${to.y}`;
  }
  const length = Math.hypot(dx, dy);
  const gap = 19; // stop at the edge of the account circle
  const start = { x: from.x + (dx / length) * gap, y: from.y + (dy / length) * gap };
  const end = { x: to.x - (dx / length) * gap, y: to.y - (dy / length) * gap };
  const middle = { x: (start.x + end.x) / 2 - (dy / length) * bend, y: (start.y + end.y) / 2 + (dx / length) * bend };
  return `M ${start.x} ${start.y} Q ${middle.x} ${middle.y} ${end.x} ${end.y}`;
}

/** Repeated payments between the same two accounts get different bends. */
export function bends(transactions: Transaction[]): number[] {
  const seen = new Map<string, number>();
  return transactions.map((t) => {
    const key = `${t.source}>${t.target}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return 16 + n * 20;
  });
}
