import type { ReactNode } from "react";

const ICONS = {
  cases: "M3 7.5h18v12H3zM8.5 7.5V4.5h7v3M3 13h18",
  new: "M12 3v18M3 12h18",
  escalated: "M12 20V5M5.5 11.5 12 5l6.5 6.5",
  flag: "M5 21V4M5 4.5h13l-3 4.5 3 4.5H5",
};

export type MetricProps = { label: string; value: ReactNode; note: ReactNode; icon?: keyof typeof ICONS };

/** One measured number with its meaning. Use it inside <dl className="metrics">. */
export function Metric({ label, value, note, icon }: MetricProps) {
  return (
    <div className={icon === "flag" ? "metric flag" : "metric"}>
      <dt>{label}</dt>
      {icon && <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[icon]} /></svg>}
      <dd className="value">{value}</dd>
      <dd className="note">{note}</dd>
    </div>
  );
}
