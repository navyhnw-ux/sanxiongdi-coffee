-- Sprint 3: 原始曲线文件与分析运行（与 sqlite-schema 对齐）

CREATE TABLE IF NOT EXISTS roast_files (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id) ON DELETE CASCADE,
  original_filename TEXT NOT NULL,
  content_type TEXT,
  encoding TEXT,
  byte_size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  raw_text TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS curve_analysis_runs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id) ON DELETE CASCADE,
  roast_file_id TEXT NOT NULL REFERENCES roast_files(id) ON DELETE CASCADE,
  parser_name TEXT NOT NULL,
  parser_version TEXT NOT NULL,
  column_mapping_json TEXT,
  samples_json TEXT NOT NULL,
  quality_report_json TEXT NOT NULL,
  ror_config_json TEXT NOT NULL,
  ror_points_json TEXT NOT NULL,
  phase_metrics_json TEXT,
  imported_events_json TEXT,
  candidate_events_json TEXT,
  status TEXT NOT NULL DEFAULT 'ready',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS roast_files_batch_idx
  ON roast_files (roast_batch_id, created_at DESC);

CREATE INDEX IF NOT EXISTS curve_analysis_runs_batch_idx
  ON curve_analysis_runs (roast_batch_id, created_at DESC);
