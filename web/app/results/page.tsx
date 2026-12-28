"use client";

import type { ReactNode } from "react";

import { curves, Interval, LineChart, PatternBars } from "@/components/Charts";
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
            {results && <th scope="col" className="interval-cell">95% interval</th>}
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
                <td className="number">{m ? show(m.pr_auc, m.seeds) : MISSING}</td>
                {results && <td className="interval-cell"><Interval results={results} name={name} /></td>}
                {(["f1", "budget_precision", "budget_recall"] as const).map((k) => (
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

const signed = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(3)}`;

/** What an interval says in words. Zero inside it means that chance can explain the difference. */
const verdict = ([low, high]: [number, number]) => (low > 0 ? "Clear gain" : high < 0 ? "Clear loss" : "No clear difference");

/** A question with its explanation on the left and its data on the right. */
function Study({ title, text, children }: { title: string; text: ReactNode; children: ReactNode }) {
  return (
    <section className="study">
      <header><h2>{title}</h2>{text}</header>
      <div>{children}</div>
    </section>
  );
}

function Overview({ results }: { results: Results }) {
  const m = results.models[results.served_model];
  const measures = [
    ["PR-AUC", m.pr_auc.mean.toFixed(3), "How well rare cases are found, from 0 to 1"],
    ["F1", m.f1.mean.toFixed(3), "Balance of precision and recall, from 0 to 1"],
    ["Precision", percent(m.budget_precision.mean, 1), `Alerts that are correct, at ${results.daily_budget} a day`],
    ["Recall", percent(m.budget_recall.mean, 1), `Laundering that is found, at ${results.daily_budget} alerts a day`],
  ];
  return (
    <Study title="The model on this site" text={<p>{MODELS[results.served_model].name}. Each number is the mean of {m.seeds} training seeds.</p>}>
      <dl className="measures">
        {measures.map(([name, value, note]) => (
          <div className="measure" key={name}><dt>{name}</dt><dd className="value">{value}</dd><dd className="note">{note}</dd></div>
        ))}
      </dl>
    </Study>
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
      <Study title="Test results by model"
        text={<><p>{WORDS.budget} Here it is {results.daily_budget}.</p><p>± is the spread over training seeds. The bar is the 95% interval of the PR-AUC.</p></>}>
        <Table results={results} />
      </Study>
      <Study title="How much does graph information add?" text={<p>If an interval includes zero, the data does not show a clear difference.</p>}>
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
                    <td className="number">{d ? `${signed(d.ci95[0])} to ${signed(d.ci95[1])}` : MISSING}</td>
                    <td>{d ? verdict(d.ci95) : MISSING}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Study>
      <Study title="More alerts find more, but cost precision"
        text={<><p>Left: of the alerts, how many are correct, for each share of laundering found.</p><p>Right: laundering found when a team checks more alerts each day.</p></>}>
        <div className="charts">
          <LineChart title="Precision and recall" xName="Recall" yName="Precision" series={pr} served={results.served_model} xMax={1} xText={(v) => percent(v)} />
          <LineChart title="Laundering found by team size" xName="Alerts per day" yName="Recall" series={budget} served={results.served_model} xMax={most}
            xText={(v) => Math.round(v).toLocaleString("en-US")} />
        </div>
      </Study>
      <Study title="Laundering found, by pattern"
        text={<><p>A fan-in is many accounts paying one. A cycle is money that returns to its start.</p><p><a href="/how-it-works#patterns">See all shapes</a></p></>}>
        <PatternBars results={results} />
      </Study>
      {tail.date_only && (
        <Study title="The date trap" text={<p>Why the last days of the data are not in the test.</p>}>
          <p>
            The data continues for a few days after its main period, and {percent(tail.laundering_share ?? 0)} of those{" "}
            {tail.rows.toLocaleString("en-US")} payments are laundering. A cheat that only looks at the date reaches a PR-AUC of{" "}
            {tail.date_only.with_tail.toFixed(3)} when these days are kept in the test, and {tail.date_only.without_tail.toFixed(3)}{" "}
            when they are removed. All results above are without these days.
          </p>
        </Study>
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

/** The five models as bars, to see the answer before the tables. */
function Race({ results }: { results: Results }) {
  const best = Math.max(...MODEL_ORDER.map((m) => results.models[m].pr_auc.mean));
  return (
    <figure className="race">
      <figcaption>PR-AUC of each model <span className="quiet">{WORDS.prAuc}</span></figcaption>
      {MODEL_ORDER.map((name) => {
        const { mean } = results.models[name].pr_auc;
        return (
          <div key={name} className={results.served_model === name ? "served-name" : undefined}>
            <span>{MODELS[name].name}{results.served_model === name && <span className="tag">Used on this site</span>}</span>
            <span className="race-bar" aria-hidden="true"><i style={{ width: `${(mean / best) * 100}%`, background: MODELS[name].colour }} /></span>
            <span className="number">{mean.toFixed(3)}</span>
          </div>
        );
      })}
    </figure>
  );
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
          other {100 - right} alerts are normal payments.
        </p>
        <p className="principle">Risk is a signal for investigation, not proof of wrongdoing.</p>
      </div>
      <figure>
        <div className="dots" role="img" aria-label={`${right} of 100 dots are filled.`}>
          {Array.from({ length: 100 }, (_, i) => <span key={i} className={i < right ? "hit" : ""} />)}
        </div>
        <figcaption className="legend"><span><i className="hit" />{right} laundering</span><span><i />{100 - right} normal payments</span></figcaption>
      </figure>
    </>
  );
}

function Weaknesses({ results }: { results: Results }) {
  const none = results.bootstrap.values[`pattern//${results.served_model}`];
  const count = results.bootstrap.pattern_transactions.NONE;
  return (
    <Study title="Where the model is weak" text={<p>Read this before you trust an alert.</p>}>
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
    </Study>
  );
}

export default function ResultsPage() {
  const { data, error } = useLoad("results", getResults);
  const sample = data?.data_kind === "sample";
  return (
    <>
      <div className="band split">
        {data && !sample ? <InShort results={data} /> : <h1>Model results</h1>}
      </div>
      {error && <p className="message error" role="alert">Results could not be loaded. Reload the page to try again.</p>}
      {!data && !error && <p role="status">Loading results…</p>}
      {data && !sample && <Overview results={data} />}
      {data && !sample && <Weaknesses results={data} />}
      {data && (
        <Study title="Does graph information help?"
          text={<>
            <Answer results={sample ? null : data} />
            <p>Five models are compared, from simple rules to a graph neural network. The test data was opened only once, after all settings were fixed.</p>
          </>}>
          <div className="views">
            <figure>
              <TrailShape links={ALONE} width={280} height={150} zoom={1} />
              <figcaption><strong>Tabular model</strong> Sees one payment and the history of its two accounts.</figcaption>
            </figure>
            <figure>
              <TrailShape links={IN_GRAPH} width={280} height={150} zoom={1} />
              <figcaption><strong>Graph model</strong> Sees the same payment with the money around it.</figcaption>
            </figure>
          </div>
          {!sample && <Race results={data} />}
        </Study>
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
