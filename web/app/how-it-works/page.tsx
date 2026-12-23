import type { Metadata } from "next";

export const metadata: Metadata = { title: "How it works" };

export default function HowItWorksPage() {
  return (
    <>
      <h1>How it works</h1>
      <p>
        Criminals move money through chains of accounts, often owned by paid helpers called money mules. One payment looks
        normal. The path of the money does not. MuleTrace looks at both.
      </p>
      <section>
        <h2>From payments to a case</h2>
        <ol className="steps">
          <li><strong>Clean the data.</strong> Broken rows are set aside, exact copies are removed, and every step is counted in a report.</li>
          <li><strong>Describe each payment.</strong> The amount, currency and type, the recent history of both accounts, and the network around them: how many accounts pay in, how fast money leaves, and whether it returns to where it started.</li>
          <li><strong>Look only at the past.</strong> For a payment at 10:00, the model may use payments up to 09:59. Automatic tests delete the future and check that nothing changes.</li>
          <li><strong>Score the risk.</strong> Five models are compared, from simple rules to a graph neural network. This site uses the better of the two LightGBM models, because it runs on a small free server.</li>
          <li><strong>Build cases.</strong> The highest scores of each day become alerts. Alerts that share an account within 72 hours become one case.</li>
          <li><strong>Ask a person.</strong> An investigator reads the money trail and the reasons, then escalates or dismisses the case. The model never decides.</li>
        </ol>
      </section>
      <section>
        <h2>How to read a case</h2>
        <p>
          In the money trail, red lines are flagged payments. Grey dashed lines are other
          payments of the same accounts, shown for context. Select a line to see why the payment was flagged.
        </p>
        <p>
          Risk is an estimate of the chance that a payment is laundering. The reasons show what raised the score. They are
          not proof, and they do not show cause.
        </p>
      </section>
      <section>
        <h2>Limits</h2>
        <ul className="steps">
          <li>All data is synthetic. Results on real bank data could be very different.</li>
          <li>Most flagged payments can still be normal, because laundering is very rare.</li>
          <li>New laundering methods that are not in the training data can be missed.</li>
          <li>This is a student project. It is not used by a bank and does not claim legal compliance.</li>
        </ul>
      </section>
      <section>
        <h2>Data and credit</h2>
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
