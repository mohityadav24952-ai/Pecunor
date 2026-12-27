import type { ModelName, Status } from "./types";

/** Checked for colour blindness on the white background. Red is not used, because it means flagged money. */
export const MODELS: Record<ModelName, { name: string; colour: string }> = {
  rules: { name: "Rules", colour: "var(--series-rules)" },
  logistic: { name: "Logistic Regression", colour: "var(--series-logistic)" },
  lgbm_tabular: { name: "LightGBM, tabular", colour: "var(--series-tabular)" },
  lgbm_graph: { name: "LightGBM, tabular and graph", colour: "var(--series-graph)" },
  gnn: { name: "Graph neural network", colour: "var(--series-gnn)" },
};
export const MODEL_ORDER = Object.keys(MODELS) as ModelName[];

export const STATUS_TEXT: Record<Status, string> = {
  new: "New",
  open: "Open",
  escalated: "Escalated",
  dismissed: "Dismissed",
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export const money = (value: number) => usd.format(value);

const short = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
/** "$79.8M", where there is no room for the full amount. */
export const shortMoney = (value: number) => short.format(value);

export const percent = (value: number, digits = 0) => `${(value * 100).toFixed(digits)}%`;

/** Very high and very low risks are not rounded to 100% or 0%, because the model is never certain. */
export function riskText(risk: number): string {
  if (risk > 0.99) return "over 99%";
  if (risk < 0.01) return "under 1%";
  return percent(risk);
}

export function time(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${day}, ${d.toISOString().slice(11, 16)}`;
}

/** Time between two moments in words: "13 minutes", "29 hours". */
export function span(from: string, to: string): string {
  const minutes = Math.round((Date.parse(to) - Date.parse(from)) / 60000);
  const [n, unit] = minutes < 90 ? [minutes, "minute"] : [Math.round(minutes / 60), "hour"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
