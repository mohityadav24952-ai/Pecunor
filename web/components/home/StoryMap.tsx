import type { CSSProperties } from "react";

import { money, plural } from "@/lib/format";
import type { Story } from "@/lib/story";
import { curve, layoutMap, widths } from "@/lib/trail";

const SIZE = { radius: 20, arrow: 11, lift: 70 };
const SIDE = 74; // room for the amounts at both ends
const TOP = 34; // room for the words above the columns

/** The money of one story. Words stand where the detailed map shows account numbers. */
export function StoryMap({ story, at, narrow }: { story: Story; at: number; narrow: boolean }) {
  const { payments, middle, chapters } = story;
  const accounts = [...new Set(payments.flatMap((t) => [t.source, t.target]))].map((id) => ({ id }));
  const { points, width, height } = layoutMap(accounts, payments, narrow ? 165 : 330);
  const lines = widths(payments);
  const show = chapters[at]!.show;
  const before = at > 0 ? chapters[at - 1]!.show : new Set<string>();
  const way = (t: Story["payments"][number]) => curve(points.get(t.source)!, points.get(t.target)!, 0, SIZE);
  const fresh = payments.filter((t) => show.has(t.tx_id) && !before.has(t.tx_id));
  const lit = new Set(payments.flatMap((t) => (show.has(t.tx_id) ? [t.source, t.target] : [])));
  const centre = points.get(middle)!;
  const end = points.get(payments.at(-1)!.target)!;
  const start = points.get(payments[0]!.source)!;
  return (
    <svg className={`story-map${at === chapters.length - 1 ? " whole" : ""}`} viewBox={`${-SIDE} ${-TOP} ${width + SIDE * 2} ${height + TOP}`} role="img"
      aria-label={`${plural(story.into, "account")} pay one account, and it pays ${plural(story.onward, "other account")}.`}>
      <defs>
        <marker id="story-arrow" viewBox="0 0 10 10" refX="0.5" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto">
          <path className="arrow-flag" d="M 0 0.6 L 10 5 L 0 9.4 z" />
        </marker>
      </defs>
      {payments.map((t) => <path key={t.tx_id} className="bed" d={way(t)} />)}
      {payments.map((t, i) => {
        const d = way(t);
        const turn = fresh.indexOf(t);
        return show.has(t.tx_id) && (
          // The key changes with the step, so that new money starts to move again.
          <g key={turn < 0 ? t.tx_id : `${t.tx_id}-${at}`} className={`flow${turn < 0 ? "" : " fresh"}`} style={{ "--turn": Math.max(turn, 0) } as CSSProperties}>
            <path className="line" d={d} pathLength={1} strokeWidth={(lines[i] ?? 2) * 1.25} markerEnd="url(#story-arrow)" />
            <circle className="coin" r="6" style={{ offsetPath: `path("${d}")` } as CSSProperties} />
          </g>
        );
      })}
      {accounts.map(({ id }) => {
        const p = points.get(id)!;
        return id === middle
          ? <g key={id} className="stop on"><circle className="halo" cx={p.x} cy={p.y} r="34" /><circle className="hub" cx={p.x} cy={p.y} r="17" /></g>
          : <g key={id} className={`stop${lit.has(id) ? " on" : ""}`}><circle cx={p.x} cy={p.y} r="9" /></g>;
      })}
      {payments.map((t) => {
        const out = t.source === middle;
        const p = points.get(out ? t.target : t.source)!;
        return show.has(t.tx_id) && (
          <text key={t.tx_id} className="sum" x={p.x + (out ? 20 : -20)} y={p.y + 5} textAnchor={out ? "start" : "end"}>{money(t.amount_usd)}</text>
        );
      })}
      {at > 0 && <text className="group" x={start.x} y="6" textAnchor="middle">{plural(story.into, "sender")}</text>}
      {at > 1 && <text className="group" x={end.x} y={(height - (story.onward - 1) * 66) / 2 - 34} textAnchor="middle">{plural(story.onward, "receiver")}</text>}
      {at > 0 && <text className="group" x={centre.x} y={centre.y - 48} textAnchor="middle">{at > 1 ? "Same account" : "One account"}</text>}
    </svg>
  );
}
