import type { TrailLink } from "./types";

const pay = (...pairs: string[]): TrailLink[] => pairs.map((p) => [p.charAt(0), p.charAt(1), true]);

/** The same payment alone, and with the payments around it. */
export const ALONE = pay("DE");
export const IN_GRAPH = pay("AD", "BD", "CD", "DE", "DF", "DG");

/** A small picture of each kind of case, for the filters. */
export const KIND_LINKS: Record<string, TrailLink[]> = { in: pay("AD", "BD", "CD"), out: pay("AB", "AC", "AD"), through: pay("AB", "BC"), other: pay("AB", "CD") };

/** Small example of each of the 8 patterns that the IBM Patterns file names. */
export const PATTERNS: Record<string, { name: string; text: string; links: TrailLink[] }> = {
  "FAN-OUT": { name: "Fan-out", text: "One account pays many.", links: pay("AB", "AC", "AD") },
  "FAN-IN": { name: "Fan-in", text: "Many accounts pay one.", links: pay("AD", "BD", "CD") },
  "GATHER-SCATTER": { name: "Gather-scatter", text: "One account collects money, then sends it to many.", links: pay("AM", "BM", "CM", "MD", "ME", "MF") },
  "SCATTER-GATHER": { name: "Scatter-gather", text: "Money splits, then meets again in one account.", links: pay("AB", "AC", "AD", "BE", "CE", "DE") },
  CYCLE: { name: "Cycle", text: "Money returns to the account where it started.", links: pay("AB", "BC", "CA") },
  BIPARTITE: { name: "Bipartite", text: "A group of accounts pays another group.", links: pay("AD", "AE", "BD", "BE", "CE", "CD") },
  STACK: { name: "Stack", text: "Two groups in a row add an extra layer.", links: pay("AC", "AD", "BC", "BD", "CE", "DE", "DF", "CF") },
  RANDOM: { name: "Random", text: "A chain with no special shape.", links: pay("AB", "BC", "CD") },
};
