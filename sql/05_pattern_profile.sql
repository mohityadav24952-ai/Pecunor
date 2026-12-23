-- Size, length and value of each labelled laundering pattern, training days only.
WITH attempts AS (
  SELECT p.pattern, p.attempt_id, count(*) AS transactions,
         date_diff('hour', min(t.ts), max(t.ts)) AS hours
  FROM patterns p JOIN transactions t USING (tx_id)
  WHERE t.is_train GROUP BY p.pattern, p.attempt_id
)
SELECT pattern, count(*) AS attempts, sum(transactions)::BIGINT AS transactions,
       round(avg(transactions), 1) AS average_size, median(hours) AS median_hours
FROM attempts GROUP BY pattern ORDER BY transactions DESC, pattern;
