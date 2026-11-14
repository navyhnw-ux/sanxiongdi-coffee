-- Sprint 6: 客户、订单、预留、出库、退货、盘点、成品流水（与 sqlite-schema 对齐）

ALTER TABLE finished_lots
  ADD COLUMN IF NOT EXISTS reserved_bags INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  contact_note TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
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
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  confirmed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, code)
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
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
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  posted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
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
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  received_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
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
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  posted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orders_owner_status_idx
  ON orders (owner_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS shipments_order_idx
  ON shipments (order_id, created_at DESC);

CREATE INDEX IF NOT EXISTS finished_lot_movements_lot_idx
  ON finished_lot_movements (finished_lot_id, created_at DESC);

CREATE INDEX IF NOT EXISTS stocktakes_owner_idx
  ON stocktakes (owner_id, created_at DESC);
