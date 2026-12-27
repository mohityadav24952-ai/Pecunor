import Link from "next/link";

import type { Claim } from "@/lib/types";

const CITED = 4;

/** What a person does with a case, beside a part of its saved example report. */
export function Review({ id, claims }: { id: string; claims: Claim[] }) {
  const part = ["what_happened", "money_trail", "limits"].flatMap((s) => claims.filter((c) => c.section === s).slice(0, s === "what_happened" ? 3 : 1));
  return (
    <section className="review" aria-labelledby="review-title">
      <div>
        <h2 id="review-title">From a flag to a decision</h2>
        <ol className="todo">
          <li><span><strong>Open the case.</strong> Start with the highest risk, or search for an account.</span></li>
          <li><span><strong>Follow one payment.</strong> The map keeps only the payments that can belong to the same journey.</span></li>
          <li><span><strong>Check an account.</strong> See what it received, what it sent, and with whom.</span></li>
          <li><span><strong>Read the draft report.</strong> Plain code compares each number, date and account in it with the payments.</span></li>
          <li><span><strong>Decide.</strong> Escalate or dismiss the case. The model cannot do this.</span></li>
        </ol>
        <Link className="button" href={`/case?id=${id}`}>Try it with case {id}</Link>
      </div>
      <figure>
        <blockquote className="excerpt">
          <h3>Report on case {id}</h3>
          {part.map((c) => (
            <p key={c.text}>
              {c.text}{" "}
              <span className="cite-text">
                {c.payments.length ? c.payments.slice(0, CITED).join(", ") + (c.payments.length > CITED ? ` and ${c.payments.length - CITED} more` : "") : "Case totals"}
              </span>
            </p>
          ))}
        </blockquote>
        <figcaption className="quiet small">Part of the saved example report. It was made from a template, without AI.</figcaption>
      </figure>
    </section>
  );
}
