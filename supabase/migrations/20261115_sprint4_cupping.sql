-- Sprint 4: 杯测模板/会话、受控实验、质量状态联动（与 sqlite-schema 对齐）

CREATE TABLE IF NOT EXISTS cupping_templates (
  id TEXT PRIMARY KEY,
  owner_id uuid not null,
  name TEXT NOT NULL,
  description TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, name)
);

CREATE TABLE IF NOT EXISTS cupping_template_versions (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES cupping_templates(id) ON DELETE CASCADE,
  version_label TEXT NOT NULL,
  attributes_json TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (template_id, version_label)
);

CREATE TABLE IF NOT EXISTS cupping_sessions (
  id TEXT PRIMARY KEY,
  owner_id uuid not null,
  roasted_lot_id TEXT NOT NULL REFERENCES roasted_lots(id),
  roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id),
  template_version_id TEXT NOT NULL REFERENCES cupping_template_versions(id),
  status TEXT NOT NULL DEFAULT 'draft',
  cupper_name TEXT,
  roast_days DOUBLE PRECISION,
  brew_notes TEXT,
  total_score DOUBLE PRECISION,
  quality_decision TEXT,
  quality_applied BOOLEAN NOT NULL DEFAULT FALSE,
  previous_quality_status TEXT,
  applied_quality_status TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cupping_scores (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES cupping_sessions(id) ON DELETE CASCADE,
  attribute_key TEXT NOT NULL,
  score DOUBLE PRECISION NOT NULL,
  UNIQUE (session_id, attribute_key)
);

CREATE TABLE IF NOT EXISTS cupping_observations (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES cupping_sessions(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'note',
  label TEXT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS roast_experiments (
  id TEXT PRIMARY KEY,
  owner_id uuid not null,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  hypothesis TEXT,
  status TEXT NOT NULL DEFAULT 'planned',
  control_roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id),
  treatment_roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id),
  primary_variable_name TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, code)
);

CREATE TABLE IF NOT EXISTS experiment_variables (
  id TEXT PRIMARY KEY,
  experiment_id TEXT NOT NULL REFERENCES roast_experiments(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  control_value TEXT NOT NULL,
  treatment_value TEXT NOT NULL,
  unit TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS experiment_results (
  id TEXT PRIMARY KEY,
  experiment_id TEXT NOT NULL REFERENCES roast_experiments(id) ON DELETE CASCADE,
  summary TEXT NOT NULL,
  control_cupping_session_id TEXT REFERENCES cupping_sessions(id),
  treatment_cupping_session_id TEXT REFERENCES cupping_sessions(id),
  outcome TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cupping_sessions_lot_idx
  ON cupping_sessions (roasted_lot_id, created_at DESC);

CREATE INDEX IF NOT EXISTS cupping_sessions_batch_idx
  ON cupping_sessions (roast_batch_id, created_at DESC);

CREATE INDEX IF NOT EXISTS roast_experiments_owner_idx
  ON roast_experiments (owner_id, created_at DESC);
