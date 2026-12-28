import Link from "next/link";

import { TrailShape } from "@/components/TrailShape";
import { percent } from "@/lib/format";
import { PATTERNS } from "@/lib/patterns";
import type { Results } from "@/lib/types";

/** How much of each named pattern the model of this site finds, from the results file. */
export function Patterns({ results }: { results: Results }) {
  const { values, pattern_transactions: counts } = results.bootstrap;
  const found = (pattern: string) => values[`pattern/${pattern}/${results.served_model}`]?.value;
  const named = Object.keys(PATTERNS).flatMap((key) => {
    const value = found(key);
    return value === undefined ? [] : [{ key, value }];
  }).sort((a, b) => b.value - a.value);
  const none = found("");
  if (!named.length) return null;
  return (
    <section aria-labelledby="patterns-title">
      <h2 id="patterns-title">It finds shapes, and misses what has none</h2>
      <p>
        Laundering often follows a pattern. The number is the share of its payments that the model found in the test, at{" "}
        {results.daily_budget} alerts a day.
      </p>
      <ul className="found">
        {named.map(({ key, value }) => (
          <li key={key}>
            <TrailShape links={PATTERNS[key]!.links} width={96} height={56} zoom={0.36} />
            <strong>{percent(value)}</strong>{PATTERNS[key]!.name}
            <span className="meter" aria-hidden="true"><i style={{ width: percent(value) }} /></span>
          </li>
        ))}
        {none !== undefined && <li className="none"><div className="gap" /><strong>{percent(none)}</strong>No named pattern<span className="meter" aria-hidden="true"><i style={{ width: percent(none) }} /></span></li>}
      </ul>
      <p className="quiet small">
        The {counts.NONE} test payments without a named pattern are the largest weakness. <Link href="/results">See the full results</Link>
      </p>
    </section>
  );
}
