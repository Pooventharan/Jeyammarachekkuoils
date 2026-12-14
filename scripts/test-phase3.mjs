// Integration test: boots the built server on a throwaway DB and checks every checkout business rule.
import { spawn, execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

const DB = './data/test-phase3.db', PORT = 4399, BASE = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, DATABASE_PATH: DB, HOST: '127.0.0.1', PORT: String(PORT) };
for (const s of ['', '-wal', '-shm']) rmSync(DB + s, { force: true });
execFileSync('node', ['scripts/seed.mjs'], { env, stdio: 'ignore' });

const server = spawn('node', ['dist/server/entry.mjs'], { env, stdio: 'ignore' });
const post = (path, body, init = {}) => fetch(BASE + path, { method: init.method ?? 'POST', headers: { 'Content-Type': 'application/json', ...init.headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
let passed = 0, db;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; console.log('  ✓', msg); };

try {
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/'); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  db = new Database(DB, { readonly: true });
  const pack = db.prepare("SELECT ps.id, ps.price_paise FROM pack_sizes ps JOIN products p ON p.id=ps.product_id WHERE p.slug='groundnut-oil' AND ps.label='1 L'").get();

  // 1. New customer order; client-supplied price is ignored.
  let r = await post('/api/orders', { name: 'Ravi Kumar', mobile: '98765 43210', items: [{ packId: pack.id, qty: 2, pricePaise: 1 }] });
  const a = await r.json();
  ok(r.status === 201 && a.totalPaise === pack.price_paise * 2, 'order created, total priced from the database (client price ignored)');
  ok(/^JM-[0-9A-Z]{5}-[0-9A-Z]{5}$/.test(a.orderNumber) && a.repeatCustomer === false, 'unguessable order number, first-time customer');
  ok(r.headers.get('cache-control') === 'no-store', 'API response is no-store');

  // 2. Repeat order, same number in a different format → same customer, new order.
  r = await post('/api/orders', { name: 'Ravi K', mobile: '+91-9876543210', items: [{ packId: pack.id, qty: 1 }] });
  const b = await r.json();
  const count = (sql) => db.prepare(sql).get().n;
  ok(r.status === 201 && b.repeatCustomer === true && b.orderNumber !== a.orderNumber, 'repeat order creates a separate order');
  ok(count('select count(*) n from customers') === 1, 'exactly one customer record for that mobile number');
  ok(count("select count(distinct customer_id) n from orders") === 1 && count('select count(*) n from orders') === 2, 'both orders link to the same customer');
  ok(db.prepare("select customer_name from orders where order_number=?").get(b.orderNumber).customer_name === 'Ravi K', 'each order keeps its own name snapshot');
  ok(db.prepare("select name from customers").get().name === 'Ravi Kumar', 'customer record is reused, not overwritten');

  // 3. Validation.
  for (const [label, body] of [
    ['invalid mobile', { name: 'Ravi', mobile: '12345', items: [{ packId: pack.id, qty: 1 }] }],
    ['short name', { name: 'R', mobile: '9876543210', items: [{ packId: pack.id, qty: 1 }] }],
    ['empty cart', { name: 'Ravi', mobile: '9876543210', items: [] }],
    ['quantity too large', { name: 'Ravi', mobile: '9876543210', items: [{ packId: pack.id, qty: 1000 }] }],
  ]) { r = await post('/api/orders', body); ok(r.status === 400, `rejects ${label}`); }
  r = await post('/api/orders', { name: 'Ravi', mobile: '9876543210', items: [{ packId: 99999, qty: 1 }] });
  ok(r.status === 409 && (await r.json()).unavailablePackIds[0] === 99999, 'rejects unknown pack with 409');
  r = await post('/api/orders', 'name=x', { headers: { 'Content-Type': 'text/plain' } });
  ok(r.status === 415 || r.status === 403, 'rejects non-JSON / cross-site-style requests');
  ok(count('select count(*) n from orders') === 2, 'failed requests created no orders');

  // 4. Post-confirmation delivery details are per order.
  r = await post(`/api/orders/${a.orderNumber}/delivery`, { address: '12 Gandhi Road, Kangeyam 638701', landmark: 'Near bus stand', instructions: 'Call first' }, { method: 'PATCH' });
  ok(r.status === 200, 'delivery details saved on order A');
  r = await post(`/api/orders/${b.orderNumber}/delivery`, { address: '7 Temple Street, Tiruppur 641601' }, { method: 'PATCH' });
  const addr = (n) => db.prepare('select delivery_address a from orders where order_number=?').get(n).a;
  ok(addr(a.orderNumber).startsWith('12 Gandhi') && addr(b.orderNumber).startsWith('7 Temple'), 'each order holds its own address snapshot');
  r = await post(`/api/orders/${a.orderNumber}/delivery`, { address: 'short' }, { method: 'PATCH' });
  ok(r.status === 400, 'rejects an incomplete address');
  r = await post('/api/orders/JM-AAAAA-AAAAA/delivery', { address: '12 Gandhi Road, Kangeyam' }, { method: 'PATCH' });
  ok(r.status === 404, 'unknown order number is 404');

  // 5. Closed orders lock delivery details.
  const w = new Database(DB); w.prepare("update orders set status='Delivered' where order_number=?").run(a.orderNumber); w.close();
  r = await post(`/api/orders/${a.orderNumber}/delivery`, { address: '99 Changed Street, Erode 638001' }, { method: 'PATCH' });
  ok(r.status === 409 && addr(a.orderNumber).startsWith('12 Gandhi'), 'delivered order address is locked');

  // 6. Pages and cache privacy.
  r = await fetch(`${BASE}/order/${b.orderNumber}`, { headers: { Cookie: 'jm_lang=en' } }); // the shop defaults to Tamil; these checks read the English text
  const html = await r.text();
  ok(r.status === 200 && html.includes('Order confirmed') && html.includes('7 Temple Street'), 'order page renders with saved address');
  ok(r.headers.get('cache-control') === 'no-store', '/order/* is no-store');
  r = await fetch(`${BASE}/checkout`);
  ok(r.status === 200 && r.headers.get('cache-control') === 'no-store', '/checkout is no-store');
  r = await fetch(`${BASE}/order/JM-AAAAA-AAAAA`);
  ok(r.status === 404, 'unknown order page is 404');
  console.log(`\nAll ${passed} checks passed.`);
} catch (e) {
  console.error('\nFAILED:', e.message);
  process.exitCode = 1;
} finally {
  db?.close();
  const exited = new Promise((r) => server.once('exit', r));
  server.kill();
  await exited;
  for (const s of ['', '-wal', '-shm']) { try { rmSync(DB + s, { force: true }); } catch {} }
}
