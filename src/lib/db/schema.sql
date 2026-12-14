PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS products (
  id          INTEGER PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  name_ta     TEXT,
  description TEXT NOT NULL DEFAULT '',
  description_ta TEXT,
  image_path  TEXT,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS pack_sizes (
  id          INTEGER PRIMARY KEY,
  product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  label       TEXT NOT NULL,
  price_paise INTEGER NOT NULL CHECK (price_paise > 0),
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  UNIQUE (product_id, label)
);

-- One row per normalized 10-digit Indian mobile number.
CREATE TABLE IF NOT EXISTS customers (
  id         INTEGER PRIMARY KEY,
  mobile     TEXT NOT NULL UNIQUE CHECK (length(mobile) = 10 AND mobile NOT GLOB '*[^0-9]*' AND substr(mobile,1,1) IN ('6','7','8','9')),
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id                    INTEGER PRIMARY KEY,
  order_number          TEXT NOT NULL UNIQUE,
  customer_id           INTEGER NOT NULL REFERENCES customers(id),
  customer_name         TEXT NOT NULL,   -- snapshot at order time
  customer_mobile       TEXT NOT NULL,   -- snapshot at order time
  status                TEXT NOT NULL DEFAULT 'Pending'
                        CHECK (status IN ('Pending','Confirmed','Packed','Dispatched','Delivered','Cancelled')),
  total_paise           INTEGER NOT NULL CHECK (total_paise >= 0),
  -- Delivery snapshot belongs to THIS order only; filled after confirmation.
  delivery_address      TEXT,
  delivery_landmark     TEXT,
  delivery_instructions TEXT,
  delivery_updated_at   TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

CREATE TABLE IF NOT EXISTS order_items (
  id               INTEGER PRIMARY KEY,
  order_id         INTEGER NOT NULL REFERENCES orders(id),
  product_id       INTEGER REFERENCES products(id),
  pack_size_id     INTEGER REFERENCES pack_sizes(id),
  product_name     TEXT NOT NULL,   -- snapshot
  pack_label       TEXT NOT NULL,   -- snapshot
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise > 0),
  quantity         INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 999),
  line_total_paise INTEGER NOT NULL CHECK (line_total_paise = unit_price_paise * quantity)
);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);

-- ---- Immutability guards (business rule: order history never changes) ----
CREATE TRIGGER IF NOT EXISTS order_items_no_update BEFORE UPDATE ON order_items
BEGIN SELECT RAISE(ABORT, 'order_items are immutable'); END;
CREATE TRIGGER IF NOT EXISTS order_items_no_delete BEFORE DELETE ON order_items
BEGIN SELECT RAISE(ABORT, 'order_items are immutable'); END;
CREATE TRIGGER IF NOT EXISTS orders_no_delete BEFORE DELETE ON orders
BEGIN SELECT RAISE(ABORT, 'orders cannot be deleted'); END;
-- Only status and delivery fields may change on an order.
CREATE TRIGGER IF NOT EXISTS orders_frozen_fields BEFORE UPDATE ON orders
WHEN NEW.id IS NOT OLD.id OR NEW.order_number IS NOT OLD.order_number OR NEW.customer_id IS NOT OLD.customer_id
  OR NEW.customer_name IS NOT OLD.customer_name OR NEW.customer_mobile IS NOT OLD.customer_mobile
  OR NEW.total_paise IS NOT OLD.total_paise OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'order snapshot fields are immutable'); END;
-- Delivery address can only be edited while the order is active.
CREATE TRIGGER IF NOT EXISTS orders_delivery_active_only BEFORE UPDATE ON orders
WHEN OLD.status IN ('Delivered','Cancelled')
  AND (NEW.delivery_address IS NOT OLD.delivery_address OR NEW.delivery_landmark IS NOT OLD.delivery_landmark
       OR NEW.delivery_instructions IS NOT OLD.delivery_instructions)
BEGIN SELECT RAISE(ABORT, 'delivery details are locked on closed orders'); END;
