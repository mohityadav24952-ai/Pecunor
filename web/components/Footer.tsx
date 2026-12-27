import Link from "next/link";

import { BRAND } from "@/lib/brand";

export function Footer() {
  return (
    <footer className="footer">
      <div className="wide">
        <p>
          {BRAND} is a student project. It is not used by a bank and does not claim legal compliance. A person makes every decision about
          a case.
        </p>
        <p>
          Payments come from the synthetic dataset{" "}
          <a href="https://www.kaggle.com/datasets/ealtman2019/ibm-transactions-for-anti-money-laundering-aml">IBM Transactions for Anti Money Laundering</a>.
          Licence and credit are on the page <Link href="/how-it-works#credit">How it works</Link>.
        </p>
        <ul>
          <li><a href="https://github.com/mohityadav24952-ai/Pecunor">Source code</a></li>
          <li><Link href="/how-it-works#limits">Limits</Link></li>
        </ul>
      </div>
    </footer>
  );
}
