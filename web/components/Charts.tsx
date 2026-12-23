"use client";

import { useState } from "react";

import { MODEL_ORDER, MODELS, percent } from "@/lib/format";
import type { ModelName, Results } from "@/lib/types";

const W = 520;
const H = 330;
const PAD = { left: 52, right: 16, top: 14, bottom: 46 };

type Series = { name: ModelName; points: [number, number][] };
type LineProps = {
  title: string;
  xName: string;
  yName: string;
  series: Series[];
  xMax: number;
  xText: (v: number) => string;
};

/** Line chart with a hover readout. The table under the charts has the same information. */
export function LineChart({ title, xName, yName, series, xMax, xText }: LineProps) {
  const [at, setAt] = useState<number | null>(null);
  const x = (v: number) => PAD.left + (v / xMax) * (W - PAD.left - PAD.right);
  const y = (v: number) => H - PAD.bottom - v * (H - PAD.top - PAD.bottom);
  const nearest = (s: Series) =>
    at === null || s.points.length === 0
      ? null
      : s.points.reduce((a, b) => (Math.abs(b[0] - at) < Math.abs(a[0] - at) ? b : a));
  return (
    <figure className="chart" style={{ margin: 0 }}>
      <figcaption><strong>{title}</strong></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${yName} against ${xName}.`}
        onPointerLeave={() => setAt(null)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const value = (((e.clientX - box.left) / box.width) * W - PAD.left) / (W - PAD.left - PAD.right);
          setAt(Math.min(Math.max(value, 0), 1) * xMax);
        }}>
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="#e3eaec" />
            <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end">{percent(v)}</text>
            <text x={x(v * xMax)} y={H - PAD.bottom + 18} textAnchor="middle">{xText(v * xMax)}</text>
          </g>
        ))}
        <text x={(W + PAD.left) / 2} y={H - 8} textAnchor="middle">{xName}</text>
        {at !== null && <line x1={x(at)} x2={x(at)} y1={PAD.top} y2={H - PAD.bottom} stroke="#7f969f" />}
        {series.map((s) => (
          <g key={s.name}>
            <polyline points={s.points.map(([a, b]) => `${x(a)},${y(b)}`).join(" ")} fill="none"
              stroke={MODELS[s.name].colour} strokeWidth="2" strokeLinejoin="round" />
            {(() => {
              const p = nearest(s);
              return p && <circle cx={x(p[0])} cy={y(p[1])} r="4.5" fill={MODELS[s.name].colour} stroke="#fff" strokeWidth="2" />;
            })()}
          </g>
        ))}
      </svg>
      <ul className="legend">
        {series.map((s) => {
          const p = nearest(s);
          return (
            <li key={s.name}>
              <span className="swatch" style={{ background: MODELS[s.name].colour }} />
              {MODELS[s.name].name}{p ? `: ${percent(p[1])}` : ""}
            </li>
          );
        })}
      </ul>
      <p className="quiet" style={{ margin: "0.4rem 0 0" }}>
        {at === null ? `Vertical axis: ${yName.toLowerCase()}. Point at the chart to read values.` : `At ${xText(at)} ${xName.toLowerCase()}`}
      </p>
    </figure>
  );
}

const SHOWN: ModelName[] = ["lgbm_tabular", "lgbm_graph", "gnn"];

export function PatternBars({ results }: { results: Results }) {
  const { values, pattern_transactions: counts } = results.bootstrap;
  return (
    <div className="chart">
      <ul className="legend" style={{ margin: "0 0 0.8rem" }}>
        {SHOWN.map((m) => (
          <li key={m}><span className="swatch" style={{ background: MODELS[m].colour }} />{MODELS[m].name}</li>
        ))}
      </ul>
      {Object.entries(counts).map(([pattern, n]) => (
        <div className="pattern" key={pattern}>
          <div>
            <strong>{pattern === "NONE" ? "No named pattern" : pattern.charAt(0) + pattern.slice(1).toLowerCase()}</strong>
            <div className="quiet">{n} payments</div>
          </div>
          <div className="bars">
            {SHOWN.map((m) => {
              const entry = values[`pattern/${pattern === "NONE" ? "" : pattern}/${m}`];
              if (!entry) return null;
              const [low, high] = entry.ci95;
              const label = `${MODELS[m].name}: ${percent(entry.value)}, 95% interval ${percent(low)} to ${percent(high)}`;
              return (
                <div className="bar" key={m} title={label}>
                  <i style={{ width: percent(entry.value, 1), background: MODELS[m].colour }} />
                  <span className="number"><span className="sr-only">{MODELS[m].name} </span>{percent(entry.value)}</span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export function curves(results: Results): { pr: Series[]; budget: Series[] } {
  return {
    pr: MODEL_ORDER.map((name) => ({ name, points: results.models[name].pr_curve })),
    budget: MODEL_ORDER.map((name) => ({
      name,
      points: results.models[name].budget_curve.map((b): [number, number] => [b.alerts_per_day, b.recall]),
    })),
  };
}
