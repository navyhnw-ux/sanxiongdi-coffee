-- Sprint 5: 配方版本、拼配、包装 BOM、生产投入产出与成本（与 sqlite-schema 对齐）

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  owner_id uuid not null,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  flavor_direction TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, code)
);

CREATE TABLE IF NOT EXISTS skus (
  id TEXT PRIMARY KEY,
  owner_id uuid not null,
  product_id TEXT NOT NULL REFERENCES products(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  net_weight_grams INTEGER NOT NULL CHECK (net_weight_grams > 0),
  unit_label TEXT NOT NULL DEFAULT '袋',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, code)
);

CREATE TABLE IF NOT EXISTS recipes (
  id TEXT PRIMARY KEY,
  owner_id uuid not null,
  product_id TEXT NOT NULL REFERENCES products(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  production_mode TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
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
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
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
  owner_id uuid not null,
  recipe_version_id TEXT NOT NULL REFERENCES recipe_versions(id),
  sku_id TEXT NOT NULL REFERENCES skus(id),
  net_weight_grams INTEGER NOT NULL CHECK (net_weight_grams > 0),
  label_version TEXT,
  outer_pack_note TEXT,
  allowed_loss_bps INTEGER NOT NULL DEFAULT 0,
  batch_date_rule TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (recipe_version_id)
);

CREATE TABLE IF NOT EXISTS packaging_bom_lines (
  id TEXT PRIMARY KEY,
  packaging_bom_id TEXT NOT NULL REFERENCES packaging_boms(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  material_code TEXT NOT NULL,
  material_name TEXT NOT NULL,
  quantity_per_bag DOUBLE PRECISION NOT NULL CHECK (quantity_per_bag > 0),
  unit TEXT NOT NULL DEFAULT 'pcs',
  UNIQUE (packaging_bom_id, line_no)
);

CREATE TABLE IF NOT EXISTS packaging_materials (
  id TEXT PRIMARY KEY,
  owner_id uuid not null,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'pcs',
  on_hand_qty DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (on_hand_qty >= 0),
  unit_cost_minor INTEGER NOT NULL DEFAULT 0,
  currency_code TEXT NOT NULL DEFAULT 'CNY',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, code)
);

CREATE TABLE IF NOT EXISTS finished_lots (
  id TEXT PRIMARY KEY,
  owner_id uuid not null,
  sku_id TEXT NOT NULL REFERENCES skus(id),
  lot_code TEXT NOT NULL,
  quality_status TEXT NOT NULL DEFAULT 'pending',
  on_hand_bags INTEGER NOT NULL DEFAULT 0 CHECK (on_hand_bags >= 0),
  unit_cost_per_bag_minor INTEGER,
  currency_code TEXT NOT NULL DEFAULT 'CNY',
  production_run_id TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, lot_code)
);

CREATE TABLE IF NOT EXISTS production_runs (
  id TEXT PRIMARY KEY,
  owner_id uuid not null,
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
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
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
  quantity_count DOUBLE PRECISION,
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
  owner_id uuid not null,
  production_run_id TEXT NOT NULL REFERENCES production_runs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'CNY',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS recipe_versions_recipe_idx
  ON recipe_versions (recipe_id, created_at DESC);

CREATE INDEX IF NOT EXISTS production_runs_owner_idx
  ON production_runs (owner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS finished_lots_sku_idx
  ON finished_lots (sku_id, created_at DESC);
