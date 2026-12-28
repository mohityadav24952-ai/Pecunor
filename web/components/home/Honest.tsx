import Link from "next/link";

import type { Results } from "@/lib/types";

/** One hundred alerts, and how many of them were right. */
export function Honest({ results }: { results: Results }) {
  const served = results.models[results.served_model];
  const right = Math.round(served.budget_precision.mean * 100);
  const found = Math.round(served.budget_recall.mean * 100);
  return (
    <section className="honest" aria-labelledby="honest-title">
      <div>
        <h2 id="honest-title">More than half of the alerts are wrong</h2>
        <p>
          That is normal for a rare crime, and it is why a person checks each case. In the test the model found {found}% of the laundering
          payments, at {results.daily_budget} alerts a day.
        </p>
        <p><Link href="/results">Compare all five models</Link></p>
      </div>
      <div>
        <div className="ticks" role="img" aria-label={`${right} of 100 alerts were laundering.`}>
          {Array.from({ length: 100 }, (_, i) => <span key={i} className={i < right ? "hit" : undefined} />)}
        </div>
        <p className="quiet small">Of 100 alerts, about {right} were laundering (filled) and {100 - right} were normal payments (empty).</p>
      </div>
    </section>
  );
}
