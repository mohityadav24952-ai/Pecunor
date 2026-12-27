import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { CaseDetails, Results } from "@/lib/types";

const payment = {
  tx_id: "t1", time: "2022-09-09T10:00:00Z", source: "1_A", target: "2_B", amount_usd: 900, currency: "Euro",
  payment_format: "ACH", flagged: true, risk: 0.8, reasons: [{ feature: "x", text: "Sender paid 6 different accounts", impact: 1 }],
};
const demoCase = {
  id: "PC-0001", risk: 0.8, flagged_count: 1, total_usd: 900, first_time: payment.time, last_time: payment.time,
  reasons: payment.reasons, accounts: [{ id: "1_A", role: "source" }, { id: "2_B", role: "destination" }],
  transactions: [payment, { ...payment, tx_id: "t0", flagged: false, risk: null, reasons: [], amount_usd: 850 }],
};
const metric = { mean: 0.987, std: 0.001 };
const model = {
  pr_auc: metric, f1: metric, precision: metric, recall: metric, budget_precision: metric, budget_recall: metric, ece: metric,
  seeds: 3, pr_curve: [[0, 1], [1, 0.5]], budget_curve: [{ alerts_per_day: 10, precision: 1, recall: 0.5 }],
};
const results = {
  data_kind: "sample", daily_budget: 20, served_model: "lgbm_graph",
  models: { rules: model, logistic: model, lgbm_tabular: model, lgbm_graph: model, gnn: model },
  bootstrap: { values: {}, pattern_transactions: {} }, tail_probe: { rows: 0 },
} as unknown as Results;

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("id=PC-0001"), usePathname: () => "/" }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let server: (url: string, init?: RequestInit) => Response;

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api.test");
  vi.resetModules();
  sessionStorage.clear();
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url === "/demo/cases.json") return json({ cases: [demoCase] });
    if (url === "/demo/results.json") return json(results);
    return server(url, init);
  });
});
afterEach(cleanup);

const sleeping = () => {
  throw new TypeError("network error");
};

it("shows demo cases when the server is down", async () => {
  server = sleeping;
  const { default: Page } = await import("@/app/cases/page");
  render(<Page />);
  expect(await screen.findByRole("link", { name: "PC-0001" })).toBeTruthy();
  expect(screen.getByText(/saved demo cases/)).toBeTruthy();
});

it("shows the trail and reasons, and switches off actions in demo mode", async () => {
  server = sleeping;
  const { default: Page } = await import("@/app/case/page");
  render(<Page />);
  expect((await screen.findAllByText("Sender paid 6 different accounts")).length).toBeGreaterThan(0);
  expect(screen.getByText(/need the live server/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Timeline" }));
  expect(screen.getByRole("img", { name: /time order/ })).toBeTruthy();
  fireEvent.change(screen.getByRole("slider"), { target: { value: "1" } });
  expect(document.querySelectorAll(".edge.hidden").length).toBe(1);
});

it("logs in and escalates a case on the live server", async () => {
  let status: CaseDetails["status"] = "open";
  const current = () => ({ ...demoCase, status, account_count: 2, notes: [], audit: [] });
  const sent: string[] = [];
  server = (url, init) => {
    if (url.endsWith("/api/login")) return json({ token: "abc" });
    if (url.endsWith("/actions")) {
      sent.push(new Headers(init?.headers).get("Authorization") ?? "", String(init?.body));
      status = "escalated";
    }
    return json(current());
  };
  const { default: Page } = await import("@/app/case/page");
  render(<Page />);
  fireEvent.change(await screen.findByLabelText("Username"), { target: { value: "investigator" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "pw" } });
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));
  fireEvent.click(await screen.findByRole("button", { name: "Escalate" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Reopen case" })).toBeTruthy());
  expect(sent[0]).toBe("Bearer abc");
  expect(sent[1]).toContain("escalate");
});

it("never presents sample results as model performance", async () => {
  server = sleeping;
  const { default: Page } = await import("@/app/results/page");
  const { container } = render(<Page />);
  expect((await screen.findAllByText("Not measured yet")).length).toBeGreaterThanOrEqual(20);
  const details = container.querySelector("details")!;
  expect(details.open).toBe(false);
  expect(details.textContent).toContain("not model performance");
  const visible = container.cloneNode(true) as HTMLElement;
  visible.querySelector("details")!.remove();
  expect(visible.textContent).not.toContain("0.987");
});

it("finds a case by its account, and offers a way back when nothing matches", async () => {
  server = sleeping;
  const { default: Page } = await import("@/app/cases/page");
  render(<Page />);
  await screen.findByRole("link", { name: "PC-0001" });
  const search = screen.getByLabelText("Search");
  fireEvent.change(search, { target: { value: "2_b" } });
  expect(screen.getByRole("link", { name: "PC-0001" })).toBeTruthy();
  fireEvent.change(search, { target: { value: "no such account" } });
  expect(screen.queryByRole("link", { name: "PC-0001" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Show every case" }));
  expect(screen.getByRole("link", { name: "PC-0001" })).toBeTruthy();
});

it("adds up the overview from the cases", async () => {
  server = sleeping;
  const { default: Page } = await import("@/app/page");
  render(<Page />);
  const value = (label: string) => screen.getByText(label, { selector: ".tally dt" }).parentElement!.querySelector("dd")!.textContent;
  await waitFor(() => expect(value("Cases")).toBe("1"));
  expect([value("New"), value("Escalated"), value("Flagged payments"), value("Flagged amount")]).toEqual(["1", "0", "1", "$900"]);
});

it("sorts cases without changing the list it was given", async () => {
  const { findCases } = await import("@/lib/cases");
  const list = [{ ...demoCase, id: "A", risk: 0.9, total_usd: 5 }, { ...demoCase, id: "B", risk: 0.5, total_usd: 50 }] as unknown as CaseDetails[];
  expect(findCases(list, "", "risk").map((c) => c.id)).toEqual(["A", "B"]);
  expect(findCases(list, "", "amount").map((c) => c.id)).toEqual(["B", "A"]);
  expect(list.map((c) => c.id)).toEqual(["A", "B"]);
});

it("shows only the payments of a selected account, with what it received and sent", async () => {
  server = sleeping;
  const { default: Page } = await import("@/app/case/page");
  render(<Page />);
  fireEvent.click(await screen.findByRole("button", { name: "Accounts" }));
  fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: "2_B" }));
  const panel = screen.getByRole("heading", { name: "2_B" }).parentElement!;
  expect(panel.textContent).toContain("$1,750 in 2 payments");
  expect(panel.textContent).toContain("$0 in 0 payments");
  fireEvent.click(within(panel).getByRole("button", { name: "P1" }));
  expect(screen.getByRole("heading", { name: "Why payment P1 was flagged" })).toBeTruthy();
});

it("zooms the money trail and shows it whole again", async () => {
  server = sleeping;
  const { default: Page } = await import("@/app/case/page");
  render(<Page />);
  const map = await screen.findByRole("img", { name: /Map of 2 payments/ });
  const whole = map.getAttribute("viewBox");
  fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
  expect(map.getAttribute("viewBox")).not.toBe(whole);
  fireEvent.keyDown(map.parentElement!, { key: "0" });
  expect(map.getAttribute("viewBox")).toBe(whole);
});

it("marks the page of a case as part of the cases, and shows no server badge", async () => {
  const { Header } = await import("@/components/Header");
  render(<Header />);
  expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/", "/cases", "/tour", "/results", "/how-it-works"]);
  expect(screen.queryByText(/server/i)).toBeNull();
});

it("changes to night colours and remembers it", async () => {
  const { ThemeButton } = await import("@/components/ThemeButton");
  render(<ThemeButton />);
  const button = screen.getByRole("button", { name: "Night mode", pressed: false });
  fireEvent.click(button);
  expect(button.getAttribute("aria-pressed")).toBe("true");
  expect([document.documentElement.dataset.theme, localStorage.getItem("theme")]).toEqual(["dark", "dark"]);
  fireEvent.click(button);
  expect([document.documentElement.dataset.theme, localStorage.getItem("theme")]).toEqual(["light", "light"]);
});
