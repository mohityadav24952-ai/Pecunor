import Link from "next/link";

import { Status } from "@/components/Risk";
import { TrailShape } from "@/components/TrailShape";
import type { Order } from "@/lib/cases";
import { money, riskText, time } from "@/lib/format";
import type { CaseSummary } from "@/lib/types";
import { shapeOf } from "@/lib/words";

const COLUMNS: { order: Order; name: string; className?: string }[] = [
  { order: "amount", name: "Flagged amount", className: "number" },
  { order: "count", name: "Payments", className: "number count-cell" },
  { order: "accounts", name: "Accounts", className: "number account-cell" },
  { order: "risk", name: "Risk", className: "number" },
  { order: "last", name: "Last payment (UTC)", className: "last-cell" },
];

type Props = {
  cases: CaseSummary[];
  order: Order;
  upwards: boolean;
  selected?: string;
  onSort: (order: Order) => void;
  onSelect: (id: string) => void;
};

export function CaseTable({ cases, order, upwards, selected, onSort, onSelect }: Props) {
  return (
    <table className="cases stack">
      <caption className="sr-only">Cases. Use the buttons in the header row to sort.</caption>
      <thead>
        <tr>
          <th scope="col"><span className="sr-only">Money trail</span></th>
          <th scope="col">Case</th>
          {COLUMNS.map((c) => (
            <th key={c.order} scope="col" className={c.className} aria-sort={c.order === order ? (upwards ? "ascending" : "descending") : undefined}>
              <button className="sort" onClick={() => onSort(c.order)}>{c.name}</button>
            </th>
          ))}
          <th scope="col">Status</th>
        </tr>
      </thead>
      <tbody>
        {cases.map((c) => (
          <tr key={c.id} className={c.id === selected ? "selected" : undefined} onClick={() => onSelect(c.id)}>
            <td className="shape-cell"><TrailShape links={c.trail ?? []} width={104} height={52} zoom={0.34} /></td>
            <th scope="row">
              <Link href={`/case?id=${c.id}`} onFocus={() => onSelect(c.id)}>{c.id}</Link>
              <span className="reason">{shapeOf(c.trail ?? []).text}</span>
            </th>
            <td className="number money-cell">{money(c.total_usd)}</td>
            <td className="number count-cell">{c.flagged_count}</td>
            <td className="number account-cell">{c.account_count}</td>
            <td className="number risk-cell" data-label="Risk">{riskText(c.risk)}</td>
            <td className="last-cell" data-label="Last payment"><time dateTime={c.last_time}>{time(c.last_time)}</time></td>
            <td className="status-cell"><Status value={c.status} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
