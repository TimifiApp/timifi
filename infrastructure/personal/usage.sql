-- Operator-only summary. No prompts, titles, email addresses or credentials.
-- A request may include several model calls. Cached and reasoning tokens
-- are already included in input and output, respectively.
WITH accounts AS (
    SELECT 'owner' AS account
    UNION SELECT account FROM personal_google
    UNION SELECT account FROM personal_usage
)
SELECT a.account,
       COUNT(u.id) AS calls,
       COUNT(DISTINCT u.request_id) AS linked_requests,
       COUNT(u.id) - COUNT(u.request_id) AS unlinked_calls,
       COUNT(u.id) - COUNT(u.input_tokens) AS unmeasured_calls,
       COALESCE(SUM(u.input_tokens), 0) AS measured_input,
       COALESCE(SUM(u.output_tokens), 0) AS measured_output,
       COALESCE(SUM(u.input_tokens + u.output_tokens), 0) AS measured_tokens,
       COALESCE(SUM(u.cached_tokens), 0) AS cached_subset,
       COALESCE(SUM(u.reasoning_tokens), 0) AS reasoning_subset
FROM accounts a LEFT JOIN personal_usage u ON u.account = a.account
GROUP BY a.account
ORDER BY a.account;
