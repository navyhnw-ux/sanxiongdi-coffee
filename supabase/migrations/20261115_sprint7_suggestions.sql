-- Sprint 7: 建议引擎试验 — 审计运行记录（禁止自动写入生产参数）
-- 规则版本见 domain SUGGESTION_RULE_VERSION；L4 本轮不开放。

CREATE TABLE IF NOT EXISTS suggestion_runs (
  id TEXT PRIMARY KEY,
  owner_id uuid not null,
  roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id) ON DELETE CASCADE,
  rule_version TEXT NOT NULL,
  report_json TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at timestamptz not null default now()
);

CREATE INDEX IF NOT EXISTS suggestion_runs_batch_idx
  ON suggestion_runs (roast_batch_id, created_at DESC);
