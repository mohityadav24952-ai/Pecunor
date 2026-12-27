"use client";

import { type FormEvent, useState } from "react";

import type { Connection } from "@/components/useLive";
import { act, addNote, logIn, logOut } from "@/lib/api";
import { time } from "@/lib/format";
import type { CaseDetails } from "@/lib/types";

type Props = {
  item: CaseDetails;
  connection: Connection;
  loggedIn: boolean;
  /** Look again if there is a login. A login can also end because it is too old. */
  onLogin: () => void;
  onChange: (item: CaseDetails) => void;
};

const NEXT: Record<CaseDetails["status"], string> = {
  new: "Read the trail and the reasons. Open the case when you start to work on it.",
  open: "Decide with the evidence. Escalate it if it needs a deeper check. Dismiss it if there is a normal explanation.",
  escalated: "This case was passed on for a deeper check. Reopen it to change that.",
  dismissed: "This case was closed as normal. Reopen it to change that.",
};

const DRAFT_ACTIONS: Record<string, string> = {
  draft: "Report draft", "draft edit": "Report edited", "draft approve": "Report approved", "draft reject": "Report rejected",
};
const auditText = (action: string, detail: string) =>
  DRAFT_ACTIONS[action]
    ? `${DRAFT_ACTIONS[action]}. ${detail}`
    : (detail || action).replace(" -> ", " to ").replace(/^./, (c) => c.toUpperCase());

/** Actions, notes and history of one case. */
export function CaseWork({ item, connection, loggedIn, onLogin, onChange }: Props) {
  const live = connection === "live";
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "This did not work. Try again.");
    }
    onLogin();
    setBusy(false);
  }

  function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(() => logIn(String(form.get("username")), String(form.get("password"))));
  }

  function submitNote(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      onChange(await addNote(item.id, note));
      setNote("");
    });
  }

  const decide = (action: "open" | "escalate" | "dismiss") => run(async () => onChange(await act(item.id, action, "")));

  return (
    <section aria-labelledby="work-title">
      <h2 id="work-title">What to do next</h2>
      <p>{NEXT[item.status]}</p>
      {error && (
        <p className="message error" role="alert">
          {error}
        </p>
      )}
      {!live && (
        <p className="quiet">
          Actions and notes need the live server.{connection === "connecting" && " It is waking up now."}
        </p>
      )}
      {live && !loggedIn && (
        <form onSubmit={submitLogin}>
          <p className="quiet">
            Log in to change this case or add a note.
          </p>
          <div>
            <label htmlFor="username">Username</label>
            <input id="username" name="username" autoComplete="username" required maxLength={50} />
          </div>
          <div>
            <label htmlFor="password">Password</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required maxLength={200} />
          </div>
          <button className="primary" disabled={busy}>
            Log in
          </button>
        </form>
      )}
      {live && loggedIn && (
        <>
          <div className="actions">
            {item.status === "open" ? (
              <>
                <button className="primary" disabled={busy} onClick={() => decide("escalate")}>
                  Escalate
                </button>
                <button disabled={busy} onClick={() => decide("dismiss")}>
                  Dismiss
                </button>
              </>
            ) : (
              <button className="primary" disabled={busy} onClick={() => decide("open")}>
                {item.status === "new" ? "Open case" : "Reopen case"}
              </button>
            )}
            <button
              onClick={() => {
                logOut();
                onLogin();
              }}
            >
              Log out
            </button>
          </div>
          <form onSubmit={submitNote}>
            <div>
              <label htmlFor="note">Note</label>
              <p className="quiet">Everybody who opens this page can read notes.</p>
              <textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} required />
            </div>
            <button disabled={busy || !note.trim()}>Add note</button>
          </form>
        </>
      )}
      {item.notes.length > 0 && (
        <>
          <h3>Notes</h3>
          <ul className="history">
            {item.notes.map((n, i) => (
              <li key={i}>
                {n.text}
                <div className="quiet">
                  {n.author}, {time(n.created)} UTC
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {item.audit.length > 0 && (
        <>
          <h3>Audit log</h3>
          <ul className="history">
            {item.audit.map((a, i) => (
              <li key={i}>
                {auditText(a.action, a.detail)}
                <div className="quiet">
                  {a.actor}, {time(a.created)} UTC
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
