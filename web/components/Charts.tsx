"use client";

import { useState } from "react";

import { TrailShape } from "@/components/TrailShape";
import { MODEL_ORDER, MODELS, percent } from "@/lib/format";
import { PATTERNS } from "@/lib/patterns";
import type { ModelName, Results } from "@/lib/types";

const W = 520;
const H = 330;
const PAD = { left: 52, right: 26, top: 14, bottom: 46 };

type Series = { name: ModelName; points: [number, number][] };
type LineProps = {
  title: string;
  xName: string;
  yName: string;
  series: Series[];
  /** The model that this site uses gets a thicker line. */
  served: ModelName;
  xMax: number;
  xText: (v: number) => string;
};

/** Line chart with a hover readout. The table under the charts has the same information. */
export function LineChart({ title, xName, yName, series, served, xMax, xText }: LineProps) {
  const [at, setAt] = useState<number | null>(null);
  const x = (v: number) => PAD.left + (v / xMax) * (W - PAD.left - PAD.right);
  const y = (v: number) => H - PAD.bottom - v * (H - PAD.top - PAD.bottom);
  const nearest = (s: Series) =>
    at === null || s.points.length === 0
      ? null
      : s.points.reduce((a, b) => (Math.abs(b[0] - at) < Math.abs(a[0] - at) ? b : a));
  return (
    <figure className="chart">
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
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} className="grid" />
            <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end">{percent(v)}</text>
            <text x={x(v * xMax)} y={H - PAD.bottom + 18} textAnchor="middle">{xText(v * xMax)}</text>
          </g>
        ))}
        <text x={(W + PAD.left) / 2} y={H - 8} textAnchor="middle">{xName}</text>
        {at !== null && <line x1={x(at)} x2={x(at)} y1={PAD.top} y2={H - PAD.bottom} className="cursor" />}
        {series.map((s) => (
          <g key={s.name}>
            <polyline points={s.points.map(([a, b]) => `${x(a)},${y(b)}`).join(" ")} fill="none"
              stroke={MODELS[s.name].colour} strokeWidth={s.name === served ? 3 : 1.75} strokeLinejoin="round" />
            {(() => {
              const p = nearest(s);
              return p && <circle cx={x(p[0])} cy={y(p[1])} r="4.5" fill={MODELS[s.name].colour} stroke="var(--surface)" strokeWidth="2" />;
            })()}
          </g>
        ))}
      </svg>
      <ul className="legend">
        {series.map((s) => {
          const p = nearest(s);
          return (
            <li key={s.name} className={s.name === served ? "served-name" : undefined}>
              <span className="swatch" style={{ background: MODELS[s.name].colour }} />
              {MODELS[s.name].name}{p ? `: ${percent(p[1])}` : ""}
            </li>
          );
        })}
      </ul>
      <p className="quiet readout">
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
      <ul className="legend">
        {SHOWN.map((m) => (
          <li key={m}><span className="swatch" style={{ background: MODELS[m].colour }} />{MODELS[m].name}</li>
        ))}
      </ul>
      {Object.entries(counts).map(([pattern, n]) => (
        <div className="pattern" key={pattern}>
          <div className="pattern-name">
            {PATTERNS[pattern] && <TrailShape links={PATTERNS[pattern].links} width={64} height={40} />}
            <div>
              <strong>{PATTERNS[pattern]?.name ?? "No named pattern"}</strong>
              <div className="quiet">{n} payments</div>
            </div>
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

/** PR-AUC of each model with its 95% interval. The table below it has the same values. */
export function IntervalChart({ results }: { results: Results }) {
  const rows = MODEL_ORDER.map((name) => ({ name, ci: results.bootstrap.values[`pr_auc/${name}`]?.ci95 }));
  const top = Math.max(0.05, ...rows.map((r) => Math.max(results.models[r.name].pr_auc.mean, r.ci?.[1] ?? 0)));
  const at = (v: number) => `${Math.min((v / top) * 100, 100)}%`;
  return (
    <div className="intervals" role="img" aria-label="PR-AUC of each model with its 95% interval. The table below has the values.">
      {rows.map(({ name, ci }) => (
        <div className="interval" key={name}>
          <span className={name === results.served_model ? "served-name" : undefined}>{MODELS[name].name}</span>
          <div className="track">
            {ci && <i style={{ left: at(ci[0]), width: `calc(${at(ci[1])} - ${at(ci[0])})`, background: MODELS[name].colour }} />}
            <b style={{ left: at(results.models[name].pr_auc.mean), background: MODELS[name].colour }} />
          </div>
          <span className="number">{results.models[name].pr_auc.mean.toFixed(3)}</span>
        </div>
      ))}
      <p className="quiet">Dot: PR-AUC, mean over training seeds. Bar: 95% interval. Higher is better.</p>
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
