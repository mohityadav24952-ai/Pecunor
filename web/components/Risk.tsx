import type { Connection } from "@/components/useLive";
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

const CONNECTION_TEXT: Record<Connection, string> = {
  connecting: "Connecting to the live server. It may need a minute to wake up. Until then you see the saved demo cases.",
  live: "Connected to the live server.",
  offline: "The live server did not answer. These are saved demo cases: you can read everything, but not change it.",
};

/** The line always has the same height, so nothing moves when the server answers. */
export function ConnectionLine({ value }: { value: Connection }) {
  return <p className={`connection ${value}`} role="status">{CONNECTION_TEXT[value]}</p>;
}
