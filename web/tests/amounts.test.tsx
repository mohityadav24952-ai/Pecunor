import { render } from "@testing-library/react";
import { expect, it } from "vitest";

import { drawMap } from "@/components/TrailMap";
import type { CaseDetails } from "@/lib/types";
import demo from "@/public/demo/cases.json";

const cases = (demo.cases as unknown as CaseDetails[]).filter((c) => c.transactions.length <= 16);

let shown = 0;

// One test for each case, so a slow computer does not reach the time limit of a single test.
it.each(cases.map((c) => [c.id, c] as const))("never puts one amount over another in %s", (_, c) => {
  const { container, unmount } = render(<svg>{drawMap({ accounts: c.accounts, transactions: c.transactions, state: () => "", moving: null }).content}</svg>);
  const boxes = [...container.querySelectorAll(".flagged .sum.top")].map((e) => {
    const [x, y, half] = [Number(e.getAttribute("x")), Number(e.getAttribute("y")), (e.textContent!.length * 7.5) / 2];
    return { left: x - half, right: x + half, y };
  });
  shown += boxes.length;
  const covered = boxes.filter((a, i) => boxes.slice(i + 1).some((b) => a.left < b.right && a.right > b.left && Math.abs(a.y - b.y) < 13));
  expect(covered).toEqual([]);
  unmount();
});

it("finds a place for nearly every flagged amount", () => {
  const flagged = cases.reduce((n, c) => n + c.transactions.filter((t) => t.flagged).length, 0);
  expect(flagged).toBeGreaterThan(0);
  expect(shown / flagged).toBeGreaterThan(0.95);
});
