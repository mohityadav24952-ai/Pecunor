"use client";

import Link from "next/link";
import { useState } from "react";

import { Ledger } from "@/components/Ledger";
import { MoneyTrail } from "@/components/MoneyTrail";
import { BRAND } from "@/lib/brand";
import { money, plural, span } from "@/lib/format";
import type { CaseDetails } from "@/lib/types";

/** What the product is, and one real case that can be replayed at once. */
export function Opening({ example }: { example?: CaseDetails }) {
  const [selected, setSelected] = useState<string>();
  const choose = (id: string) => setSelected(id === selected ? undefined : id);
  return (
    <div className="band">
      <div className="intro">
        <div>
          <p className="kind">Anti-money-laundering investigation</p>
          <h1>See how suspicious money moves</h1>
        </div>
        <div>
          <p>
            {BRAND} checks bank payments, groups the suspicious ones into cases and shows the path of the money between accounts. A person
            makes every decision.
          </p>
          <div className="actions">
            <Link className="button primary" href="/cases">Open the cases</Link>
            <Link className="button" href="/tour">Take the tour</Link>
          </div>
        </div>
      </div>
      {example ? (
        <MoneyTrail accounts={example.accounts} transactions={example.transactions} selected={selected} focused={!!selected} simple
          onSelect={choose} onShowAll={() => setSelected(undefined)}
          head={
            <>
              <div>
                <h2>Case {example.id}</h2>
                <p className="quiet">
                  {plural(example.flagged_count, "flagged payment")} worth {money(example.total_usd)} in {span(example.first_time, example.last_time)}
                </p>
              </div>
              <Link href={`/case?id=${example.id}`}>Investigate this case</Link>
            </>
          }
          side={(shown) => <Ledger payments={example.transactions} shown={shown} selected={selected} onSelect={choose} />} />
      ) : (
        <div className="board loading" />
      )}
    </div>
  );
}
