import type Database from 'better-sqlite3';
import { getDb } from './db';
import { FormError } from './admin-errors';
import { CLOSED_STATUSES, saveDelivery, OrderError } from './orders';
import { deleteUploaded, saveProductImage } from './uploads';

export const STATUSES = ['Pending', 'Confirmed', 'Packed', 'Dispatched', 'Delivered', 'Cancelled'] as const;
export const PAGE_SIZE = 25;

const str = (v: FormDataEntryValue | null, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const int = (v: FormDataEntryValue | null, min: number, max: number, field: string) => {
  const n = Number(typeof v === 'string' ? v.trim() : NaN);
  if (!Number.isInteger(n) || n < min || n > max) throw new FormError(`${field} must be a whole number from ${min} to ${max}.`);
  return n;
};
const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => '\\' + c)}%`;

export function parseRupees(v: FormDataEntryValue | null): number {
  const s = typeof v === 'string' ? v.trim().replace(/,/g, '') : '';
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s) || Number(s) <= 0) throw new FormError('Enter a price greater than 0, for example 165 or 165.50.');
  return Math.round(Number(s) * 100);
}

// ---------- dashboard ----------
export function dashboardStats() {
  const db = getDb();
  const one = <T>(sql: string, ...a: unknown[]) => db.prepare(sql).get(...a) as T;
  const all = <T>(sql: string, ...a: unknown[]) => db.prepare(sql).all(...a) as T[];
  return {
    totalOrders: one<{ n: number }>('SELECT COUNT(*) n FROM orders').n,
    activeOrders: one<{ n: number }>("SELECT COUNT(*) n FROM orders WHERE status NOT IN ('Delivered','Cancelled')").n,
    revenuePaise: one<{ n: number }>("SELECT COALESCE(SUM(total_paise),0) n FROM orders WHERE status <> 'Cancelled'").n,
    customers: one<{ n: number }>('SELECT COUNT(*) n FROM customers').n,
    repeatCustomers: one<{ n: number }>("SELECT COUNT(*) n FROM (SELECT customer_id FROM orders WHERE status <> 'Cancelled' GROUP BY customer_id HAVING COUNT(*) >= 2)").n,
    byStatus: all<{ status: string; n: number }>('SELECT status, COUNT(*) n FROM orders GROUP BY status'),
    topProducts: all<{ name: string; units: number; revenue: number }>(`SELECT oi.product_name name, SUM(oi.quantity) units, SUM(oi.line_total_paise) revenue
      FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.status <> 'Cancelled' GROUP BY oi.product_name ORDER BY units DESC, revenue DESC LIMIT 5`),
    topPacks: all<{ name: string; label: string; units: number }>(`SELECT oi.product_name name, oi.pack_label label, SUM(oi.quantity) units
      FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.status <> 'Cancelled' GROUP BY oi.product_name, oi.pack_label ORDER BY units DESC LIMIT 5`),
    recent: all<{ order_number: string; customer_name: string; total_paise: number; status: string; created_at: string }>(
      'SELECT order_number, customer_name, total_paise, status, created_at FROM orders ORDER BY id DESC LIMIT 6'),
  };
}

// ---------- products ----------
export interface AdminPack { id: number; label: string; pricePaise: number; isActive: boolean; sortOrder: number }
export interface AdminProduct { id: number; slug: string; name: string; nameTa: string; description: string; descriptionTa: string; imagePath: string | null; isActive: boolean; sortOrder: number; packs: AdminPack[] }

function packsOf(db: Database.Database, productId: number): AdminPack[] {
  return (db.prepare('SELECT id, label, price_paise, is_active, sort_order FROM pack_sizes WHERE product_id = ? ORDER BY sort_order, id').all(productId) as any[])
    .map((p) => ({ id: p.id, label: p.label, pricePaise: p.price_paise, isActive: !!p.is_active, sortOrder: p.sort_order }));
}
const toProduct = (db: Database.Database, r: any): AdminProduct => ({
  id: r.id, slug: r.slug, name: r.name, nameTa: r.name_ta ?? '', description: r.description, descriptionTa: r.description_ta ?? '', imagePath: r.image_path,
  isActive: !!r.is_active, sortOrder: r.sort_order, packs: packsOf(db, r.id),
});
export const listAdminProducts = (): AdminProduct[] => { const db = getDb(); return (db.prepare('SELECT * FROM products ORDER BY sort_order, id').all() as any[]).map((r) => toProduct(db, r)); };
export const getAdminProduct = (id: number): AdminProduct | undefined => { const db = getDb(); const r = db.prepare('SELECT * FROM products WHERE id = ?').get(id); return r ? toProduct(db, r) : undefined; };

function slugify(name: string, db: Database.Database): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'oil';
  let slug = base, i = 2;
  while (db.prepare('SELECT 1 FROM products WHERE slug = ?').get(slug)) slug = `${base}-${i++}`;
  return slug;
}

export async function createProduct(fd: FormData): Promise<number> {
  const db = getDb();
  const name = str(fd.get('name'), 80);
  if (name.length < 2) throw new FormError('Enter the product name (at least 2 characters).');
  const file = fd.get('image');
  const imagePath = file instanceof File && file.size > 0 ? await saveProductImage(file) : null;
  try {
    return Number(db.prepare('INSERT INTO products (slug, name, name_ta, description, description_ta, image_path, is_active, sort_order) VALUES (?,?,?,?,?,?,?,?)')
      .run(slugify(name, db), name, str(fd.get('name_ta'), 80) || null, str(fd.get('description'), 1000), str(fd.get('description_ta'), 1000) || null, imagePath, 0, int(fd.get('sort_order') ?? '0', 0, 9999, 'Display order')).lastInsertRowid);
  } catch (e) { deleteUploaded(imagePath); throw e; }
}

export async function updateProduct(id: number, fd: FormData) {
  const db = getDb();
  const cur = db.prepare('SELECT image_path FROM products WHERE id = ?').get(id) as { image_path: string | null } | undefined;
  if (!cur) throw new FormError('Product not found.');
  const name = str(fd.get('name'), 80);
  if (name.length < 2) throw new FormError('Enter the product name (at least 2 characters).');
  const sort = int(fd.get('sort_order') ?? '0', 0, 9999, 'Display order');
  const active = fd.get('is_active') === '1' ? 1 : 0;
  if (active) {
    const hasActivePack = db.prepare('SELECT 1 FROM pack_sizes WHERE product_id = ? AND is_active = 1').get(id);
    if (!hasActivePack) throw new FormError('Add at least one active pack size before showing this product in the shop.');
  }
  let imagePath = cur.image_path;
  const file = fd.get('image');
  if (file instanceof File && file.size > 0) imagePath = await saveProductImage(file);
  else if (fd.get('remove_image') === '1') imagePath = null;
  db.prepare('UPDATE products SET name=?, name_ta=?, description=?, description_ta=?, image_path=?, is_active=?, sort_order=? WHERE id=?')
    .run(name, str(fd.get('name_ta'), 80) || null, str(fd.get('description'), 1000), str(fd.get('description_ta'), 1000) || null, imagePath, active, sort, id);
  if (imagePath !== cur.image_path) deleteUploaded(cur.image_path);
}

/** Removes a product and its packs. A product that appears on an order is only hidden, so order history stays intact. */
export function deleteProduct(id: number): { name: string; kept: boolean } {
  const db = getDb();
  const done = db.transaction(() => {
    const p = db.prepare('SELECT name, image_path FROM products WHERE id = ?').get(id) as { name: string; image_path: string | null } | undefined;
    if (!p) throw new FormError('Product not found.');
    const kept = !!db.prepare('SELECT 1 FROM order_items WHERE product_id = ? OR pack_size_id IN (SELECT id FROM pack_sizes WHERE product_id = ?)').get(id, id);
    if (kept) db.prepare('UPDATE products SET is_active = 0 WHERE id = ?').run(id);
    else db.prepare('DELETE FROM products WHERE id = ?').run(id); // packs go with it (ON DELETE CASCADE)
    return { name: p.name, image: p.image_path, kept };
  })();
  if (!done.kept) deleteUploaded(done.image);
  return { name: done.name, kept: done.kept };
}

export function addPack(productId: number, fd: FormData) {
  const db = getDb();
  if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(productId)) throw new FormError('Product not found.');
  const label = str(fd.get('label'), 30);
  if (!label) throw new FormError('Enter a pack size label, for example 1 L.');
  try { db.prepare('INSERT INTO pack_sizes (product_id, label, price_paise, is_active, sort_order) VALUES (?,?,?,?,?)').run(productId, label, parseRupees(fd.get('price')), 1, int(fd.get('sort_order') ?? '0', 0, 999, 'Display order')); }
  catch (e: any) { if (String(e?.code).startsWith('SQLITE_CONSTRAINT')) throw new FormError(`This product already has a "${label}" pack.`); throw e; }
}

/** Removes a pack for good. A pack that appears on an order is only switched off, so order history stays intact. */
export function deletePack(packId: number): { productId: number; label: string; kept: boolean } {
  const db = getDb();
  return db.transaction(() => {
    const pack = db.prepare('SELECT product_id, label FROM pack_sizes WHERE id = ?').get(packId) as { product_id: number; label: string } | undefined;
    if (!pack) throw new FormError('Pack size not found.');
    const kept = !!db.prepare('SELECT 1 FROM order_items WHERE pack_size_id = ?').get(packId);
    if (kept) db.prepare('UPDATE pack_sizes SET is_active = 0 WHERE id = ?').run(packId);
    else db.prepare('DELETE FROM pack_sizes WHERE id = ?').run(packId);
    hideIfNoPacks(db, pack.product_id);
    return { productId: pack.product_id, label: pack.label, kept };
  })();
}

/** A product with no active packs can't be sold, so take it out of the shop automatically. */
function hideIfNoPacks(db: Database.Database, productId: number) {
  if (!db.prepare('SELECT 1 FROM pack_sizes WHERE product_id = ? AND is_active = 1').get(productId)) db.prepare('UPDATE products SET is_active = 0 WHERE id = ?').run(productId);
}

export function updatePack(packId: number, fd: FormData): number {
  const db = getDb();
  const pack = db.prepare('SELECT product_id FROM pack_sizes WHERE id = ?').get(packId) as { product_id: number } | undefined;
  if (!pack) throw new FormError('Pack size not found.');
  const label = str(fd.get('label'), 30);
  if (!label) throw new FormError('Enter a pack size label, for example 1 L.');
  const price = parseRupees(fd.get('price')), active = fd.get('is_active') === '1' ? 1 : 0;
  try { db.prepare('UPDATE pack_sizes SET label=?, price_paise=?, is_active=?, sort_order=? WHERE id=?').run(label, price, active, int(fd.get('sort_order') ?? '0', 0, 999, 'Display order'), packId); }
  catch (e: any) { if (String(e?.code).startsWith('SQLITE_CONSTRAINT')) throw new FormError(`This product already has a "${label}" pack.`); throw e; }
  hideIfNoPacks(db, pack.product_id);
  return pack.product_id;
}

// ---------- orders ----------
export interface OrderRow { order_number: string; customer_name: string; customer_mobile: string; status: string; total_paise: number; created_at: string; delivery_address: string | null }
export function listOrders(opts: { status?: string; q?: string; page?: number }) {
  const db = getDb();
  const where: string[] = [], args: unknown[] = [];
  if (opts.status && (STATUSES as readonly string[]).includes(opts.status)) { where.push('status = ?'); args.push(opts.status); }
  const q = (opts.q ?? '').trim().slice(0, 40);
  if (q) { where.push("(order_number LIKE ? ESCAPE '\\' OR customer_mobile LIKE ? ESCAPE '\\' OR customer_name LIKE ? ESCAPE '\\')"); args.push(like(q), like(q.replace(/\D/g, '') || q), like(q)); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = (db.prepare(`SELECT COUNT(*) n FROM orders ${w}`).get(...args) as { n: number }).n;
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const rows = db.prepare(`SELECT order_number, customer_name, customer_mobile, status, total_paise, created_at, delivery_address FROM orders ${w} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...args, PAGE_SIZE, (page - 1) * PAGE_SIZE) as OrderRow[];
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export function setOrderStatus(orderNumber: string, status: string) {
  const db = getDb();
  if (!(STATUSES as readonly string[]).includes(status)) throw new FormError('Choose a valid status.');
  const o = db.prepare('SELECT status FROM orders WHERE order_number = ?').get(orderNumber) as { status: string } | undefined;
  if (!o) throw new FormError('Order not found.');
  if (CLOSED_STATUSES.includes(o.status)) throw new FormError(`This order is ${o.status.toLowerCase()} and its status can no longer be changed.`);
  db.prepare('UPDATE orders SET status = ? WHERE order_number = ?').run(status, orderNumber);
}

export function adminSaveDelivery(orderNumber: string, fd: FormData) {
  try { saveDelivery(getDb(), orderNumber, { address: fd.get('address'), landmark: fd.get('landmark'), instructions: fd.get('instructions') }); }
  catch (e) { if (e instanceof OrderError) throw new FormError(e.message); throw e; }
}

// ---------- customers ----------
export function listCustomers(q: string, page = 1) {
  const db = getDb();
  const term = q.trim().slice(0, 40);
  const w = term ? "WHERE c.mobile LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\'" : '';
  const args = term ? [like(term.replace(/\D/g, '') || term), like(term)] : [];
  const total = (db.prepare(`SELECT COUNT(*) n FROM customers c ${w}`).get(...args) as { n: number }).n;
  const p = Math.max(1, Math.floor(page));
  const rows = db.prepare(`SELECT c.id, c.name, c.mobile, c.created_at,
      COUNT(o.id) orders, COALESCE(SUM(CASE WHEN o.status <> 'Cancelled' THEN o.total_paise END), 0) spent, MAX(o.created_at) last_order
    FROM customers c LEFT JOIN orders o ON o.customer_id = c.id ${w} GROUP BY c.id ORDER BY MAX(o.created_at) DESC, c.id DESC LIMIT ? OFFSET ?`)
    .all(...args, PAGE_SIZE, (p - 1) * PAGE_SIZE) as Array<{ id: number; name: string; mobile: string; created_at: string; orders: number; spent: number; last_order: string | null }>;
  return { rows, total, page: p, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export function getCustomer(id: number) {
  const db = getDb();
  const c = db.prepare('SELECT id, name, mobile, created_at FROM customers WHERE id = ?').get(id) as { id: number; name: string; mobile: string; created_at: string } | undefined;
  if (!c) return undefined;
  const orders = db.prepare('SELECT order_number, customer_name, status, total_paise, created_at, delivery_address FROM orders WHERE customer_id = ? ORDER BY id DESC').all(id) as OrderRow[];
  return { ...c, orders };
}
