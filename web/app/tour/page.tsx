"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { type DrawProps, drawMap } from "@/components/TrailMap";
import { useLoad } from "@/components/useLoad";
import { useViewport } from "@/components/Viewport";
import { getDemoCase } from "@/lib/api";
import { TOUR_CASE, tourSteps } from "@/lib/tour";
import type { Transaction } from "@/lib/types";

function TourMap({ labelled, ...parts }: DrawProps & { labelled: boolean }) {
  const { content, ...size } = drawMap(parts);
  return useViewport({ ...size, className: labelled ? "labelled" : "", children: content }).drawing;
}

export default function TourPage() {
  const { data, error } = useLoad("tour", () => getDemoCase(TOUR_CASE));
  const [at, setAt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  // After a step change the new title gets the focus, so that a screen reader reads it.
  useEffect(() => {
    if (moved.current) heading.current?.focus({ preventScroll: true });
  }, [at]);
  const go = (to: number) => {
    moved.current = true;
    setAt(to);
  };

  const steps = data ? tourSteps(data.transactions) : [];
  const step = steps[at];
  const last = at === steps.length - 1;
  const all = step?.show.length === data?.transactions.length;
  const state = (_: Transaction, i: number) => (!step?.show.includes(i + 1) ? " pale" : all ? "" : " journey");
  return (
    <div className="band tour">
      <div className="tour-top">
        <div><h1>Follow the money in one case</h1><p className="quiet">Five short steps. The map shows only what each step is about.</p></div>
        <Link href="/cases">Skip the tour</Link>
      </div>
      {error && <p className="message error" role="alert">The tour could not be loaded. Reload the page to try again.</p>}
      <div className="board with-side">
        <div className="board-main">
          {data && step && <TourMap key={at} accounts={data.accounts} transactions={data.transactions} state={state} moving={null} labelled={!all} />}
        </div>
        {step && (
          <div className="board-side">
            <p className="quiet small">Step {at + 1} of {steps.length}</p>
            <ol className="guide">
              {steps.map((s, i) => (
                <li key={s.title} className={i < at ? "past" : i === at ? "now" : undefined}>
                  {i === at
                    ? <><h2 ref={heading} tabIndex={-1}>{s.title}</h2><p>{s.text}</p></>
                    : <button onClick={() => go(i)}>{s.title}</button>}
                </li>
              ))}
            </ol>
            <div className="actions">
              {last
                ? <Link className="button primary" href={`/case?id=${TOUR_CASE}`}>Open this case</Link>
                : <button className="primary" onClick={() => go(at + 1)}>Next</button>}
              {at > 0 && <button onClick={() => go(at - 1)}>Back</button>}
              {last && <button onClick={() => go(0)}>Start again</button>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
