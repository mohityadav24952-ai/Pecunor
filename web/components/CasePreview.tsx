import Link from "next/link";

import { TrailShape } from "@/components/TrailShape";
import { money, riskText, span, time } from "@/lib/format";
import type { CaseSummary } from "@/lib/types";
import { shapeOf } from "@/lib/words";

/** The selected case beside the table, to decide if it is worth opening. */
export function CasePreview({ item }: { item: CaseSummary }) {
  return (
    <aside className="preview" aria-label={`Preview of case ${item.id}`}>
      <div className="board"><TrailShape links={item.trail ?? []} width={270} height={170} zoom={0.55} /></div>
      <div>
        <h2>{item.id}</h2>
        <p className="quiet">{shapeOf(item.trail ?? []).text}</p>
        <dl className="pairs">
          <div><dt>Flagged</dt><dd>{money(item.total_usd)}</dd></div>
          <div><dt>Payments</dt><dd>{item.flagged_count} flagged</dd></div>
          <div><dt>Accounts</dt><dd>{item.account_count}</dd></div>
          <div><dt>Within</dt><dd>{span(item.first_time, item.last_time)}</dd></div>
          <div><dt>Last (UTC)</dt><dd>{time(item.last_time)}</dd></div>
          <div><dt>Highest risk</dt><dd>{riskText(item.risk)}</dd></div>
        </dl>
        <p className="quiet small">Main reasons</p>
        <ul>{item.reasons.slice(0, 3).map((r) => <li key={r.feature}>{r.text}</li>)}</ul>
        <Link className="button primary" href={`/case?id=${item.id}`}>Open case</Link>
      </div>
    </aside>
  );
}
