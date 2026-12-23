-- Laundering rate per payment format, training days only, ranked with RANK.
WITH formats AS (
  SELECT payment_format, count(*) AS transactions, sum(is_laundering)::BIGINT AS laundering
  FROM transactions WHERE is_train GROUP BY payment_format
)
SELECT payment_format, transactions, laundering,
       round(100.0 * laundering / transactions, 3) AS laundering_pct,
       rank() OVER (ORDER BY 1.0 * laundering / transactions DESC) AS risk_rank
FROM formats ORDER BY risk_rank;
