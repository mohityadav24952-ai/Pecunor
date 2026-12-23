-- Daily volume, laundering rate and change from the day before (window function LAG).
WITH daily AS (
  SELECT day, count(*) AS transactions, sum(is_laundering)::BIGINT AS laundering
  FROM transactions GROUP BY day
)
SELECT day, transactions, laundering,
       round(100.0 * laundering / transactions, 3) AS laundering_pct,
       transactions - lag(transactions) OVER (ORDER BY day) AS change_from_previous_day
FROM daily ORDER BY day;
