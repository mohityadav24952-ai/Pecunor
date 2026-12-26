"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { TrailMap } from "@/components/MoneyTrail";
import { useLoad } from "@/components/useLoad";
import { getDemoCase } from "@/lib/api";
import { TOUR_CASE, tourSteps } from "@/lib/tour";
import type { Transaction } from "@/lib/types";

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
        <h1>Follow the money in one case</h1>
        <Link href="/">Skip the tour</Link>
      </div>
      {error && <p className="message error" role="alert">The tour could not be loaded. Reload the page to try again.</p>}
      <div className="tour-body">
        <div className="trail" tabIndex={0} role="group" aria-label="Money trail, scrollable">
          {data && step && <TrailMap key={at} accounts={data.accounts} transactions={data.transactions} state={state} moving={null} />}
        </div>
        {step && (
          <div className="tour-step">
            <p className="quiet">Step {at + 1} of {steps.length}</p>
            <h2 ref={heading} tabIndex={-1}>{step.title}</h2>
            <p>{step.text}</p>
            <div className="actions">
              {last
                ? <Link className="button primary" href={`/case?id=${TOUR_CASE}`}>Open this case</Link>
                : <button className="primary" onClick={() => go(at + 1)}>Next</button>}
              {at > 0 && <button onClick={() => go(at - 1)}>Back</button>}
              {last && <button onClick={() => go(0)}>Start again</button>}
            </div>
            <p className="tour-dots" aria-hidden="true">{steps.map((s, i) => <span key={s.title} className={i <= at ? "on" : ""} />)}</p>
          </div>
        )}
      </div>
    </div>
  );
}
