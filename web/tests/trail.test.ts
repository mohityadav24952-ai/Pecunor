import { describe, expect, it } from "vitest";

import { riskText, span } from "@/lib/format";
import { bends, crossings, curve, journey, layoutMap } from "@/lib/trail";
import type { Account, Transaction } from "@/lib/types";

const pay = (source: string, target: string, minute: number): Transaction => ({
  tx_id: `${source}${target}${minute}`,
  time: `2022-09-01T00:${String(minute).padStart(2, "0")}:00Z`,
  source,
  target,
  amount_usd: 1,
  currency: "Euro",
  payment_format: "ACH",
  flagged: true,
  risk: 0.5,
  reasons: [],
});
const accounts = (...ids: string[]): Account[] => ids.map((id) => ({ id, role: "source" }));

describe("money trail layout", () => {
  it("moves money from left to right", () => {
    const { points } = layoutMap(accounts("A", "B", "C"), [pay("B", "C", 2), pay("A", "B", 1)]);
    expect(points.get("A")!.x).toBeLessThan(points.get("B")!.x);
    expect(points.get("B")!.x).toBeLessThan(points.get("C")!.x);
  });

  it("places every account of a loop at its own point", () => {
    const { points } = layoutMap(accounts("A", "B", "C"), [pay("A", "B", 1), pay("B", "C", 2), pay("C", "A", 3)]);
    expect(new Set([...points.values()].map((p) => `${p.x},${p.y}`)).size).toBe(3);
  });

  it("separates repeated payments and draws self transfers", () => {
    const [first, second] = bends([pay("A", "B", 1), pay("A", "B", 2)]);
    expect(first).not.toBe(second);
    expect(curve({ x: 1, y: 1 }, { x: 1, y: 1 }, 0)).not.toContain("NaN");
  });
});

describe("journey of one payment", () => {
  const trail = [pay("A", "B", 1), pay("X", "B", 9), pay("B", "C", 5), pay("C", "D", 7), pay("C", "E", 3)];
  it("follows money only in time order", () => {
    // X paid B too late, and C paid E too early, so both cannot be part of the journey of B to C.
    expect([...journey(trail, "BC5")].sort()).toEqual(["AB1", "BC5", "CD7"]);
  });
  it("stops in a loop", () => {
    expect(journey([pay("A", "B", 1), pay("B", "A", 2), pay("A", "B", 3)], "BA2").size).toBe(3);
  });
});

it("writes a time span in words", () => {
  expect(span("2022-09-01T00:00:00Z", "2022-09-01T00:13:00Z")).toBe("13 minutes");
  expect(span("2022-09-01T00:00:00Z", "2022-09-02T05:00:00Z")).toBe("29 hours");
});

it("never shows a risk of exactly 0% or 100%", () => {
  expect(riskText(0.9999)).toBe("over 99%");
  expect(riskText(0.0001)).toBe("under 1%");
  expect(riskText(0.42)).toBe("42%");
});

it("puts accounts in an order that avoids crossing lines", () => {
  // In the given order, both pairs of the second step would cross.
  const payments = [pay("a", "x", 1), pay("b", "y", 2), pay("y", "p", 3), pay("x", "q", 4)];
  const { points } = layoutMap(accounts("a", "b", "y", "x", "p", "q"), payments);
  expect(crossings(payments, points)).toBe(0);
});
