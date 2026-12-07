PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  display_name TEXT,
  studio_name TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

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
  loss_grams INTEGER,
  loss_reason TEXT,
  output_measure_point TEXT,
  target_notes TEXT,
  cancel_reason TEXT,
  roasted_lot_id TEXT,
  /** 同炉重导/重复导入收敛键（如曲线文件 sha256）；非正式业务主键 */
  analysis_entity_key TEXT,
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

-- Sprint 4: 杯测模板、会话、实验与质量联动
CREATE TABLE IF NOT EXISTS cupping_templates (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, name)
);

CREATE TABLE IF NOT EXISTS cupping_template_versions (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES cupping_templates(id) ON DELETE CASCADE,
  version_label TEXT NOT NULL,
  attributes_json TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  UNIQUE (template_id, version_label)
);

CREATE TABLE IF NOT EXISTS cupping_sessions (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  roasted_lot_id TEXT NOT NULL REFERENCES roasted_lots(id),
  roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id),
  template_version_id TEXT NOT NULL REFERENCES cupping_template_versions(id),
  status TEXT NOT NULL DEFAULT 'draft',
  cupper_name TEXT,
  roast_days REAL,
  brew_notes TEXT,
  total_score REAL,
  quality_decision TEXT,
  quality_applied INTEGER NOT NULL DEFAULT 0,
  previous_quality_status TEXT,
  applied_quality_status TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  submitted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cupping_scores (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES cupping_sessions(id) ON DELETE CASCADE,
  attribute_key TEXT NOT NULL,
  score REAL NOT NULL,
  UNIQUE (session_id, attribute_key)
);

CREATE TABLE IF NOT EXISTS cupping_observations (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES cupping_sessions(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'note',
  label TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS roast_experiments (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  hypothesis TEXT,
  status TEXT NOT NULL DEFAULT 'planned',
  control_roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id),
  treatment_roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id),
  primary_variable_name TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, code)
);

CREATE TABLE IF NOT EXISTS experiment_variables (
  id TEXT PRIMARY KEY,
  experiment_id TEXT NOT NULL REFERENCES roast_experiments(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  control_value TEXT NOT NULL,
  treatment_value TEXT NOT NULL,
  unit TEXT,
  is_primary INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS experiment_results (
  id TEXT PRIMARY KEY,
  experiment_id TEXT NOT NULL REFERENCES roast_experiments(id) ON DELETE CASCADE,
  summary TEXT NOT NULL,
  control_cupping_session_id TEXT REFERENCES cupping_sessions(id),
  treatment_cupping_session_id TEXT REFERENCES cupping_sessions(id),
  outcome TEXT,
  created_at TEXT NOT NULL
);

-- AI V1.2：多批次 / 混杂 / 反例（本地 SQLite；云端 migration stub 另见 docs）
CREATE TABLE IF NOT EXISTS experiment_batch_links (
  id TEXT PRIMARY KEY,
  experiment_id TEXT NOT NULL REFERENCES roast_experiments(id) ON DELETE CASCADE,
  roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id),
  role TEXT NOT NULL CHECK (role IN ('control', 'treatment', 'replicate', 'counterexample')),
  notes TEXT,
  UNIQUE (experiment_id, roast_batch_id, role)
);

CREATE TABLE IF NOT EXISTS experiment_confounders (
  id TEXT PRIMARY KEY,
  experiment_id TEXT NOT NULL REFERENCES roast_experiments(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS experiment_counterexamples (
  id TEXT PRIMARY KEY,
  experiment_id TEXT NOT NULL REFERENCES roast_experiments(id) ON DELETE CASCADE,
  summary TEXT NOT NULL,
  roast_batch_id TEXT REFERENCES roast_batches(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS experience_records (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  experiment_id TEXT REFERENCES roast_experiments(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  -- observational_archive | verified_knowledge
  knowledge_kind TEXT NOT NULL DEFAULT 'observational_archive',
  reviewer_id TEXT,
  review_notes TEXT,
  has_multi_batch_evidence INTEGER NOT NULL DEFAULT 0,
  has_counter_example_check INTEGER NOT NULL DEFAULT 0,
  evidence_snapshot_json TEXT,
  promotion_rule_version TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS experience_records_owner_idx
  ON experience_records (owner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS cupping_sessions_lot_idx
  ON cupping_sessions (roasted_lot_id, created_at DESC);

CREATE INDEX IF NOT EXISTS cupping_sessions_batch_idx
  ON cupping_sessions (roast_batch_id, created_at DESC);

CREATE INDEX IF NOT EXISTS roast_experiments_owner_idx
  ON roast_experiments (owner_id, created_at DESC);

-- Sprint 5: 配方版本、拼配、包装 BOM、生产投入产出与成本
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  flavor_direction TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, code)
);

CREATE TABLE IF NOT EXISTS skus (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  net_weight_grams INTEGER NOT NULL CHECK (net_weight_grams > 0),
  unit_label TEXT NOT NULL DEFAULT '袋',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, code)
);

CREATE TABLE IF NOT EXISTS recipes (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  production_mode TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, code)
);

CREATE TABLE IF NOT EXISTS recipe_versions (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  version_label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  base_weight_grams INTEGER NOT NULL CHECK (base_weight_grams > 0),
  ratio_tolerance_bps INTEGER NOT NULL DEFAULT 50,
  notes TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (recipe_id, version_label)
);

CREATE TABLE IF NOT EXISTS recipe_ingredients (
  id TEXT PRIMARY KEY,
  recipe_version_id TEXT NOT NULL REFERENCES recipe_versions(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  ingredient_kind TEXT NOT NULL,
  display_name TEXT NOT NULL,
  green_bean_lot_id TEXT REFERENCES green_bean_lots(id),
  roasted_lot_id TEXT REFERENCES roasted_lots(id),
  component_sku_id TEXT REFERENCES skus(id),
  target_ratio_bps INTEGER NOT NULL CHECK (target_ratio_bps > 0),
  UNIQUE (recipe_version_id, line_no)
);

CREATE TABLE IF NOT EXISTS packaging_boms (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  recipe_version_id TEXT NOT NULL REFERENCES recipe_versions(id),
  sku_id TEXT NOT NULL REFERENCES skus(id),
  net_weight_grams INTEGER NOT NULL CHECK (net_weight_grams > 0),
  label_version TEXT,
  outer_pack_note TEXT,
  allowed_loss_bps INTEGER NOT NULL DEFAULT 0,
  batch_date_rule TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (recipe_version_id)
);

CREATE TABLE IF NOT EXISTS packaging_bom_lines (
  id TEXT PRIMARY KEY,
  packaging_bom_id TEXT NOT NULL REFERENCES packaging_boms(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  material_code TEXT NOT NULL,
  material_name TEXT NOT NULL,
  quantity_per_bag REAL NOT NULL CHECK (quantity_per_bag > 0),
  unit TEXT NOT NULL DEFAULT 'pcs',
  UNIQUE (packaging_bom_id, line_no)
);

CREATE TABLE IF NOT EXISTS packaging_materials (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'pcs',
  on_hand_qty REAL NOT NULL DEFAULT 0 CHECK (on_hand_qty >= 0),
  unit_cost_minor INTEGER NOT NULL DEFAULT 0,
  currency_code TEXT NOT NULL DEFAULT 'CNY',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, code)
);

CREATE TABLE IF NOT EXISTS finished_lots (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  sku_id TEXT NOT NULL REFERENCES skus(id),
  lot_code TEXT NOT NULL,
  quality_status TEXT NOT NULL DEFAULT 'pending',
  on_hand_bags INTEGER NOT NULL DEFAULT 0 CHECK (on_hand_bags >= 0),
  pending_bags INTEGER NOT NULL DEFAULT 0 CHECK (pending_bags >= 0),
  released_bags INTEGER NOT NULL DEFAULT 0 CHECK (released_bags >= 0),
  rejected_bags INTEGER NOT NULL DEFAULT 0 CHECK (rejected_bags >= 0),
  quarantined_bags INTEGER NOT NULL DEFAULT 0 CHECK (quarantined_bags >= 0),
  reserved_bags INTEGER NOT NULL DEFAULT 0 CHECK (reserved_bags >= 0),
  unit_cost_per_bag_minor INTEGER,
  currency_code TEXT NOT NULL DEFAULT 'CNY',
  production_run_id TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, lot_code),
  CHECK (reserved_bags <= released_bags),
  CHECK (
    pending_bags + released_bags + rejected_bags + quarantined_bags = on_hand_bags
  )
);

CREATE TABLE IF NOT EXISTS production_runs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  run_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  recipe_version_id TEXT REFERENCES recipe_versions(id),
  packaging_bom_id TEXT REFERENCES packaging_boms(id),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  target_input_grams INTEGER,
  target_bags INTEGER,
  actual_good_output_grams INTEGER,
  actual_good_bags INTEGER,
  loss_grams INTEGER,
  loss_reason TEXT,
  total_cost_minor INTEGER,
  unit_cost_minor INTEGER,
  currency_code TEXT NOT NULL DEFAULT 'CNY',
  idempotency_key TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, code),
  UNIQUE (owner_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS production_inputs (
  id TEXT PRIMARY KEY,
  production_run_id TEXT NOT NULL REFERENCES production_runs(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  input_kind TEXT NOT NULL,
  display_name TEXT NOT NULL,
  green_bean_lot_id TEXT REFERENCES green_bean_lots(id),
  roasted_lot_id TEXT REFERENCES roasted_lots(id),
  packaging_material_id TEXT REFERENCES packaging_materials(id),
  quantity_grams INTEGER,
  quantity_count REAL,
  unit_cost_minor INTEGER NOT NULL DEFAULT 0,
  currency_code TEXT NOT NULL DEFAULT 'CNY',
  UNIQUE (production_run_id, line_no)
);

CREATE TABLE IF NOT EXISTS production_outputs (
  id TEXT PRIMARY KEY,
  production_run_id TEXT NOT NULL REFERENCES production_runs(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  output_kind TEXT NOT NULL,
  display_name TEXT NOT NULL,
  roasted_lot_id TEXT REFERENCES roasted_lots(id),
  finished_lot_id TEXT REFERENCES finished_lots(id),
  quantity_grams INTEGER,
  quantity_bags INTEGER,
  unit_cost_minor INTEGER,
  currency_code TEXT NOT NULL DEFAULT 'CNY',
  UNIQUE (production_run_id, line_no)
);

CREATE TABLE IF NOT EXISTS cost_entries (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  production_run_id TEXT NOT NULL REFERENCES production_runs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'CNY',
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS recipe_versions_recipe_idx
  ON recipe_versions (recipe_id, created_at DESC);

CREATE INDEX IF NOT EXISTS production_runs_owner_idx
  ON production_runs (owner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS finished_lots_sku_idx
  ON finished_lots (sku_id, created_at DESC);

-- Sprint 6: 客户、订单、预留、出库、退货、盘点、成品流水
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  contact_note TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, code)
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  code TEXT NOT NULL,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  status TEXT NOT NULL DEFAULT 'draft',
  delivery_date TEXT,
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  confirmed_at TEXT,
  cancelled_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, code)
);

CREATE TABLE IF NOT EXISTS order_create_receipts (
  owner_id TEXT NOT NULL,
  request_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_json TEXT NOT NULL,
  PRIMARY KEY (owner_id, request_key)
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  sku_id TEXT NOT NULL REFERENCES skus(id),
  quantity_bags INTEGER NOT NULL CHECK (quantity_bags > 0),
  shipped_bags INTEGER NOT NULL DEFAULT 0 CHECK (shipped_bags >= 0),
  unit_price_minor INTEGER NOT NULL DEFAULT 0,
  currency_code TEXT NOT NULL DEFAULT 'CNY',
  UNIQUE (order_id, line_no),
  CHECK (shipped_bags <= quantity_bags)
);

CREATE TABLE IF NOT EXISTS finished_lot_reservations (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  order_id TEXT NOT NULL REFERENCES orders(id),
  order_item_id TEXT NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  finished_lot_id TEXT NOT NULL REFERENCES finished_lots(id),
  quantity_bags INTEGER NOT NULL CHECK (quantity_bags > 0),
  fulfilled_bags INTEGER NOT NULL DEFAULT 0 CHECK (fulfilled_bags >= 0),
  status TEXT NOT NULL DEFAULT 'active',
  idempotency_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, idempotency_key),
  CHECK (fulfilled_bags <= quantity_bags)
);

CREATE TABLE IF NOT EXISTS shipments (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  code TEXT NOT NULL,
  order_id TEXT NOT NULL REFERENCES orders(id),
  status TEXT NOT NULL DEFAULT 'draft',
  idempotency_key TEXT NOT NULL,
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  posted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, code),
  UNIQUE (owner_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS shipment_lines (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  order_item_id TEXT NOT NULL REFERENCES order_items(id),
  finished_lot_id TEXT NOT NULL REFERENCES finished_lots(id),
  reservation_id TEXT REFERENCES finished_lot_reservations(id),
  quantity_bags INTEGER NOT NULL CHECK (quantity_bags > 0),
  UNIQUE (shipment_id, line_no)
);

CREATE TABLE IF NOT EXISTS sales_returns (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  code TEXT NOT NULL,
  order_id TEXT REFERENCES orders(id),
  shipment_id TEXT REFERENCES shipments(id),
  status TEXT NOT NULL DEFAULT 'pending_qc',
  idempotency_key TEXT NOT NULL,
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  received_at TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, code),
  UNIQUE (owner_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS sales_return_lines (
  id TEXT PRIMARY KEY,
  return_id TEXT NOT NULL REFERENCES sales_returns(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  finished_lot_id TEXT NOT NULL REFERENCES finished_lots(id),
  sku_id TEXT NOT NULL REFERENCES skus(id),
  quantity_bags INTEGER NOT NULL CHECK (quantity_bags > 0),
  UNIQUE (return_id, line_no)
);

CREATE TABLE IF NOT EXISTS stocktakes (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  posted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, code)
);

CREATE TABLE IF NOT EXISTS stocktake_lines (
  id TEXT PRIMARY KEY,
  stocktake_id TEXT NOT NULL REFERENCES stocktakes(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  item_kind TEXT NOT NULL,
  finished_lot_id TEXT REFERENCES finished_lots(id),
  roasted_lot_id TEXT REFERENCES roasted_lots(id),
  green_bean_lot_id TEXT REFERENCES green_bean_lots(id),
  location_id TEXT REFERENCES locations(id),
  system_qty INTEGER NOT NULL,
  counted_qty INTEGER NOT NULL,
  variance INTEGER NOT NULL,
  reason TEXT,
  UNIQUE (stocktake_id, line_no)
);

CREATE TABLE IF NOT EXISTS finished_lot_movements (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  finished_lot_id TEXT NOT NULL REFERENCES finished_lots(id),
  movement_type TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  quantity_bags INTEGER NOT NULL CHECK (quantity_bags > 0),
  quality_status TEXT NOT NULL,
  balance_after_on_hand INTEGER NOT NULL,
  balance_after_reserved INTEGER NOT NULL,
  reference_type TEXT,
  reference_id TEXT,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS orders_owner_status_idx
  ON orders (owner_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS shipments_order_idx
  ON shipments (order_id, created_at DESC);

CREATE INDEX IF NOT EXISTS finished_lot_movements_lot_idx
  ON finished_lot_movements (finished_lot_id, created_at DESC);

CREATE INDEX IF NOT EXISTS stocktakes_owner_idx
  ON stocktakes (owner_id, created_at DESC);

-- Sprint 7: 建议引擎试验运行审计（不写生产参数）
CREATE TABLE IF NOT EXISTS suggestion_runs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id) ON DELETE CASCADE,
  rule_version TEXT NOT NULL,
  report_json TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS suggestion_runs_batch_idx
  ON suggestion_runs (roast_batch_id, created_at DESC);

CREATE TABLE IF NOT EXISTS analysis_input_snapshots (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  roast_batch_id TEXT NOT NULL REFERENCES roast_batches(id) ON DELETE CASCADE,
  suggestion_run_id TEXT REFERENCES suggestion_runs(id) ON DELETE SET NULL,
  purpose TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  stale INTEGER NOT NULL DEFAULT 0,
  stale_triggers_json TEXT,
  created_at TEXT NOT NULL,
  invalidated_at TEXT
);

CREATE INDEX IF NOT EXISTS analysis_snapshots_batch_idx
  ON analysis_input_snapshots (roast_batch_id, created_at DESC);
