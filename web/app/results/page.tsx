"use client";

import { curves, IntervalChart, LineChart, PatternBars } from "@/components/Charts";
import { Metric } from "@/components/Metric";
import { TrailShape } from "@/components/TrailShape";
import { useLoad } from "@/components/useLoad";
import { getResults } from "@/lib/api";
import { MODEL_ORDER, MODELS, percent } from "@/lib/format";
import { ALONE, IN_GRAPH } from "@/lib/patterns";
import type { MeanStd, Results } from "@/lib/types";
import { WORDS } from "@/lib/words";

const MISSING = "Not measured yet";
const show = (m: MeanStd, seeds: number) => (seeds > 1 ? `${m.mean.toFixed(3)} ± ${m.std.toFixed(3)}` : m.mean.toFixed(3));

function Table({ results }: { results: Results | null }) {
  return (
    <div className="scroll" tabIndex={0} role="group" aria-label="Results table, scrollable">
      <table>
        <thead>
          <tr>
            <th scope="col">Model</th>
            <th scope="col" className="number">PR-AUC</th>
            <th scope="col" className="number">F1</th>
            <th scope="col" className="number">Precision at budget</th>
            <th scope="col" className="number">Recall at budget</th>
          </tr>
        </thead>
        <tbody>
          {MODEL_ORDER.map((name) => {
            const m = results?.models[name];
            return (
              <tr key={name} className={results?.served_model === name ? "served" : undefined}>
                <th scope="row">{MODELS[name].name}{results?.served_model === name && <span className="tag">Used on this site</span>}</th>
                {(["pr_auc", "f1", "budget_precision", "budget_recall"] as const).map((k) => (
                  <td key={k} className="number">{m ? show(m[k], m.seeds) : MISSING}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** What an interval says in words. Zero inside it means that chance can explain the difference. */
const verdict = ([low, high]: [number, number]) => (low > 0 ? "Clear gain" : high < 0 ? "Clear loss" : "No clear difference");

function Overview({ results }: { results: Results }) {
  const m = results.models[results.served_model];
  const seeds = `Mean of ${m.seeds} training seeds`;
  return (
    <section>
      <h2>The model on this site: {MODELS[results.served_model].name}</h2>
      <dl className="metrics">
        <Metric label="PR-AUC" value={m.pr_auc.mean.toFixed(3)} note={`From 0 to 1. ${seeds}`} />
        <Metric label="F1" value={m.f1.mean.toFixed(3)} note="Balance of precision and recall, from 0 to 1" />
        <Metric label="Precision at budget" value={percent(m.budget_precision.mean, 1)} note={`Correct alerts, at ${results.daily_budget} a day`} />
        <Metric label="Recall at budget" value={percent(m.budget_recall.mean, 1)} note={`Laundering found, at ${results.daily_budget} alerts a day`} />
      </dl>
    </section>
  );
}

const QUESTIONS = [
  ["graph_features_gain", "Adding graph features to LightGBM"],
  ["gnn_gain", "Using the graph neural network instead of tabular LightGBM"],
  ["gnn_minus_graph_features", "Graph neural network against LightGBM with graph features"],
] as const;

function Report({ results }: { results: Results }) {
  const { pr, budget } = curves(results);
  const most = Math.max(...budget.flatMap((s) => s.points.map((p) => p[0])));
  const tail = results.tail_probe;
  return (
    <>
      <section>
        <h2>Test results by model</h2>
        <IntervalChart results={results} />
        <Table results={results} />
        <p className="quiet">
          {WORDS.budget} Here it is {results.daily_budget}. Precision is the share of alerts that are correct. Recall is the share of
          laundering that is found. ± is the spread over training seeds.
        </p>
      </section>
      <section>
        <h2>How much does graph information add?</h2>
        <div className="scroll" tabIndex={0} role="group" aria-label="Comparison table, scrollable">
          <table>
            <thead>
              <tr>
                <th scope="col">Change</th>
                <th scope="col" className="number">PR-AUC difference</th>
                <th scope="col" className="number">95% interval</th>
                <th scope="col">Conclusion</th>
              </tr>
            </thead>
            <tbody>
              {QUESTIONS.map(([key, text]) => {
                const d = results.bootstrap.values[`diff/pr_auc/${key}`];
                return (
                  <tr key={key}>
                    <th scope="row">{text}</th>
                    <td className="number">{d ? `${d.value >= 0 ? "+" : "−"}${Math.abs(d.value).toFixed(3)}` : MISSING}</td>
                    <td className="number">{d ? `${d.ci95[0].toFixed(3)} to ${d.ci95[1].toFixed(3)}` : MISSING}</td>
                    <td>{d ? verdict(d.ci95) : MISSING}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="quiet">If an interval includes zero, the data does not show a clear difference.</p>
      </section>
      <section className="chart-grid">
        <LineChart title="Precision and recall" xName="Recall" yName="Precision" series={pr} served={results.served_model} xMax={1} xText={(v) => percent(v)} />
        <LineChart title="Laundering found by team size" xName="Alerts per day" yName="Recall" series={budget} served={results.served_model} xMax={most}
          xText={(v) => Math.round(v).toLocaleString("en-US")} />
      </section>
      <section>
        <h2>Laundering found, by pattern</h2>
        <p>
          A fan-in is many accounts paying one. A cycle is money that returns to its start. <a href="/how-it-works">See all shapes</a>.
        </p>
        <PatternBars results={results} />
      </section>
      {tail.date_only && (
        <section>
          <h2>The date trap</h2>
          <p>
            The data continues for a few days after its main period, and {percent(tail.laundering_share ?? 0)} of those{" "}
            {tail.rows} payments are laundering. A cheat that only looks at the date reaches a PR-AUC of{" "}
            {tail.date_only.with_tail.toFixed(3)} when these days are kept in the test, and {tail.date_only.without_tail.toFixed(3)}{" "}
            when they are removed. All results above are without these days.
          </p>
        </section>
      )}
    </>
  );
}

/** One sentence that answers the research question from the measured difference. */
function Answer({ results }: { results: Results | null }) {
  const gain = results?.bootstrap.values["diff/pr_auc/graph_features_gain"];
  if (!gain) return <p className="answer">Not measured yet. The full training run on Kaggle is not finished, so no number is shown.</p>;
  const [low, high] = gain.ci95;
  const size = `${gain.value >= 0 ? "+" : "−"}${Math.abs(gain.value).toFixed(3)}`;
  const text =
    low > 0 ? "Yes, graph features help" : high < 0 ? "No, graph features make it worse" : "There is no clear difference";
  return <p className="answer">{text}: PR-AUC {size}, 95% interval {low.toFixed(3)} to {high.toFixed(3)}.</p>;
}

/** The result in everyday words. 100 dots stand for 100 alerts. */
function InShort({ results }: { results: Results }) {
  const served = results.models[results.served_model];
  const right = Math.round(served.budget_precision.mean * 100);
  const found = Math.round(served.budget_recall.mean * 100);
  return (
    <>
      <div>
        <h1>Of 100 alerts, about {right} are correct</h1>
        <p>
          About {found}% of all laundering payments are found. This is at {results.daily_budget} alerts a day, on synthetic data. The
          other {100 - right} alerts are normal payments, so a person must check each one.
        </p>
      </div>
      <div className="dots" role="img" aria-label={`${right} of 100 dots are filled.`}>
        {Array.from({ length: 100 }, (_, i) => <span key={i} className={i < right ? "hit" : ""} />)}
      </div>
    </>
  );
}

function Weaknesses({ results }: { results: Results }) {
  const none = results.bootstrap.values[`pattern//${results.served_model}`];
  const count = results.bootstrap.pattern_transactions.NONE;
  return (
    <section>
      <h2>Where the model is weak</h2>
      <ul className="weak">
        <li>
          <strong>It alerts only on ACH payments.</strong> ACH is a common electronic bank transfer. In the test, all alerts of this
          model were ACH. Laundering with cards, cheques or cash is missed.
        </li>
        {none && (
          <li>
            <strong>It misses almost all laundering without a named pattern.</strong> It finds {percent(none.value)} of these{" "}
            {count} payments.
          </li>
        )}
        <li>
          <strong>The data is synthetic.</strong> On real bank data the results could be very different.
        </li>
      </ul>
    </section>
  );
}

export default function ResultsPage() {
  const { data, error } = useLoad("results", getResults);
  const sample = data?.data_kind === "sample";
  return (
    <>
      <div className="band question split">
        {data && !sample ? <InShort results={data} /> : <h1>Model results</h1>}
      </div>
      {error && <p className="message error" role="alert">Results could not be loaded. Reload the page to try again.</p>}
      {!data && !error && <p role="status">Loading results…</p>}
      {data && !sample && <Overview results={data} />}
      {data && !sample && <Weaknesses results={data} />}
      {data && (
        <section className="columns">
          <div>
          <h2>Does graph information help?</h2>
          <Answer results={sample ? null : data} />
          <p>
            Five models are compared, from simple rules to a graph neural network. The test data was opened only once, after all
            settings were fixed. {WORDS.prAuc}
          </p>
          </div>
          <div className="views">
            <figure>
              <TrailShape links={ALONE} width={280} height={56} zoom={1} />
              <figcaption><strong>Tabular model</strong> Sees one payment and the history of its two accounts.</figcaption>
            </figure>
            <figure>
              <TrailShape links={IN_GRAPH} width={280} height={150} zoom={1} />
              <figcaption><strong>Graph model</strong> Sees the same payment with the money around it.</figcaption>
            </figure>
          </div>
        </section>
      )}
      {data && !sample && <Report results={data} />}
      {data && sample && (
        <>
          <section>
            <h2>IBM HI-Small dataset</h2>
            <Table results={null} />
          </section>
          <details>
            <summary>Show the software test on fake sample data</summary>
            <p className="message error">
              These numbers only prove that the code runs. The fake laundering is easy to find on purpose. This is not model performance.
            </p>
            <Report results={data} />
          </details>
        </>
      )}
    </>
  );
}
