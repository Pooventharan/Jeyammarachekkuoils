import type Database from 'better-sqlite3';
import { randomBytes } from 'node:crypto';
import { normalizeMobile } from './mobile';

export class OrderError extends Error {
  constructor(public code: string, message: string, public status = 400, public extra: Record<string, unknown> = {}) { super(message); }
}

export const CLOSED_STATUSES = ['Delivered', 'Cancelled'];

// Unguessable: the order number is the only key a no-login customer holds.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
function newOrderNumber(): string {
  let s = '';
  for (const b of randomBytes(10)) s += ALPHABET[b % ALPHABET.length];
  return `JM-${s.slice(0, 5)}-${s.slice(5)}`;
}

const clean = (v: unknown, max: number, { multiline = false } = {}) => {
  if (typeof v !== 'string') return '';
  const re = multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g;
  return v.replace(re, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max);
};

export interface CreateOrderResult { orderNumber: string; totalPaise: number; repeatCustomer: boolean }

export function createOrder(db: Database.Database, raw: unknown): CreateOrderResult {
  const body = (raw ?? {}) as Record<string, unknown>;
  const name = clean(body.name, 60);
  if (name.length < 2) throw new OrderError('invalid_name', 'Enter your name (at least 2 letters).');
  const mobile = normalizeMobile(String(body.mobile ?? ''));
  if (!mobile) throw new OrderError('invalid_mobile', 'Enter a valid 10-digit Indian mobile number.');

  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 20) throw new OrderError('invalid_items', 'Your cart is empty or too large.');
  const wanted = new Map<number, number>();
  for (const it of body.items as Array<{ packId?: unknown; qty?: unknown }>) {
    const packId = Number(it?.packId), qty = Number(it?.qty);
    if (!Number.isInteger(packId) || packId <= 0 || !Number.isInteger(qty) || qty < 1 || qty > 99) throw new OrderError('invalid_items', 'One of the cart items is invalid.');
    wanted.set(packId, Math.min(99, (wanted.get(packId) ?? 0) + qty));
  }

  const tx = db.transaction((): CreateOrderResult => {
    const existed = db.prepare('SELECT id FROM customers WHERE mobile = ?').get(mobile) as { id: number } | undefined;
    // One record per mobile number; reused on repeat orders (existing name is kept).
    db.prepare('INSERT INTO customers (mobile, name) VALUES (?, ?) ON CONFLICT(mobile) DO NOTHING').run(mobile, name);
    const customer = db.prepare('SELECT id FROM customers WHERE mobile = ?').get(mobile) as { id: number };

    const packStmt = db.prepare(`SELECT ps.id, ps.label, ps.price_paise, p.id AS product_id, p.name
      FROM pack_sizes ps JOIN products p ON p.id = ps.product_id
      WHERE ps.id = ? AND ps.is_active = 1 AND p.is_active = 1`);
    const lines: Array<{ packId: number; productId: number; name: string; label: string; unit: number; qty: number }> = [];
    const missing: number[] = [];
    for (const [packId, qty] of wanted) {
      const r = packStmt.get(packId) as { id: number; label: string; price_paise: number; product_id: number; name: string } | undefined;
      if (!r) missing.push(packId);
      else lines.push({ packId, productId: r.product_id, name: r.name, label: r.label, unit: r.price_paise, qty }); // price comes from the database, never the browser
    }
    if (missing.length) throw new OrderError('unavailable', 'Some items are no longer available.', 409, { unavailablePackIds: missing });

    const total = lines.reduce((n, l) => n + l.unit * l.qty, 0);
    let orderNumber = newOrderNumber();
    while (db.prepare('SELECT 1 FROM orders WHERE order_number = ?').get(orderNumber)) orderNumber = newOrderNumber();

    const { lastInsertRowid } = db.prepare(`INSERT INTO orders (order_number, customer_id, customer_name, customer_mobile, total_paise)
      VALUES (?, ?, ?, ?, ?)`).run(orderNumber, customer.id, name, mobile, total);
    const ins = db.prepare(`INSERT INTO order_items (order_id, product_id, pack_size_id, product_name, pack_label, unit_price_paise, quantity, line_total_paise)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const l of lines) ins.run(lastInsertRowid, l.productId, l.packId, l.name, l.label, l.unit, l.qty, l.unit * l.qty);
    return { orderNumber, totalPaise: total, repeatCustomer: !!existed };
  });
  return tx();
}

export interface OrderView {
  orderNumber: string; status: string; totalPaise: number; createdAt: string; customerName: string; customerMobile: string;
  deliveryAddress: string | null; deliveryLandmark: string | null; deliveryInstructions: string | null;
  items: Array<{ productName: string; productNameTa: string | null; packLabel: string; unitPricePaise: number; quantity: number; lineTotalPaise: number }>;
}

export function getOrder(db: Database.Database, orderNumber: string): OrderView | undefined {
  if (!/^JM-[0-9A-Z]{5}-[0-9A-Z]{5}$/.test(orderNumber)) return undefined;
  const o = db.prepare('SELECT * FROM orders WHERE order_number = ?').get(orderNumber) as Record<string, any> | undefined;
  if (!o) return undefined;
  const items = db.prepare('SELECT oi.product_name, p.name_ta AS product_name_ta, oi.pack_label, oi.unit_price_paise, oi.quantity, oi.line_total_paise FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ? ORDER BY oi.id').all(o.id) as Array<Record<string, any>>;
  return {
    orderNumber: o.order_number, status: o.status, totalPaise: o.total_paise, createdAt: o.created_at,
    customerName: o.customer_name, customerMobile: o.customer_mobile,
    deliveryAddress: o.delivery_address, deliveryLandmark: o.delivery_landmark, deliveryInstructions: o.delivery_instructions,
    items: items.map((i) => ({ productName: i.product_name, productNameTa: i.product_name_ta ?? null, packLabel: i.pack_label, unitPricePaise: i.unit_price_paise, quantity: i.quantity, lineTotalPaise: i.line_total_paise })),
  };
}

/** Saves delivery details onto this one order only. Allowed while the order is active. */
export function saveDelivery(db: Database.Database, orderNumber: string, raw: unknown) {
  const body = (raw ?? {}) as Record<string, unknown>;
  const address = clean(body.address, 300, { multiline: true });
  const landmark = clean(body.landmark, 100);
  const instructions = clean(body.instructions, 300, { multiline: true });
  if (address.length < 10) throw new OrderError('invalid_address', 'Enter the full delivery address (street, area, village or town, pincode).');
  const order = /^JM-[0-9A-Z]{5}-[0-9A-Z]{5}$/.test(orderNumber)
    ? db.prepare('SELECT id, status FROM orders WHERE order_number = ?').get(orderNumber) as { id: number; status: string } | undefined
    : undefined;
  if (!order) throw new OrderError('not_found', 'Order not found.', 404);
  if (CLOSED_STATUSES.includes(order.status)) throw new OrderError('order_closed', `This order is ${order.status.toLowerCase()}, so delivery details can no longer be changed.`, 409);
  db.prepare(`UPDATE orders SET delivery_address = ?, delivery_landmark = ?, delivery_instructions = ?,
    delivery_updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`).run(address, landmark || null, instructions || null, order.id);
}
