"use client";

import { type ReactNode, useState } from "react";

import { CasePreview } from "@/components/CasePreview";
import { CaseTable } from "@/components/CaseTable";
import { SavedNote } from "@/components/Risk";
import { TrailShape } from "@/components/TrailShape";
import { useLive } from "@/components/useLive";
import { getDemoCases, getLiveCases } from "@/lib/api";
import { findCases, type Order, ORDERS } from "@/lib/cases";
import { plural, STATUS_TEXT } from "@/lib/format";
import { KIND_LINKS } from "@/lib/patterns";
import type { Status } from "@/lib/types";
import { type Kind, KINDS, shapeOf, WORDS } from "@/lib/words";

const PAGE = 15;
const STATUSES = Object.entries(STATUS_TEXT) as [Status, string][];
const SHAPES = Object.entries(KINDS) as [Kind, string][];

function Options<T extends string>({ title, all, options, value, count, picture, onChange }: {
  title: string; all: string; options: [T, string][]; value: T | "all"; count: (v: T | "all") => number;
  picture?: (v: T | "all") => ReactNode; onChange: (v: T | "all") => void;
}) {
  return (
    <fieldset className={picture ? "kinds" : "states"}>
      <legend>{title}</legend>
      {([["all", all], ...options] as [T | "all", string][]).map(([key, name]) => (
        <button key={key} className="option" aria-pressed={value === key} onClick={() => onChange(key)}>{picture?.(key)}{name} <span>{count(key)}</span></button>
      ))}
    </fieldset>
  );
}

function LoadingRows() {
  return (
    <div className="bones">
      <p className="sr-only" role="status">Loading cases…</p>
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} aria-hidden="true"><span className="bone" /><span className="bone" /><span className="bone" /><span className="bone" /></div>
      ))}
    </div>
  );
}

export default function CasesPage() {
  const { loaded, error, connection } = useLive("cases", getDemoCases, getLiveCases);
  const [status, setStatus] = useState<Status | "all">("all");
  const [shape, setShape] = useState<Kind | "all">("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ order: Order; upwards: boolean }>({ order: "risk", upwards: false });
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState("");
  const [open, setOpen] = useState(false);
  const active = Number(status !== "all") + Number(shape !== "all");

  const found = findCases(loaded?.data ?? [], search, sort.order, sort.upwards);
  const hasStatus = (s: Status | "all") => (c: (typeof found)[number]) => s === "all" || c.status === s;
  const hasShape = (k: Kind | "all") => (c: (typeof found)[number]) => k === "all" || shapeOf(c.trail ?? []).kind === k;
  const matching = found.filter(hasStatus(status)).filter(hasShape(shape));
  const shown = matching.slice(page * PAGE, (page + 1) * PAGE);
  const preview = shown.find((c) => c.id === selected) ?? shown[0];
  /** Every change of the list starts again at the first page. */
  const change = (set: () => void) => { set(); setPage(0); };
  const sortBy = (order: Order) => change(() => setSort((s) => ({ order, upwards: s.order === order && !s.upwards })));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Cases</h1>
          <p>Flagged payments that share accounts are one case. {WORDS.risk}</p>
        </div>
        <SavedNote value={connection} />
      </div>
      {error && <p className="message error" role="alert">{error} Reload the page to try again.</p>}
      <div className={`filters${open ? " open" : ""}`}>
        <div className="search">
          <label htmlFor="search">Search</label>
          <input id="search" type="search" value={search} placeholder="Case or account" onChange={(e) => change(() => setSearch(e.target.value))} />
        </div>
        <button className="more" aria-expanded={open} onClick={() => setOpen(!open)}>Filters{active > 0 && ` (${active})`}</button>
        <Options title="Status" all="All" options={STATUSES} value={status} onChange={(v) => change(() => setStatus(v))}
          count={(s) => found.filter(hasShape(shape)).filter(hasStatus(s)).length} />
        <div className="order">
          <label htmlFor="order">Sort by</label>
          <select id="order" value={sort.order} onChange={(e) => change(() => setSort({ order: e.target.value as Order, upwards: false }))}>
            {Object.entries(ORDERS).map(([key, o]) => <option key={key} value={key}>{o.name}</option>)}
          </select>
        </div>
        <Options title="Shape of the money" all="Any shape" options={SHAPES} value={shape} onChange={(v) => change(() => setShape(v))}
          count={(k) => found.filter(hasStatus(status)).filter(hasShape(k)).length}
          picture={(k) => k !== "all" && <TrailShape links={KIND_LINKS[k]!} width={44} height={30} zoom={0.2} />} />
      </div>
      <div className="workspace">
        <div>
          <div className="scroll">
            {shown.length > 0 && (
              <CaseTable cases={shown} order={sort.order} upwards={sort.upwards} selected={preview?.id} onSort={sortBy} onSelect={setSelected} />
            )}
            {!loaded && !error && <LoadingRows />}
            {loaded && !matching.length && (
              <div className="empty">
                <h2>No case matches</h2>
                <p className="quiet">No case has this status, this shape and this search text.</p>
                <button onClick={() => change(() => { setStatus("all"); setShape("all"); setSearch(""); })}>Show every case</button>
              </div>
            )}
          </div>
          {loaded && matching.length > 0 && (
            <div className="pages">
              <p role="status">{page * PAGE + 1} to {page * PAGE + shown.length} of {plural(matching.length, "case")}</p>
              {matching.length > PAGE && (
                <div>
                  <button disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
                  <button disabled={(page + 1) * PAGE >= matching.length} onClick={() => setPage(page + 1)}>Next</button>
                </div>
              )}
            </div>
          )}
        </div>
        {preview && <CasePreview item={preview} />}
      </div>
    </>
  );
}
