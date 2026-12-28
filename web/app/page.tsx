"use client";

import { Glance } from "@/components/home/Glance";
import { Honest } from "@/components/home/Honest";
import { OnePayment } from "@/components/home/OnePayment";
import { Opening } from "@/components/home/Opening";
import { Patterns } from "@/components/home/Patterns";
import { Review } from "@/components/home/Review";
import { useLive } from "@/components/useLive";
import { useLoad } from "@/components/useLoad";
import { getDemoCase, getDemoCases, getExample, getLiveCases, getResults } from "@/lib/api";

/** Many accounts pay into one, and it passes the money on. The shape is easy to see. */
const EXAMPLE = "PC-0003";

export default function HomePage() {
  const { loaded, error, connection } = useLive("cases", getDemoCases, getLiveCases);
  const { data: example } = useLoad("example", () => getDemoCase(EXAMPLE));
  const { data: report } = useLoad("report", () => getExample(EXAMPLE));
  const { data: results } = useLoad("results", getResults);
  const measured = results && results.data_kind !== "sample" ? results : undefined;
  return (
    <>
      <Opening id={EXAMPLE} example={example} />
      {error && <p className="message error" role="alert">{error} Reload the page to try again.</p>}
      <Glance cases={loaded?.data} connection={connection} />
      {example && <OnePayment example={example} />}
      {measured && <Patterns results={measured} />}
      {report && <Review id={EXAMPLE} claims={report.claims} />}
      {measured && <Honest results={measured} />}
    </>
  );
}
