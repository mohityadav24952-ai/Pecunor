-- Accounts that send money soon after receiving it: the basic mule behaviour.
WITH ledger AS (
  SELECT dst AS account, ts, 'in' AS direction, amount_received AS amount FROM transactions WHERE is_train AND src <> dst
  UNION ALL
  SELECT src, ts, 'out', amount_paid FROM transactions WHERE is_train AND src <> dst
),
ordered AS (
  SELECT account, ts, direction,
         lag(direction) OVER w AS previous_direction,
         date_diff('minute', lag(ts) OVER w, ts) AS minutes_since_previous
  FROM ledger WINDOW w AS (PARTITION BY account ORDER BY ts, direction)
)
SELECT account, count(*) AS quick_forwards, round(avg(minutes_since_previous), 1) AS average_minutes
FROM ordered
WHERE direction = 'out' AND previous_direction = 'in' AND minutes_since_previous <= 360
GROUP BY account ORDER BY quick_forwards DESC, account LIMIT 20;
