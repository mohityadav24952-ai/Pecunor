import { bends, curve, layoutMap } from "@/lib/trail";
import type { TrailLink } from "@/lib/types";

const SMALL = { radius: 0, arrow: 0, lift: 110 };

/** Small picture of how money moves. It is decoration: the text beside it always says the same or more. */
export function TrailShape({ links, width = 108, height = 56, zoom = 0.42 }: {
  links: TrailLink[]; width?: number; height?: number; zoom?: number;
}) {
  const payments = links.map(([source, target, flagged], i) => ({ source, target, flagged, time: String(i).padStart(4, "0") }));
  const accounts = [...new Set(payments.flatMap((p) => [p.source, p.target]))].map((id) => ({ id }));
  const map = layoutMap(accounts, payments);
  const offsets = bends(payments);
  const pad = 26;
  // Marks and lines keep their size on screen, whatever the size of the case is.
  const scale = Math.min(width / (map.width - 2 * pad), height / (map.height - 2 * pad), zoom);
  return (
    <svg className="shape" width={width} height={height} aria-hidden="true"
      viewBox={`${map.width / 2 - width / scale / 2} ${map.height / 2 - height / scale / 2} ${width / scale} ${height / scale}`}>
      {payments.map((p, i) => (
        <path key={i} pathLength={1} d={curve(map.points.get(p.source)!, map.points.get(p.target)!, offsets[i] ?? 0, SMALL)}
          className={p.flagged ? "flagged" : undefined} strokeWidth={(p.flagged ? 1.8 : 1.2) / scale} />
      ))}
      {[...map.points].map(([id, p]) => <circle key={id} cx={p.x} cy={p.y} r={3.2 / scale} />)}
    </svg>
  );
}
