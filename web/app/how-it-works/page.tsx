import type { Metadata } from "next";

import { Pipeline } from "@/components/Pipeline";
import { TrailShape } from "@/components/TrailShape";
import { BRAND } from "@/lib/brand";
import { PATTERNS } from "@/lib/patterns";

export const metadata: Metadata = { title: "How it works" };

export default function HowItWorksPage() {
  return (
    <>
      <div className="band split">
        <div>
        <h1>One payment looks normal. The path of the money does not.</h1>
        <p>
          Criminals move money through chains of accounts, often owned by paid helpers called money mules. {BRAND} looks at
          each payment and at the path around it.
        </p>
        </div>
        <TrailShape links={PATTERNS["SCATTER-GATHER"]!.links} width={440} height={240} zoom={1} />
      </div>
      <section>
        <h2>From payments to a decision</h2>
        <Pipeline />
      </section>
      <section>
        <h2 id="patterns">Eight shapes of laundering</h2>
        <p>The IBM dataset names these patterns. The results page shows how many payments of each one are found.</p>
        <ul className="gallery">
          {Object.values(PATTERNS).map((p) => (
            <li key={p.name}>
              <TrailShape links={p.links} width={150} height={84} />
              <strong>{p.name}</strong>
              <span>{p.text}</span>
            </li>
          ))}
        </ul>
      </section>
      <div className="findings">
      <section>
        <h2>How to read a case</h2>
        <p>
          In the money trail, red lines are flagged payments, and a thicker line is a larger amount. Dashed green lines are other
          payments of the same accounts, shown for context.
          Press Replay to see the payments in order. Select a payment to see why it was flagged and which other payments can belong to the
          same journey. Select an account to see what it received and sent.
        </p>
        <p>
          Risk is an estimate of the chance that a payment is laundering. The reasons show what raised the score. They are
          not proof, and they do not show cause.
        </p>
      </section>
      <section>
        <h2 id="limits">Limits</h2>
        <ul className="bullets">
          <li>All data is synthetic. Results on real bank data could be very different.</li>
          <li>Most flagged payments can still be normal, because laundering is very rare.</li>
          <li>New laundering methods that are not in the training data can be missed.</li>
          <li>This is a student project. It is not used by a bank and does not claim legal compliance.</li>
        </ul>
      </section>
      </div>
      <section>
        <h2 id="credit">Data and credit</h2>
        <p>
          The research data is{" "}
          <a href="https://www.kaggle.com/datasets/ealtman2019/ibm-transactions-for-anti-money-laundering-aml">
            IBM Transactions for Anti Money Laundering
          </a>{" "}
          by Erik Altman, described in <a href="https://arxiv.org/abs/2306.16424">this paper</a>. It is shared under the{" "}
          <a href="https://cdla.dev/sharing-1-0/">Community Data License Agreement, Sharing, 1.0</a>. The source of the
          cases on this site is stated in <a href="/demo/cases.json">the case file</a>.
        </p>
      </section>
    </>
  );
}
