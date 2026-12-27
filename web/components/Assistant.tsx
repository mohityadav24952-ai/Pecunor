"use client";

import { Fragment, useEffect, useRef, useState } from "react";

import type { Connection } from "@/components/useLive";
import { useLoad } from "@/components/useLoad";
import { ApiError, createDraft, decideDraft, editDraft, getDrafts, getExample } from "@/lib/api";
import { plural, time } from "@/lib/format";
import type { CaseDetails, Claim, DocumentNote, Draft, Section } from "@/lib/types";

const SECTIONS: [Section, string][] = [
  ["what_happened", "What happened"],
  ["money_trail", "Money trail"],
  ["why_flagged", "Why it was flagged"],
  ["next_steps", "What to check next"],
  ["limits", "Limits of this report"],
];
const STEPS: Record<string, string> = {
  facts: "Collect the facts of the case",
  documents: "Search the official documents",
  write: "Write the draft",
  check: "Check the numbers, dates and ids",
  repair: "Repair the wrong statements",
  template: "Fill the template",
};
const FEW = 6;
const NO_PROBLEMS: string[][] = [];

function DocumentSource({ note, onClose }: { note: DocumentNote; onClose: () => void }) {
  return (
    <span className="source">
      <strong>{note.document.title}</strong>
      <span>{note.section}: {note.title}</span>
      <span>{note.note}</span>
      <span className="quiet">
        This is our short note, not the official text. Version: {note.document.version}. Opened on {note.document.accessed}.
      </span>
      <span className="source-links">
        <a href={note.document.url} target="_blank" rel="noreferrer">Open the official page (new tab)</a>
        <button className="link" onClick={onClose}>Close</button>
      </span>
    </span>
  );
}

function Statement({ claim, documents, onPayment }: {
  claim: Claim; documents: Record<string, DocumentNote>; onPayment: (number: string) => void;
}) {
  const [open, setOpen] = useState("");
  const [all, setAll] = useState(false);
  const shown = all ? claim.payments : claim.payments.slice(0, FEW);
  const note = documents[open];
  return (
    <li>
      {claim.text}{" "}
      <span className="cites">
        {shown.map((p) => (
          <button key={p} className="cite" onClick={() => onPayment(p)} aria-label={`Show payment ${p} in the money trail`}>{p}</button>
        ))}
        {claim.payments.length > shown.length && (
          <button className="cite" onClick={() => setAll(true)} aria-label={`Show all ${claim.payments.length} cited payments`}>
            +{claim.payments.length - shown.length}
          </button>
        )}
        {claim.documents.map((d) => {
          const doc = documents[d];
          return doc && (
            <button key={d} className="cite doc" aria-expanded={open === d} onClick={() => setOpen(open === d ? "" : d)}>
              {doc.document.publisher.startsWith("Reserve") ? "RBI" : "FIU-IND"}, {doc.section}
            </button>
          );
        })}
        {claim.case_totals && <span className="cite-text">Case totals</span>}
      </span>
      {note && <DocumentSource note={note} onClose={() => setOpen("")} />}
    </li>
  );
}

function Report({ claims, documents, onPayment }: {
  claims: Claim[]; documents: Record<string, DocumentNote>; onPayment: (number: string) => void;
}) {
  return (
    <div className="report-text">
      {SECTIONS.map(([key, title]) => {
        const mine = claims.filter((c) => c.section === key);
        return mine.length > 0 && (
          <Fragment key={key}>
            <h3>{title}</h3>
            <ul>{mine.map((c, i) => <Statement key={i} claim={c} documents={documents} onPayment={onPayment} />)}</ul>
          </Fragment>
        );
      })}
    </div>
  );
}

function Progress({ steps }: { steps: string[] }) {
  return (
    <ol className="progress" role="status" aria-label="Progress of the draft">
      {steps.map((s, i) => {
        const done = i < steps.length - 1;
        return <li key={i} className={done ? "done" : "now"}>{STEPS[s] ?? s}<span className="sr-only">{done ? ", done" : ", working"}</span></li>;
      })}
    </ol>
  );
}

/** Edit the sentences. The server checks every fact again before it saves a new version. */
function Editor({ draft, problems, busy, onSave, onCancel }: {
  draft: Draft; problems: string[][]; busy: boolean; onSave: (claims: Claim[]) => void; onCancel: () => void;
}) {
  const [claims, setClaims] = useState(draft.claims);
  const [checked, setChecked] = useState(claims);
  const form = useRef<HTMLFormElement>(null);
  // Go to the first statement that the checker refused.
  useEffect(() => {
    if (problems.length) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [problems]);
  return (
    <form ref={form} onSubmit={(e) => { e.preventDefault(); setChecked(claims); onSave(claims); }}>
      <p className="quiet">Change or remove statements. Numbers, dates and ids must still agree with the cited payments.</p>
      {claims.map((c, i) => {
        // Problems belong to the text that was sent. They disappear when the text changes.
        const wrong = checked[i] === c ? (problems[i] ?? []) : [];
        const id = `claim-${i}`;
        return (
          <div key={i} className="edit-row">
            <label htmlFor={id}>{SECTIONS.find(([key]) => key === c.section)?.[1]}{c.payments.length > 0 && ` (${c.payments.join(", ")})`}</label>
            <textarea id={id} value={c.text} maxLength={600} required aria-invalid={wrong.length > 0} aria-describedby={wrong.length ? `${id}-e` : undefined}
              onChange={(e) => setClaims(claims.map((o, k) => (k === i ? { ...o, text: e.target.value } : o)))} />
            {wrong.length > 0 && <p id={`${id}-e`} className="problem">{wrong.join(" ")}</p>}
            <button type="button" className="link" onClick={() => { setClaims(claims.filter((_, k) => k !== i)); setChecked([]); }}>Remove this statement</button>
          </div>
        );
      })}
      <div className="actions">
        <button className="primary" disabled={busy}>Check and save</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function stateText(d: Draft): string {
  if (d.state === "approved") return `Approved by ${d.decided_by} on ${time(d.decided)} UTC`;
  if (d.state === "rejected") return `Rejected by ${d.decided_by}: ${d.reason}`;
  return "Draft, needs human approval";
}

function originText(d: Draft): string {
  if (d.origin === "edited") return `Edited by ${d.created_by}. Numbers, dates and ids were checked again.`;
  if (d.origin === "model")
    return `Written by the AI model ${d.model}. ${d.repaired ? "The first draft had wrong facts. They were repaired once. " : ""}Code checked the numbers, dates and ids.`;
  return `Template report, not written by AI. ${d.why_template}`;
}

const ORIGINS = { model: "AI draft", template: "Template, no AI", edited: "Edited by a person" };

type Props = {
  item: CaseDetails;
  connection: Connection;
  loggedIn: boolean;
  onPayment: (txId: string) => void;
  /** Something was saved, so the audit log has a new line. */
  onSaved: () => void;
  onLogin: () => void;
};

export function Assistant({ item, connection, loggedIn, onPayment, onSaved, onLogin }: Props) {
  const live = connection === "live";
  const [version, setVersion] = useState(0);
  const saved = useLoad(live ? `drafts-${item.id}-${version}` : "", async () => (live ? getDrafts(item.id) : []));
  const example = useLoad(`example-${item.id}`, () => getExample(item.id));
  const [steps, setSteps] = useState<string[] | null>(null);
  const [mode, setMode] = useState<"read" | "edit" | "reject">("read");
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<Draft | null>(null);
  // Keep the newest draft on screen while the list is loaded again.
  const draft = saved.data?.[0] ?? last;
  const pick = (number: string) => {
    const payment = item.transactions[Number(number.slice(1)) - 1];
    if (payment) onPayment(payment.tx_id);
  };

  async function run(work: () => Promise<Draft>) {
    setBusy(true);
    setError(null);
    try {
      setLast(await work());
      setMode("read");
      setVersion((v) => v + 1);
      onSaved();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("This did not work. Check the connection and try again.", 0));
    }
    onLogin();
    setSteps(null);
    setBusy(false);
  }
  const create = () => {
    setSteps(["facts"]);
    void run(() => createDraft(item.id, (s) => setSteps((old) => (old?.at(-1) === s ? old : [...(old ?? []), s]))));
  };

  // The browser takes the title as the name of the PDF file.
  useEffect(() => {
    if (draft) document.title = `Pecunor report ${item.id}`;
  }, [draft, item.id]);

  const canWork = live && loggedIn;
  return (
    <section aria-labelledby="report-title" className="report" id="report">
      <h2 id="report-title">Report</h2>
      <p className="no-print">
        The assistant collects the facts of this case, searches official documents and writes a draft. Code compares every number,
        date and id with the data. A person approves it or not.
      </p>
      {error && <div className="message error" role="alert">{error.message}{error.problems.missing.map((m) => <p key={m}>{m}</p>)}</div>}
      {canWork && !steps && mode === "read" && (!draft || draft.state === "rejected") && (
        <p><button className="primary" disabled={busy} onClick={create}>Create draft report</button></p>
      )}
      {canWork && !draft && !steps && (
        <p className="quiet">If an AI model is set up, the facts and notes of this case are sent to Groq, a company outside this site.</p>
      )}
      {steps && <Progress steps={steps} />}

      {draft && !steps && (
        <article className={`paper ${draft.state}`}>
          <header>
            <p className="stamp">{stateText(draft)}</p><span className="origin">{ORIGINS[draft.origin]}</span>
            <p className="quiet">Case {item.id}, version {draft.version}, {time(draft.created)} UTC. {originText(draft)}</p>
          </header>
          {mode === "edit" ? (
            <Editor key={draft.version} draft={draft} problems={error?.problems.errors ?? NO_PROBLEMS} busy={busy} onCancel={() => { setMode("read"); setError(null); }}
              onSave={(claims) => void run(() => editDraft(item.id, draft.version, claims))} />
          ) : (
            <Report claims={draft.claims} documents={draft.documents} onPayment={pick} />
          )}
          {mode !== "edit" && (
            <p className="checked">
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 10.5 8 15l8.5-10" /></svg>
              <span><strong>{plural(draft.claims.length, "statement")} passed the fact check</strong> The check compares numbers, dates and ids. It cannot judge if a
              sentence has the right meaning, so please read it.</span>
            </p>
          )}
          <div className="print-only">
            <h3>Sources</h3>
            <ul>{Object.values(draft.documents).map((d) => <li key={d.id}>{d.document.title}, {d.section}. {d.document.version}. {d.document.url}</li>)}</ul>
            <p>All accounts and payments are synthetic. P1 is the first payment of the case in time order.</p>
          </div>
          {canWork && draft.state === "draft" && mode === "read" && (
            <div className="actions no-print">
              <button className="primary" disabled={busy} onClick={() => void run(() => decideDraft(item.id, draft.version, "approve", ""))}>
                <span aria-hidden="true">✓</span> Approve
              </button>
              <button disabled={busy} onClick={() => setMode("edit")}>Edit</button>
              <button className="danger" disabled={busy} onClick={() => setMode("reject")}><span aria-hidden="true">✕</span> Reject</button>
            </div>
          )}
          {canWork && mode === "reject" && (
            <form className="no-print" onSubmit={(e) => {
              e.preventDefault();
              const reason = String(new FormData(e.currentTarget).get("reason"));
              void run(() => decideDraft(item.id, draft.version, "reject", reason));
            }}>
              <div>
                <label htmlFor="reason">Why do you reject this draft?</label>
                <input id="reason" name="reason" required maxLength={150} autoFocus />
              </div>
              <div className="actions">
                <button className="danger" disabled={busy}>Reject draft</button>
                <button type="button" onClick={() => setMode("read")}>Cancel</button>
              </div>
            </form>
          )}
          {draft.state === "approved" && mode === "read" && (
            <div className="actions no-print">
              <button className="primary" onClick={() => window.print()}>Print or save as PDF</button>
              {canWork && <button onClick={() => setMode("edit")}>Edit</button>}
            </div>
          )}
          {live && !loggedIn && <p className="quiet no-print">Log in to approve, edit or reject this report.</p>}
        </article>
      )}

      {!draft && !steps && !canWork && example.data && (
        <article className="paper example">
          <header>
            <p className="stamp">Example draft, nobody has approved it</p><span className="origin">{ORIGINS.template}</span>
            <p className="quiet">
              Made from the template, without AI, and saved with this site. {live ? "Log in to create a real draft." : "A real draft needs the live server and a login."}
            </p>
          </header>
          <Report claims={example.data.claims} documents={example.data.documents} onPayment={pick} />
        </article>
      )}
    </section>
  );
}
