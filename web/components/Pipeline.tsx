"use client";

import type { ReactNode } from "react";

import { TrailShape } from "@/components/TrailShape";
import { useLoad } from "@/components/useLoad";
import { getResults } from "@/lib/api";
import { PATTERNS } from "@/lib/patterns";
import type { Results } from "@/lib/types";

const Drawing = ({ children }: { children: ReactNode }) => <svg className="drawing" viewBox="0 0 160 68" preserveAspectRatio="xMinYMid meet" aria-hidden="true">{children}</svg>;
const rows = (d: string) => <path d={d} />;

const STEPS: { title: string; text: string; picture: ReactNode }[] = [
  {
    title: "Transaction data",
    text: "Synthetic bank payments from IBM: time, sender, receiver, amount, currency and payment type.",
    picture: <Drawing>{rows("M2 10H150M2 26H150M2 42H150M2 58H150M46 4V64M98 4V64")}</Drawing>,
  },
  {
    title: "Data cleaning",
    text: "Broken rows are set aside, exact copies are removed, and every step is counted in a report.",
    picture: <Drawing>{rows("M2 10H150M2 58H150")}<path className="lit" d="M2 26H150" /><path strokeDasharray="4 6" d="M2 42H112M124 36l12 12M136 36l-12 12" /></Drawing>,
  },
  {
    title: "Feature engineering",
    text: "The history of both accounts and the network around them. Only the past counts: for a payment at 10:00, payments up to 09:59. Tests delete the future and check that nothing changes.",
    picture: <Drawing>{rows("M2 50H92M14 44v12M34 44v12M58 44v12M80 44v12")}<path className="lit" d="M96 10V62" /><path strokeDasharray="4 6" d="M102 50H152" /></Drawing>,
  },
  {
    title: "Machine learning models",
    text: "Five models are compared, from simple rules to a graph neural network. This site uses the better of the two LightGBM models, because it runs on a small free server.",
    picture: <Drawing>{rows("M8 34 50 12M8 34 50 34M8 34 50 56M50 12 100 23M50 34 100 23M50 34 100 45M50 56 100 45M100 23 148 34M100 45 148 34")}{[[8, 34], [50, 12], [50, 34], [50, 56], [100, 23], [100, 45], [148, 34]].map(([x, y]) => <circle key={`${x}-${y}`} className="lit" cx={x} cy={y} r="4.5" fill="var(--page)" />)}</Drawing>,
  },
  {
    title: "Risk scoring",
    text: "Each payment gets a risk. The highest scores of each day become alerts.",
    picture: <Drawing>{rows("M10 62V48M32 62V52M54 62V40M76 62V50M98 62V44M142 62V52M2 62H152")}<path className="hot" strokeWidth="3" d="M120 62V10" /><path strokeDasharray="4 6" d="M2 24H152" /></Drawing>,
  },
  {
    title: "Case grouping",
    text: "Alerts that share an account within 72 hours become one case.",
    picture: <Drawing><rect className="lit" x="4" y="6" width="104" height="56" rx="8" strokeDasharray="4 6" /><path className="hot" d="M22 20 54 34M22 50 54 34M54 34H90" />{[[22, 20], [22, 50], [54, 34], [90, 34], [134, 18], [146, 50]].map(([x, y]) => <circle key={`${x}-${y}`} className="lit" cx={x} cy={y} r="4.5" fill="var(--page)" />)}</Drawing>,
  },
  {
    title: "Money trail",
    text: "The case is drawn as a map that you can replay. Every flagged payment shows the reasons that raised its risk.",
    picture: <TrailShape links={PATTERNS["SCATTER-GATHER"]!.links} width={160} height={76} />,
  },
  {
    title: "Human investigation",
    text: "A person escalates or dismisses the case. The model never decides. An assistant can draft a report, plain code checks each number, date and id, and the draft counts only after a person approves it.",
    picture: <Drawing><circle className="lit" cx="26" cy="20" r="10" /><path className="lit" d="M8 60c0-14 8-22 18-22s18 8 18 22" />{rows("M70 14H150M70 32H150M70 50H108")}<path className="lit" d="M122 50l8 8 18-18" /></Drawing>,
  },
];

const count = (n: number) => n.toLocaleString("en-US");

/** One measured number for the steps that have one, from the results file. */
function facts(r: Results): Record<string, [string, string]> {
  const { quality: q, case_summary: c } = r;
  return {
    ...(q && {
      "Transaction data": [count(q.raw_rows), `payments between ${count(q.accounts)} accounts`],
      "Data cleaning": [count(q.duplicates_removed), "exact copies removed"],
    }),
    "Machine learning models": [String(Object.keys(r.models).length), "models on the same test"],
    "Risk scoring": [count(r.daily_budget), "alerts for each day"],
    ...(c && { "Case grouping": [count(c.cases), `cases from ${count(c.alerts)} test alerts`] }),
  };
}

/** The eight steps from raw payments to a decision. */
export function Pipeline() {
  const { data } = useLoad("results", getResults);
  const measured = data && data.data_kind !== "sample" ? facts(data) : {};
  return (
    <ol className="pipeline">
      {STEPS.map((s, i) => {
        const fact = measured[s.title];
        return (
          <li key={s.title}>
            <span className="step">{i + 1}</span>
            {s.picture}
            <div><h3>{s.title}</h3><p>{s.text}</p></div>
            {fact && <p className="fact"><strong>{fact[0]}</strong>{fact[1]}</p>}
          </li>
        );
      })}
    </ol>
  );
}
