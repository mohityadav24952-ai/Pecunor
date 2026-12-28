import type { Connection } from "@/components/useLive";
import { STATUS_TEXT } from "@/lib/format";
import type { Status as StatusName } from "@/lib/types";

export function Status({ value }: { value: StatusName }) {
  return <span className={`status ${value}`}>{STATUS_TEXT[value]}</span>;
}

const CONNECTION_TEXT: Record<Connection, string> = {
  connecting: "Getting the investigation engine ready. Until it answers, you see saved demo cases.",
  live: "Connected to the live server.",
  offline: "These are saved demo cases. The server did not answer, so they cannot be changed.",
};

/** Says when the page does not show live data. Live data is normal, so then only screen readers hear about it. */
export function SavedNote({ value }: { value: Connection }) {
  return <p className={value === "live" ? "sr-only" : `saved-note ${value}`} role="status">{CONNECTION_TEXT[value]}</p>;
}
