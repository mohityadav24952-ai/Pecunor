import type { CSSProperties } from "react";

import { money, plural } from "@/lib/format";
import type { Story } from "@/lib/story";
import { curve, layoutMap, widths } from "@/lib/trail";

const SIZE = { radius: 22, arrow: 11, lift: 70 };
const SIDE = 74; // room for the amounts at both ends
const TOP = 34; // room for the words above the columns

/** The money of one story. Words stand where the detailed map shows account numbers. Step 0 is the whole picture, then come the chapters. */
export function StoryMap({ id, story, at, narrow, alive }: { id: string; story: Story; at: number; narrow: boolean; alive: boolean }) {
  const { payments, middle, chapters } = story;
  const accounts = [...new Set(payments.flatMap((t) => [t.source, t.target]))].map((a) => ({ id: a }));
  const { points, width, height } = layoutMap(accounts, payments, narrow ? 190 : 300);
  const lines = widths(payments);
  const all = new Set(payments.map((t) => t.tx_id));
  const show = chapters[at - 1]?.show ?? all;
  const before = chapters[at - 2]?.show ?? new Set<string>();
  const last = at === chapters.length;
  const way = (t: Story["payments"][number]) => curve(points.get(t.source)!, points.get(t.target)!, 0, SIZE);
  const visible = payments.filter((t) => show.has(t.tx_id));
  const fresh = visible.filter((t) => !before.has(t.tx_id));
  const lit = new Set(visible.flatMap((t) => [t.source, t.target]));
  const centre = points.get(middle)!;
  const end = points.get(payments.at(-1)!.target)!;
  const start = points.get(payments[0]!.source)!;
  const [incoming, outgoing] = [at !== 1, at === 0 || at > 2];
  return (
    <svg className={`story-map${alive ? " alive" : ""}`} viewBox={`${-SIDE} ${-TOP} ${width + SIDE * 2} ${height + TOP * 1.6}`} role="img"
      style={{ "--count": visible.length } as CSSProperties}
      aria-label={`${plural(story.into, "account")} pay one account, and it pays ${plural(story.onward, "other account")}.`}>
      <defs>
        <marker id="story-arrow" viewBox="0 0 10 10" refX="0.5" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto">
          <path className="arrow-flag" d="M 0 0.6 L 10 5 L 0 9.4 z" />
        </marker>
        <radialGradient id="story-glow">
          <stop offset="0.2" stopColor="var(--accent)" stopOpacity="0.34" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle className="halo" cx={centre.x} cy={centre.y} r="80" />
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
      {visible.map((t, i) => (
        <circle key={`${t.tx_id}-${at}`} className="pulse" r="5.5" style={{ offsetPath: `path("${way(t)}")`, "--turn": i } as CSSProperties} />
      ))}
      {accounts.map((a) => {
        const p = points.get(a.id)!;
        return a.id === middle
          ? <g key={a.id} className="stop on"><circle className="orbit" cx={p.x} cy={p.y} r="19" /><circle className="hub" cx={p.x} cy={p.y} r="10" /></g>
          : <g key={a.id} className={`stop${lit.has(a.id) ? " on" : ""}`}><circle cx={p.x} cy={p.y} r="9" /></g>;
      })}
      {visible.map((t) => {
        const out = t.source === middle;
        const p = points.get(out ? t.target : t.source)!;
        return <text key={t.tx_id} x={p.x + (out ? 20 : -20)} y={p.y + 5} textAnchor={out ? "start" : "end"}>{money(t.amount_usd)}</text>;
      })}
      {incoming && <text className="group" x={start.x} y="6" textAnchor="middle">{plural(story.into, "sender")}</text>}
      {outgoing && <text className="group" x={end.x} y={(height - (story.onward - 1) * 66) / 2 - 34} textAnchor="middle">{plural(story.onward, "receiver")}</text>}
      <text className="group" x={centre.x} y={centre.y - 62} textAnchor="middle">{incoming ? "Connected account" : "Receiver"}</text>
      {incoming && <text x={centre.x} y={centre.y + 74} textAnchor="middle">{money(story.received)} in</text>}
      {outgoing && <text x={centre.x} y={centre.y + 97} textAnchor="middle">{money(story.sent)} out</text>}
      {last && (
        <>
          <rect className="case-frame" x={-SIDE + 2} y={-TOP + 2} width={width + SIDE * 2 - 4} height={height + TOP * 1.6 - 4} rx="10" />
          <text className="case-name" x={width + SIDE - 16} y={-TOP + 26} textAnchor="end">Case {id}</text>
        </>
      )}
    </svg>
  );
}
