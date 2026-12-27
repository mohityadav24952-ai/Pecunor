import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { TOUR_CASE, tourSteps } from "@/lib/tour";
import type { CaseDetails, Claim, Draft } from "@/lib/types";
import { shapeText } from "@/lib/words";

const saved = JSON.parse(readFileSync("public/demo/cases.json", "utf8")) as { cases: CaseDetails[] };
const real = saved.cases.find((c) => c.id === TOUR_CASE)!;

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("id=PC-0001"), usePathname: () => "/" }));

const note = {
  id: "rbi-kyc:39", section: "Paragraph 39", title: "Ongoing due diligence", note: "Our short note.",
  document: { title: "RBI Directions", publisher: "Reserve Bank of India", url: "https://www.rbi.org.in/x", version: "2026", accessed: "2026-12-26" },
};
const claims: Claim[] = [
  { section: "what_happened", text: "P3 is large.", payments: ["P3"], documents: [], case_totals: false },
  { section: "next_steps", text: "Compare with the customer.", payments: [], documents: ["rbi-kyc:39"], case_totals: false },
];
const draft: Draft = {
  version: 1, state: "draft", origin: "template", why_template: "No AI model is set up on this server.", model: "", repaired: false,
  created_by: "investigator", created: "2026-12-26T10:00:00+00:00", decided_by: "", decided: "", reason: "", claims, documents: { "rbi-kyc:39": note },
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let drafts: Draft[];
let sent: { url: string; body: string }[];
let answer: (url: string) => Response | undefined;

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api.test");
  vi.resetModules();
  sessionStorage.clear();
  drafts = [];
  sent = [];
  answer = () => undefined;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url === "/demo/cases.json") return json(saved);
    if (url === "/demo/drafts.json") return json({ documents: { "rbi-kyc:39": note }, drafts: { "PC-0001": claims } });
    if (init?.method === "POST") sent.push({ url, body: String(init.body ?? "") });
    const special = answer(url);
    if (special) return special;
    if (url.endsWith("/drafts")) return json({ drafts });
    return json({ ...real, status: "new", notes: [], audit: [], account_count: 8, trail: [] });
  });
});
afterEach(cleanup);

async function open(loggedIn: boolean) {
  if (loggedIn) sessionStorage.setItem("pecunor-token", "abc");
  const { default: Page } = await import("@/app/case/page");
  render(<Page />);
  await screen.findByText("Connected to the live server.");
}

it("shows visitors a labelled example and no buttons to change it", async () => {
  await open(false);
  expect(await screen.findByText("Example draft, nobody has approved it")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Approve|Create draft|Reject|Edit/ })).toBeNull();
});

it("opens citations: a payment in the trail, a document with its source", async () => {
  await open(false);
  fireEvent.click(await screen.findByRole("button", { name: "Show payment P3 in the money trail" }));
  expect(screen.getByRole("heading", { name: "Why payment P3 was flagged" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "RBI, Paragraph 39" }));
  expect(screen.getByRole("link", { name: /official page/ }).getAttribute("href")).toBe(note.document.url);
  expect(screen.getByText(/our short note, not the official text/)).toBeTruthy();
});

it("creates a draft with real progress and then asks for approval", async () => {
  answer = (url) => {
    if (url.endsWith("/drafts") && sent.length === 1 && drafts.length === 0) {
      drafts = [draft];
      return new Response(['{"step":"facts"}', '{"step":"template"}', JSON.stringify({ draft })].join("\n") + "\n");
    }
    if (url.endsWith("/decision")) {
      drafts = [{ ...draft, state: "approved", decided_by: "investigator", decided: draft.created }];
      return json(drafts[0]);
    }
  };
  await open(true);
  fireEvent.click(await screen.findByRole("button", { name: "Create draft report" }));
  expect(await screen.findByText("Draft, needs human approval")).toBeTruthy();
  expect(screen.getByText(/not written by AI. No AI model is set up/)).toBeTruthy();
  fireEvent.click(await screen.findByRole("button", { name: /Approve/ }));
  expect(await screen.findByText(/Approved by investigator/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Print or save as PDF" })).toBeTruthy();
  expect(sent.at(-1)!.body).toContain('"approve"');
});

it("shows which edited statement failed the fact check", async () => {
  drafts = [draft];
  answer = (url) =>
    url.endsWith("/edit")
      ? json({ detail: { message: "The fact check failed. Nothing was saved.", errors: [["Amount 5 USD is not in the cited evidence."], []], missing: [] } }, 422)
      : undefined;
  await open(true);
  fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
  const box = screen.getByLabelText("What happened (P3)");
  fireEvent.change(box, { target: { value: "P3 is 5 USD." } });
  fireEvent.click(screen.getByRole("button", { name: "Check and save" }));
  expect(await screen.findByText("Amount 5 USD is not in the cited evidence.")).toBeTruthy();
  expect(box.getAttribute("aria-invalid")).toBe("true");
});

it("asks for a reason before a rejection", async () => {
  drafts = [draft];
  answer = (url) =>
    url.endsWith("/decision")
      ? json((drafts = [{ ...draft, state: "rejected", decided_by: "investigator", decided: draft.created, reason: "Too short" }])[0])
      : undefined;
  await open(true);
  fireEvent.click(await screen.findByRole("button", { name: /Reject/ }));
  const form = screen.getByLabelText("Why do you reject this draft?").closest("form")!;
  fireEvent.change(within(form).getByRole("textbox"), { target: { value: "Too short" } });
  fireEvent.submit(form);
  expect(await screen.findByText("Rejected by investigator: Too short")).toBeTruthy();
  await waitFor(() => expect(sent.at(-1)?.body).toContain("Too short"));
});

it("tells a tour that agrees with the data", () => {
  const p = real.transactions;
  // The steps name fixed payments, so these facts must stay true if the cases ever change.
  expect(p.map((t) => t.flagged)).toEqual([false, false, true, true, false, true, true, false, true, true, true, true]);
  const splitter = p[6]!.source;
  const middle = p[8]!.target;
  const last = p[6]!.target;
  expect(p.flatMap((t, i) => (t.target === splitter ? [i + 1] : []))).toEqual([5, 8]);
  expect(p.flatMap((t, i) => (t.source === splitter ? [i + 1] : []))).toEqual([7, 9, 10]);
  expect([p[9]!.target, p[10]!.source, p[11]!.source, p[10]!.target, p[11]!.target]).toEqual([middle, middle, middle, last, last]);
  expect(tourSteps(p)[1]!.text).toContain("$3,185");
  expect(tourSteps(p)[1]!.text).toContain("$28,926");
});

it("walks through the tour and can start again", async () => {
  const { default: Page } = await import("@/app/tour/page");
  render(<Page />);
  expect(await screen.findByText("Step 1 of 5")).toBeTruthy();
  for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByRole("link", { name: "Open this case" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Start again" }));
  expect(screen.getByText("Step 1 of 5")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Skip the tour" })).toBeTruthy();
});

it("describes the shape of a case", () => {
  expect(shapeText([["a", "x", true], ["b", "x", true], ["c", "x", true]])).toBe("3 accounts pay into one");
  expect(shapeText([["x", "a", true], ["x", "b", true], ["x", "c", true]])).toBe("One account pays 3 others");
  expect(shapeText([["a", "b", true], ["b", "c", true]])).toBe("Money passes through an account");
  expect(shapeText([["b", "c", true], ["a", "b", true]])).toBe("Separate flagged payments");
  expect(shapeText([["a", "b", true], ["b", "c", false]])).toBe("One flagged payment");
});
