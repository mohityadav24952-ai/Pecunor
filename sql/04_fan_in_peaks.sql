-- Busiest receiving day of each account, by number of different senders (ROW_NUMBER picks the peak).
WITH per_day AS (
  SELECT dst AS account, day, count(DISTINCT src) AS senders, count(*) AS transactions
  FROM transactions WHERE is_train AND src <> dst GROUP BY dst, day
),
ranked AS (
  SELECT *, row_number() OVER (PARTITION BY account ORDER BY senders DESC, day) AS n FROM per_day
)
SELECT account, day, senders, transactions FROM ranked WHERE n = 1 ORDER BY senders DESC, account LIMIT 20;
