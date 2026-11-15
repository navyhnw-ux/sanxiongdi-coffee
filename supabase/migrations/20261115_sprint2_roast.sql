-- Sprint 2: 烘焙批次、领料/退料关联、事件、熟豆批次
-- 与 src/db/sqlite-schema.sql 对齐；接入真实 Supabase 时在目标库执行。

CREATE TABLE IF NOT EXISTS roaster_machines (
  id TEXT PRIMARY KEY,
  owner_id uuid not null,
  name TEXT NOT NULL,
  capacity_grams INTEGER,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, name)
);

CREATE TABLE IF NOT EXISTS roast_batches (
  id TEXT PRIMARY KEY,
  owner_id uuid not null,
  batch_code TEXT NOT NULL,
  status TEXT NOT NULL,
  machine_id TEXT REFERENCES roaster_machines(id),
  operator_name TEXT,
  planned_input_grams INTEGER,
  actual_input_grams INTEGER,
  drop_output_grams INTEGER,
  output_measure_point TEXT,
  target_notes TEXT,
  cancel_reason TEXT,
  roasted_lot_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, batch_code)
);

CREATE TABLE IF NOT EXISTS roast_batch_inputs (
  id TEXT PRIMARY KEY,
  roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  green_bean_lot_id TEXT NOT NULL REFERENCES green_bean_lots(id),
  location_id TEXT NOT NULL REFERENCES locations(id),
  planned_grams INTEGER NOT NULL DEFAULT 0 CHECK (planned_grams >= 0),
  issued_grams INTEGER NOT NULL DEFAULT 0 CHECK (issued_grams >= 0),
  returned_grams INTEGER NOT NULL DEFAULT 0 CHECK (returned_grams >= 0),
  issue_document_id TEXT REFERENCES inventory_documents(id),
  UNIQUE (roast_batch_id, line_no),
  CHECK (returned_grams <= issued_grams)
);

CREATE TABLE IF NOT EXISTS roast_batch_events (
  id TEXT PRIMARY KEY,
  roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS roasted_lots (
  id TEXT PRIMARY KEY,
  owner_id uuid not null,
  roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id),
  lot_code TEXT NOT NULL,
  quality_status TEXT NOT NULL DEFAULT 'pending',
  on_hand_grams INTEGER NOT NULL DEFAULT 0 CHECK (on_hand_grams >= 0),
  measure_point TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, lot_code)
);

CREATE INDEX IF NOT EXISTS roast_batches_owner_status_idx
  ON roast_batches (owner_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS roast_batch_inputs_lot_idx
  ON roast_batch_inputs (green_bean_lot_id);

-- 提示：接 Supabase 后为 owner_id 启用 RLS（auth.uid()）。
