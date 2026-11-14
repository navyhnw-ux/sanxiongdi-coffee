PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  contact_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, name)
);

CREATE TABLE IF NOT EXISTS locations (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (owner_id, code)
);

CREATE TABLE IF NOT EXISTS green_bean_profiles (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  origin_country TEXT NOT NULL,
  region TEXT,
  name TEXT NOT NULL,
  process_method TEXT,
  variety TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, name)
);

CREATE TABLE IF NOT EXISTS green_bean_lots (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  profile_id TEXT NOT NULL REFERENCES green_bean_profiles(id),
  supplier_id TEXT NOT NULL REFERENCES suppliers(id),
  supplier_lot_code TEXT NOT NULL,
  received_date TEXT,
  moisture_percent REAL,
  moisture_method TEXT,
  density_value REAL,
  density_unit TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, supplier_id, supplier_lot_code)
);

CREATE TABLE IF NOT EXISTS inventory_documents (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  document_type TEXT NOT NULL,
  status TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  reference_document_id TEXT REFERENCES inventory_documents(id),
  notes TEXT,
  posted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS inventory_document_lines (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES inventory_documents(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  green_bean_lot_id TEXT NOT NULL REFERENCES green_bean_lots(id),
  location_id TEXT NOT NULL REFERENCES locations(id),
  quantity_grams INTEGER NOT NULL CHECK (quantity_grams > 0),
  quality_status TEXT NOT NULL,
  unit_cost_per_gram_minor INTEGER,
  currency_code TEXT DEFAULT 'CNY',
  UNIQUE (document_id, line_no)
);

CREATE TABLE IF NOT EXISTS inventory_balances (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  green_bean_lot_id TEXT NOT NULL REFERENCES green_bean_lots(id),
  location_id TEXT NOT NULL REFERENCES locations(id),
  on_hand_grams INTEGER NOT NULL DEFAULT 0 CHECK (on_hand_grams >= 0),
  released_qty INTEGER NOT NULL DEFAULT 0 CHECK (released_qty >= 0),
  pending_qty INTEGER NOT NULL DEFAULT 0 CHECK (pending_qty >= 0),
  quarantined_qty INTEGER NOT NULL DEFAULT 0 CHECK (quarantined_qty >= 0),
  rejected_qty INTEGER NOT NULL DEFAULT 0 CHECK (rejected_qty >= 0),
  reserved_qty INTEGER NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0),
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, green_bean_lot_id, location_id),
  CHECK (released_qty + pending_qty + quarantined_qty + rejected_qty <= on_hand_grams),
  CHECK (reserved_qty <= released_qty)
);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  document_id TEXT NOT NULL REFERENCES inventory_documents(id),
  document_line_id TEXT REFERENCES inventory_document_lines(id),
  green_bean_lot_id TEXT NOT NULL REFERENCES green_bean_lots(id),
  location_id TEXT NOT NULL REFERENCES locations(id),
  movement_type TEXT NOT NULL,
  quantity_grams INTEGER NOT NULL CHECK (quantity_grams > 0),
  quality_status TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  balance_after_on_hand INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS inventory_movements_lot_idx
  ON inventory_movements (owner_id, green_bean_lot_id, created_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details_json TEXT,
  created_at TEXT NOT NULL
);

-- Sprint 2: 烘焙批次与领料
CREATE TABLE IF NOT EXISTS roaster_machines (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  capacity_grams INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, name)
);

CREATE TABLE IF NOT EXISTS roast_batches (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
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
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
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
  occurred_at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS roasted_lots (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id),
  lot_code TEXT NOT NULL,
  quality_status TEXT NOT NULL DEFAULT 'pending',
  on_hand_grams INTEGER NOT NULL DEFAULT 0 CHECK (on_hand_grams >= 0),
  measure_point TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, lot_code)
);

CREATE INDEX IF NOT EXISTS roast_batches_owner_status_idx
  ON roast_batches (owner_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS roast_batch_inputs_lot_idx
  ON roast_batch_inputs (green_bean_lot_id);

-- Sprint 3: 曲线文件与分析运行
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
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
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
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS roast_files_batch_idx
  ON roast_files (roast_batch_id, created_at DESC);

CREATE INDEX IF NOT EXISTS curve_analysis_runs_batch_idx
  ON curve_analysis_runs (roast_batch_id, created_at DESC);
