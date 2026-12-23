import { riskText, STATUS_TEXT } from "@/lib/format";
import type { Status as StatusName } from "@/lib/types";

export function Risk({ value }: { value: number }) {
  return (
    <span className="risk">
      <span className="risk-bar" aria-hidden="true">
        <span style={{ width: `${Math.max(value * 100, 2)}%` }} />
      </span>
      {riskText(value)}
    </span>
  );
}

export function Status({ value }: { value: StatusName }) {
  return <span className={`status ${value}`}>{STATUS_TEXT[value]}</span>;
}

export function DemoMessage() {
  return (
    <p className="message" role="status">
      The live server is asleep or not connected, so these are saved demo cases. You can read everything, but changes are
      switched off. A sleeping server needs about a minute: reload the page to try again.
    </p>
  );
}
