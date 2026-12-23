export type Status = "new" | "open" | "escalated" | "dismissed";
export type Reason = { feature: string; text: string; impact: number };
export type Account = { id: string; role: "source" | "pass-through" | "destination" };

export type Transaction = {
  tx_id: string;
  time: string;
  source: string;
  target: string;
  amount_usd: number;
  currency: string;
  payment_format: string;
  flagged: boolean;
  risk: number | null;
  reasons: Reason[];
};

/** Sender, receiver, flagged. In time order. */
export type TrailLink = [source: string, target: string, flagged: boolean];

export type CaseSummary = {
  id: string;
  status: Status;
  risk: number;
  flagged_count: number;
  account_count: number;
  total_usd: number;
  first_time: string;
  last_time: string;
  reasons: Reason[];
  trail: TrailLink[];
};

export type CaseDetails = CaseSummary & {
  accounts: Account[];
  transactions: Transaction[];
  notes: { author: string; text: string; created: string }[];
  audit: { actor: string; action: string; detail: string; created: string }[];
};

export type ModelName = "rules" | "logistic" | "lgbm_tabular" | "lgbm_graph" | "gnn";
export type MeanStd = { mean: number; std: number };

export type ModelResult = Record<
  "pr_auc" | "f1" | "precision" | "recall" | "budget_precision" | "budget_recall" | "ece",
  MeanStd
> & {
  seeds: number;
  pr_curve: [number, number][];
  budget_curve: { alerts_per_day: number; precision: number; recall: number }[];
};

export type Results = {
  dataset: string;
  data_kind: string;
  daily_budget: number;
  served_model: ModelName;
  models: Record<ModelName, ModelResult>;
  bootstrap: {
    values: Record<string, { value: number; ci95: [number, number] }>;
    pattern_transactions: Record<string, number>;
  };
  tail_probe: {
    rows: number;
    laundering_share?: number;
    date_only?: { without_tail: number; with_tail: number };
  };
};
