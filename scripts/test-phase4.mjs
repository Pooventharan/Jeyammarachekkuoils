// Integration test for the admin panel: boots the built server on a throwaway DB with test-only credentials.
import { spawn, execFileSync } from 'node:child_process';
import { rmSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import sharp from 'sharp';

const DB = './data/test-phase4.db', UP = './data/test-uploads', PORT = 4398, BASE = `http://127.0.0.1:${PORT}`;
const USER = 'testadmin', PASS = 'test-pass-' + Math.random().toString(36).slice(2), SECRET = 'a'.repeat(40) + Math.random().toString(36);
const env = { ...process.env, DATABASE_PATH: DB, UPLOAD_DIR: UP, ADMIN_USERNAME: USER, ADMIN_PASSWORD: PASS, SESSION_SECRET: SECRET, HOST: '127.0.0.1', PORT: String(PORT) };
for (const s of ['', '-wal', '-shm']) rmSync(DB + s, { force: true });
rmSync(UP, { recursive: true, force: true }); mkdirSync(UP, { recursive: true });
execFileSync('node', ['scripts/seed.mjs'], { env, stdio: 'ignore' });
const server = spawn('node', ['dist/server/entry.mjs'], { env, stdio: 'ignore' });

let passed = 0, db;
const ok = (c, m) => { assert.ok(c, m); passed++; console.log('  ✓', m); };
const raw = (path, init = {}) => fetch(BASE + path, { redirect: 'manual', ...init, headers: { Origin: BASE, ...(init.headers ?? {}) } });
let cookie = '';
const authed = (path, init = {}) => raw(path, { ...init, headers: { Cookie: cookie, ...(init.headers ?? {}) } });
const form = (obj) => { const f = new FormData(); for (const [k, v] of Object.entries(obj)) f.append(k, v); return f; };
const loc = (r) => r.headers.get('location');

try {
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/'); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }

  console.log('Access control');
  for (const p of ['/admin', '/admin/orders', '/admin/products', '/admin/customers', '/admin/products/1']) {
    const r = await raw(p); ok(r.status === 302 && loc(r) === '/admin/login', `${p} redirects to login without a session`);
  }
  for (const [p, m] of [['/api/admin/products', 'POST'], ['/api/admin/packs/1', 'POST'], ['/api/admin/orders/JM-AAAAA-AAAAA/status', 'POST'], ['/api/admin/logout', 'POST']]) {
    const r = await raw(p, { method: m, body: form({ x: '1' }) }); ok(r.status === 401, `${m} ${p} is 401 without a session`);
  }
  ok((await raw('/admin/login')).status === 200, 'login page is reachable');
  ok((await raw('/admin/')).status === 302, 'trailing slash does not bypass protection');
  ok((await raw('/admin/login/../products')).status !== 200, 'path tricks do not bypass protection');

  console.log('Login');
  let r = await raw('/api/admin/login', { method: 'POST', body: form({ username: USER, password: 'wrong' }) });
  ok(r.status === 303 && loc(r) === '/admin/login' && !(r.headers.get('set-cookie') ?? '').includes('jm_admin='), 'wrong password sets no session');
  r = await raw('/api/admin/login', { method: 'POST', body: form({ username: 'nobody', password: PASS }) });
  ok(!(r.headers.get('set-cookie') ?? '').includes('jm_admin='), 'wrong username sets no session');
  r = await raw('/api/admin/login', { method: 'POST', body: form({ username: USER, password: PASS }) });
  const sc = r.headers.get('set-cookie') ?? '';
  ok(r.status === 303 && loc(r) === '/admin', 'correct login redirects to the dashboard');
  ok(/jm_admin=/.test(sc) && /HttpOnly/i.test(sc) && /SameSite=Strict/i.test(sc), 'session cookie is HttpOnly and SameSite=Strict');
  cookie = sc.split(';')[0];
  ok(!sc.includes(PASS), 'password is never placed in the cookie');

  console.log('Session integrity');
  const token = cookie.split('=')[1];
  const [p, sig] = token.split('.');
  r = await raw('/admin', { headers: { Cookie: `jm_admin=${p}.${sig.slice(0, -2)}xx` } });
  ok(r.status === 302, 'tampered signature is rejected');
  const forgedPayload = Buffer.from(JSON.stringify({ exp: 9999999999 })).toString('base64url');
  r = await raw('/admin', { headers: { Cookie: `jm_admin=${forgedPayload}.${sig}` } });
  ok(r.status === 302, 'forged payload with a copied signature is rejected');
  const expired = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) - 10 })).toString('base64url');
  r = await raw('/admin', { headers: { Cookie: `jm_admin=${expired}.${createHmac('sha256', SECRET).update(expired).digest('base64url')}` } });
  ok(r.status === 302, 'expired session is rejected even when correctly signed');
  const wrongKey = createHmac('sha256', 'z'.repeat(40)).update(p).digest('base64url');
  r = await raw('/admin', { headers: { Cookie: `jm_admin=${p}.${wrongKey}` } });
  ok(r.status === 302, 'a token signed with a different secret is rejected');

  console.log('Pages');
  r = await authed('/admin'); const dash = await r.text();
  ok(r.status === 200 && dash.includes('Dashboard'), 'dashboard loads with a session');
  ok(r.headers.get('cache-control') === 'no-store' && r.headers.get('x-frame-options') === 'DENY', 'admin pages are no-store and cannot be framed');
  ok(!dash.includes(PASS) && !dash.includes(SECRET), 'secrets never appear in page output');

  console.log('Orders and dashboard stats');
  const order = async (name, mobile, packId, qty) => (await (await fetch(`${BASE}/api/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mobile, items: [{ packId, qty }] }) })).json());
  const a1 = await order('Asha', '9876543210', 2, 2), a2 = await order('Asha K', '9876543210', 2, 1), b1 = await order('Bala', '9123456780', 6, 1);
  const d = new Database(DB, { readonly: true });
  const price = (id) => d.prepare('select price_paise p from pack_sizes where id=?').get(id).p;
  r = await authed('/admin'); const dash2 = await r.text();
  ok(dash2.includes('Total orders') && /Total orders<\/dt><dd[^>]*>3</.test(dash2), 'dashboard counts 3 orders');
  ok(/Repeat customers<\/dt><dd[^>]*>1</.test(dash2), 'dashboard counts 1 repeat customer');
  const rev = (price(2) * 3 + price(6)) / 100;
  ok(dash2.replace(/,/g, '').includes('₹' + rev), `dashboard revenue matches the database (₹${rev})`);

  console.log('Order management');
  await authed(`/api/admin/orders/${a1.orderNumber}/delivery`, { method: 'POST', body: form({ address: '1 First Street, Kangeyam 638701', _back: `/admin/orders/${a1.orderNumber}` }) });
  await authed(`/api/admin/orders/${a2.orderNumber}/delivery`, { method: 'POST', body: form({ address: '2 Second Street, Tiruppur 641601' }) });
  r = await authed(`/api/admin/orders/${a1.orderNumber}/delivery`, { method: 'POST', body: form({ address: '10 Edited Road, Kangeyam 638701' }) });
  const addr = (n) => d.prepare('select delivery_address a from orders where order_number=?').get(n).a;
  ok(addr(a1.orderNumber).startsWith('10 Edited') && addr(a2.orderNumber).startsWith('2 Second'), 'editing one order\'s address leaves the same customer\'s other order untouched');
  r = await authed(`/api/admin/orders/${a1.orderNumber}/status`, { method: 'POST', body: form({ status: 'Packed' }) });
  ok(d.prepare('select status s from orders where order_number=?').get(a1.orderNumber).s === 'Packed', 'status can be updated');
  await authed(`/api/admin/orders/${a1.orderNumber}/status`, { method: 'POST', body: form({ status: 'Bogus' }) });
  ok(d.prepare('select status s from orders where order_number=?').get(a1.orderNumber).s === 'Packed', 'invalid status is rejected');
  await authed(`/api/admin/orders/${a2.orderNumber}/status`, { method: 'POST', body: form({ status: 'Delivered' }) });
  await authed(`/api/admin/orders/${a2.orderNumber}/status`, { method: 'POST', body: form({ status: 'Pending' }) });
  ok(d.prepare('select status s from orders where order_number=?').get(a2.orderNumber).s === 'Delivered', 'a delivered order\'s status is final');
  await authed(`/api/admin/orders/${a2.orderNumber}/delivery`, { method: 'POST', body: form({ address: '99 Hacked Lane, Erode 638001' }) });
  ok(addr(a2.orderNumber).startsWith('2 Second'), 'a delivered order\'s address is locked');
  r = await authed(`/admin/orders/${a1.orderNumber}`); const od = await r.text();
  ok(r.status === 200 && od.includes('cannot be edited') && !/<input[^>]+name="(quantity|price|total)"/.test(od), 'order page offers no way to edit items or prices');
  r = await authed('/admin/orders?q=98765%2043210'); ok((await r.text()).includes(a1.orderNumber), 'orders can be searched by mobile number');
  r = await authed('/admin/orders?q=%25%27%3BDROP'); ok(r.status === 200, 'search input is handled safely');

  console.log('Customers');
  r = await authed('/admin/customers?q=9876543210'); const cl = await r.text();
  ok(cl.includes('Asha') && !cl.includes('Bala'), 'customer search by mobile finds exactly that customer');
  const cid = d.prepare("select id from customers where mobile='9876543210'").get().id;
  r = await authed(`/admin/customers/${cid}`); const cd = await r.text();
  ok(cd.includes(a1.orderNumber) && cd.includes(a2.orderNumber) && cd.includes('read-only'), 'customer page lists all their orders, read-only');

  console.log('Products, packs and uploads');
  r = await authed('/api/admin/products', { method: 'POST', body: form({ name: 'Mustard Oil', description: 'Test oil' }) });
  const pid = Number(loc(r).split('/').pop());
  ok(r.status === 303 && pid > 0, 'product created');
  const prod = () => d.prepare('select * from products where id=?').get(pid);
  ok(prod().is_active === 0, 'new product starts hidden');
  ok(!(await (await raw('/')).text()).includes('Mustard Oil'), 'hidden product is not in the shop');
  await authed(`/api/admin/products/${pid}`, { method: 'POST', body: form({ name: 'Mustard Oil', is_active: '1', sort_order: '9' }) });
  ok(prod().is_active === 0, 'cannot be shown in the shop without an active pack size');
  await authed(`/api/admin/products/${pid}/packs`, { method: 'POST', body: form({ label: '1 L', price: '350.50' }) });
  const pk = d.prepare('select * from pack_sizes where product_id=?').get(pid);
  ok(pk.price_paise === 35050, 'price entered in rupees is stored exactly in paise');
  await authed(`/api/admin/products/${pid}/packs`, { method: 'POST', body: form({ label: '1 L', price: '10' }) });
  ok(d.prepare('select count(*) n from pack_sizes where product_id=?').get(pid).n === 1, 'duplicate pack label is rejected');
  for (const bad of ['0', '-5', 'abc', '1e9', '12.345']) await authed(`/api/admin/products/${pid}/packs`, { method: 'POST', body: form({ label: 'X' + bad, price: bad }) });
  ok(d.prepare('select count(*) n from pack_sizes where product_id=?').get(pid).n === 1, 'invalid prices are rejected');
  await authed(`/api/admin/products/${pid}`, { method: 'POST', body: form({ name: 'Mustard Oil', is_active: '1', sort_order: '9' }) });
  ok(prod().is_active === 1, 'product shows in the shop once it has an active pack');
  ok((await (await raw('/')).text()).includes('Mustard Oil'), 'and appears on the storefront');

  await authed(`/api/admin/products/${pid}/packs`, { method: 'POST', body: form({ label: '2 L', price: '600' }) });
  const spare = d.prepare("select id from pack_sizes where product_id=? and label='2 L'").get(pid).id;
  await authed(`/api/admin/packs/${spare}`, { method: 'POST', body: form({ _action: 'delete' }) });
  ok(!d.prepare('select 1 from pack_sizes where id=?').get(spare), 'a pack that was never ordered is deleted');
  await authed('/api/admin/packs/2', { method: 'POST', body: form({ _action: 'delete' }) });
  ok(d.prepare('select is_active a from pack_sizes where id=2').get()?.a === 0, 'an ordered pack is taken off sale, not deleted');
  await authed('/api/admin/packs/2', { method: 'POST', body: form({ label: '1 L', price: '350', sort_order: '1', is_active: '1' }) });

  await authed("/api/admin/products", { method: "POST", body: form({ name: "Temp Oil" }) });
  const tmp = d.prepare("select id from products where name='Temp Oil'").get().id;
  await authed(`/api/admin/products/${tmp}/packs`, { method: "POST", body: form({ label: "1 L", price: "10" }) });
  await authed(`/api/admin/products/${tmp}`, { method: "POST", body: form({ _action: "delete" }) });
  ok(!d.prepare("select 1 from products where id=?").get(tmp) && !d.prepare("select 1 from pack_sizes where product_id=?").get(tmp), "a never-ordered product and its packs are deleted");
  const ordered = d.prepare("select product_id p from order_items limit 1").get().p;
  await authed(`/api/admin/products/${ordered}`, { method: "POST", body: form({ _action: "delete" }) });
  ok(d.prepare("select is_active a from products where id=?").get(ordered)?.a === 0, "an ordered product is hidden, not deleted");

  const png = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#c9962b' } }).png().toBuffer();
  const upload = (blob, name, extra = {}) => { const f = form({ name: 'Mustard Oil', sort_order: '9', is_active: '1', ...extra }); f.append('image', new File([blob], name)); return authed(`/api/admin/products/${pid}`, { method: 'POST', body: f }); };
  await upload(png, 'photo.png');
  const img = prod().image_path;
  ok(/^\/uploads\/products\/[0-9a-f-]{36}\.webp$/.test(img), 'valid photo is saved under a random name, re-encoded as WebP');
  r = await raw(img); ok(r.status === 200 && r.headers.get('content-type') === 'image/webp', 'uploaded photo is served');
  const fileCount = () => readdirSync(UP).length;
  const before = fileCount();
  await upload(Buffer.from('<?php system($_GET["c"]); ?>'), 'shell.png');
  ok(prod().image_path === img && fileCount() === before, 'a non-image renamed .png is rejected');
  await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'x.svg');
  ok(prod().image_path === img && fileCount() === before, 'SVG (script-capable) is rejected');
  const gif = await sharp({ create: { width: 300, height: 300, channels: 3, background: '#fff' } }).gif().toBuffer();
  await upload(gif, 'x.gif'); ok(prod().image_path === img && fileCount() === before, 'GIF is rejected (only JPEG, PNG, WebP)');
  await upload(Buffer.alloc(5 * 1024 * 1024, 1), 'big.png'); ok(prod().image_path === img && fileCount() === before, 'oversize file is rejected');
  const tiny = await sharp({ create: { width: 50, height: 50, channels: 3, background: '#000' } }).png().toBuffer();
  await upload(tiny, 'tiny.png'); ok(prod().image_path === img, 'too-small image is rejected');
  const oldFile = img.split('/').pop();
  await upload(png, 'second.png');
  ok(prod().image_path !== img && !existsSync(`${UP}/${oldFile}`), 'replacing a photo removes the old file');
  ok((await raw('/uploads/products/..%2F..%2Fpackage.json')).status === 404 && (await raw('/uploads/products/x.webp')).status === 404, 'upload route refuses path traversal and unknown names');

  console.log('Hiding products keeps history');
  const stat = d.prepare('select count(*) n from order_items').get().n;
  await authed(`/api/admin/packs/${pk.id}`, { method: 'POST', body: form({ label: '1 L', price: '350.50' }) });
  ok(prod().is_active === 0, 'switching off the last pack hides the product automatically');
  ok(d.prepare('select count(*) n from order_items').get().n === stat, 'order history is unaffected');

  console.log('Logout');
  r = await authed('/api/admin/logout', { method: 'POST', body: form({}) });
  ok(r.status === 303 && /jm_admin=;|Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(r.headers.get('set-cookie') ?? ''), 'logout clears the session cookie');

  console.log('Login throttling');
  for (let i = 0; i < 6; i++) r = await raw('/api/admin/login', { method: 'POST', body: form({ username: USER, password: 'bad' + i }) });
  r = await raw('/api/admin/login', { method: 'POST', body: form({ username: USER, password: PASS }) });
  ok(!(r.headers.get('set-cookie') ?? '').includes('jm_admin='), 'too many failed attempts locks login, even with the right password');

  d.close();
  console.log(`\nAll ${passed} checks passed.`);
} catch (e) {
  console.error('\nFAILED:', e.message);
  process.exitCode = 1;
} finally {
  db?.close();
  const exited = new Promise((r) => server.once('exit', r));
  server.kill(); await exited;
  for (const s of ['', '-wal', '-shm']) { try { rmSync(DB + s, { force: true }); } catch {} }
  try { rmSync(UP, { recursive: true, force: true }); } catch {}
}
