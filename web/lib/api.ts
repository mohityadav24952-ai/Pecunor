import type { CaseDetails, CaseSummary, Results } from "./types";

const API = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
const TOKEN_KEY = "muletrace-token";

/** `live` data comes from the server. `demo` data was saved with the dashboard and cannot be changed. */
export type Loaded<T> = { data: T; origin: "live" | "demo" };

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 4000): Promise<T> {
  const response = await fetch(`${API}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { detail?: unknown } | null;
    const message = typeof body?.detail === "string" ? body.detail : "The server did not accept this request.";
    throw new ApiError(message, response.status);
  }
  return (await response.json()) as T;
}

type DemoCase = Omit<CaseDetails, "status" | "notes" | "audit" | "account_count" | "trail">;

async function demoCases(): Promise<CaseDetails[]> {
  const response = await fetch("/demo/cases.json");
  const body = (await response.json()) as { cases: DemoCase[] };
  return body.cases.map((c) => ({
    ...c,
    status: "new",
    notes: [],
    audit: [],
    account_count: c.accounts.length,
    trail: c.transactions.map((t) => [t.source, t.target, t.flagged]),
  }));
}

/** Try the server first. If it is asleep, missing or failing, use the saved demo copy. */
async function liveOrDemo<T>(path: string, demo: () => Promise<T>): Promise<Loaded<T>> {
  if (API) {
    try {
      return { data: await request<T>(path), origin: "live" };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) throw error;
    }
  }
  return { data: await demo(), origin: "demo" };
}

export async function getCases(): Promise<Loaded<CaseSummary[]>> {
  const result = await liveOrDemo<{ cases: CaseSummary[] }>("/api/cases?limit=100", async () => ({
    cases: await demoCases(),
  }));
  return { data: result.data.cases, origin: result.origin };
}

export function getCase(id: string): Promise<Loaded<CaseDetails>> {
  return liveOrDemo(`/api/cases/${encodeURIComponent(id)}`, async () => {
    const found = (await demoCases()).find((c) => c.id === id);
    if (!found) throw new ApiError("Case not found.", 404);
    return found;
  });
}

/** Results are fixed files, so the saved copy is always correct and needs no server. */
export async function getResults(): Promise<Results> {
  return (await (await fetch("/demo/results.json")).json()) as Results;
}

export const isLoggedIn = () => typeof window !== "undefined" && !!sessionStorage.getItem(TOKEN_KEY);
export const logOut = () => sessionStorage.removeItem(TOKEN_KEY);

export async function logIn(username: string, password: string): Promise<void> {
  const reply = await request<{ token: string }>(
    "/api/login",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) },
    20000,
  );
  sessionStorage.setItem(TOKEN_KEY, reply.token);
}

async function change(path: string, body: object): Promise<CaseDetails> {
  try {
    return await request<CaseDetails>(
      path,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionStorage.getItem(TOKEN_KEY) ?? ""}`,
        },
        body: JSON.stringify(body),
      },
      20000,
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) logOut();
    throw error;
  }
}

export const act = (id: string, action: "open" | "escalate" | "dismiss", reason: string) =>
  change(`/api/cases/${encodeURIComponent(id)}/actions`, { action, reason });

export const addNote = (id: string, text: string) => change(`/api/cases/${encodeURIComponent(id)}/notes`, { text });
