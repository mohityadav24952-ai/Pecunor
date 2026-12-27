import type { CaseDetails, CaseSummary, Claim, Draft, ExampleDrafts, Results } from "./types";

const API = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
const TOKEN_KEY = "pecunor-token";

/** `live` data comes from the server. `demo` data was saved with the dashboard and cannot be changed. */
export type Loaded<T> = { data: T; origin: "live" | "demo" };

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    /** For a refused draft: one list of problems per statement. */
    public problems: { errors: string[][]; missing: string[] } = { errors: [], missing: [] },
  ) {
    super(message);
  }
}

function errorFrom(detail: unknown, status: number): ApiError {
  if (typeof detail === "string") return new ApiError(detail, status);
  if (detail && typeof detail === "object" && "message" in detail) {
    const d = detail as { message: string; errors: string[][]; missing: string[] };
    return new ApiError(d.message, status, { errors: d.errors, missing: d.missing });
  }
  return new ApiError("The server did not accept this request.", status);
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 4000): Promise<T> {
  const response = await fetch(`${API}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { detail?: unknown } | null;
    throw errorFrom(body?.detail, response.status);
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

/** A sleeping server needs up to a minute. Render may answer with an error while it wakes up, so try a few times. */
async function patient<T>(path: string): Promise<T> {
  if (!API) throw new ApiError("No server is set up.", 0);
  for (let left = 4; ; left--) {
    try {
      return await request<T>(path, {}, 40000);
    } catch (error) {
      const final = error instanceof ApiError && error.status > 0 && error.status < 500;
      if (final || left === 0) throw error;
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}

/** Wakes the server up early, also on pages that need no live data. */
export const checkServer = () => patient<unknown>("/api/health");

export const getDemoCases = (): Promise<CaseSummary[]> => demoCases();
export const getLiveCases = async (): Promise<CaseSummary[]> =>
  (await patient<{ cases: CaseSummary[] }>("/api/cases?limit=100")).cases;

export async function getDemoCase(id: string): Promise<CaseDetails> {
  const found = (await demoCases()).find((c) => c.id === id);
  if (!found) throw new ApiError("Case not found.", 404);
  return found;
}
export const getLiveCase = (id: string) => patient<CaseDetails>(`/api/cases/${encodeURIComponent(id)}`);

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

const authorization = () => ({ Authorization: `Bearer ${sessionStorage.getItem(TOKEN_KEY) ?? ""}` });

async function change<T = CaseDetails>(path: string, body: object): Promise<T> {
  try {
    return await request<T>(
      path,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authorization(),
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

const drafts = (id: string) => `/api/cases/${encodeURIComponent(id)}/drafts`;

export const getDrafts = async (id: string) => (await request<{ drafts: Draft[] }>(drafts(id), {}, 20000)).drafts;

/** The saved example that visitors see. It was made from the template, without an AI model. */
export async function getExample(id: string): Promise<Pick<Draft, "claims" | "documents"> | null> {
  const all = (await (await fetch("/demo/drafts.json")).json()) as ExampleDrafts;
  const claims = all.drafts[id];
  return claims ? { claims, documents: all.documents } : null;
}

/** The server sends one line of JSON for each step, and the finished draft in the last line. */
export async function createDraft(id: string, onStep: (step: string) => void): Promise<Draft> {
  const response = await fetch(`${API}${drafts(id)}`, {
    method: "POST", headers: authorization(), signal: AbortSignal.timeout(90000),
  });
  if (!response.ok || !response.body) {
    if (response.status === 401) logOut();
    const body = (await response.json().catch(() => null)) as { detail?: unknown } | null;
    throw errorFrom(body?.detail, response.status);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    rest += decoder.decode(value, { stream: !done });
    const lines = rest.split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines.filter(Boolean)) {
      const message = JSON.parse(line) as { step?: string; draft?: Draft; error?: string };
      if (message.error) throw new ApiError(message.error, 500);
      if (message.step) onStep(message.step);
      if (message.draft) return message.draft;
    }
    if (done) throw new ApiError("The connection ended early. Reload the page to see if the draft was saved.", 500);
  }
}

export const editDraft = (id: string, version: number, claims: Claim[]) =>
  change<Draft>(`${drafts(id)}/${version}/edit`, { claims });

export const decideDraft = (id: string, version: number, decision: "approve" | "reject", reason: string) =>
  change<Draft>(`${drafts(id)}/${version}/decision`, { decision, reason });
