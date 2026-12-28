import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { Opening } from "@/components/home/Opening";
import { tellStory } from "@/lib/story";
import type { CaseDetails, Transaction } from "@/lib/types";

const pay = (n: number, source: string, target: string, amount_usd: number, flagged = true) =>
  ({ tx_id: `t${n}`, time: `2022-09-09T1${n}:00:00Z`, source, target, amount_usd, flagged }) as Transaction;
const item = {
  transactions: [pay(0, "x", "a", 7, false), pay(1, "a", "hub", 100), pay(2, "b", "hub", 300), pay(3, "c", "hub", 200), pay(4, "hub", "z", 450)],
} as CaseDetails;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("tells the story with numbers from the payments", () => {
  const story = tellStory(item)!;
  expect(story.chapters.map((c) => c.show.size)).toEqual([1, 3, 4, 4]);
  expect([...story.chapters[0]!.show]).toEqual(["t2"]); // the largest one
  expect(story.chapters[1]!.text).toBe("3 accounts pay the same account within 2 hours. Together they send $600.");
  expect(story.chapters[2]!.text).toBe("That account sends $450 to 1 other account.");
});

it("tells no story when no account passes money on", () => {
  expect(tellStory({ transactions: item.transactions.slice(0, 3) } as CaseDetails)).toBeNull();
});

const motion = (allowed: boolean) =>
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: allowed && q.includes("no-preference"), addEventListener: () => {}, removeEventListener: () => {} }));

it("starts with the whole picture when motion is reduced, and each step can be chosen", () => {
  motion(false);
  const { container } = render(<Opening id="PC-1" example={item} />);
  expect(container.querySelectorAll(".flow").length).toBe(4);
  expect(screen.getByRole("button", { name: "Play the story" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /One payment/ }));
  expect(container.querySelectorAll(".flow").length).toBe(1);
  expect(screen.getByText(/1 more payment that was not flagged/)).toBeTruthy();
});

it("plays once by itself and can be paused", async () => {
  vi.useFakeTimers();
  motion(true);
  const { act } = await import("react");
  const { container } = render(<Opening id="PC-1" example={item} />);
  const shown = () => container.querySelectorAll(".flow").length;
  expect(shown()).toBe(1);
  act(() => void vi.advanceTimersByTime(4700));
  expect(shown()).toBe(3);
  fireEvent.click(screen.getByRole("button", { name: "Pause" }));
  act(() => void vi.advanceTimersByTime(20000));
  expect(shown()).toBe(3);
});
