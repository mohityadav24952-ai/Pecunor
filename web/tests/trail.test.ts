import { describe, expect, it } from "vitest";

import { riskText } from "@/lib/format";
import { bends, curve, layoutMap } from "@/lib/trail";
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

it("never shows a risk of exactly 0% or 100%", () => {
  expect(riskText(0.9999)).toBe("over 99%");
  expect(riskText(0.0001)).toBe("under 1%");
  expect(riskText(0.42)).toBe("42%");
});
