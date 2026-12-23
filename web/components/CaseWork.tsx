"use client";

import { type FormEvent, useState } from "react";

import { act, addNote, isLoggedIn, logIn, logOut } from "@/lib/api";
import { time } from "@/lib/format";
import type { CaseDetails } from "@/lib/types";

type Props = { item: CaseDetails; live: boolean; onChange: (item: CaseDetails) => void };

/** Actions, notes and history of one case. */
export function CaseWork({ item, live, onChange }: Props) {
  const [loggedIn, setLoggedIn] = useState(isLoggedIn);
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
    setLoggedIn(isLoggedIn());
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
      <h2 id="work-title">Investigation</h2>
      {error && (
        <p className="message error" role="alert">
          {error}
        </p>
      )}
      {!live && <p className="quiet">Actions and notes need the live server.</p>}
      {live && !loggedIn && (
        <form onSubmit={submitLogin}>
          <p className="quiet" style={{ margin: 0 }}>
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
                setLoggedIn(false);
              }}
            >
              Log out
            </button>
          </div>
          <form onSubmit={submitNote}>
            <div>
              <label htmlFor="note">Note</label>
              <textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} required />
            </div>
            <button disabled={busy || !note.trim()}>Add note</button>
          </form>
        </>
      )}
      {item.notes.length > 0 && (
        <>
          <h2 style={{ marginTop: "1.5rem" }}>Notes</h2>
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
          <h2 style={{ marginTop: "1.5rem" }}>Audit log</h2>
          <ul className="history">
            {item.audit.map((a, i) => (
              <li key={i}>
                {a.detail || a.action}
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
