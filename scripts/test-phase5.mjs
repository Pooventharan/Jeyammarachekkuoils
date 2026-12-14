// Phase 5 tests: PWA files, service-worker cache isolation (run in a sandbox), and a final business-rule sweep.
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import sharp from 'sharp';
const SW_VERSION = /const VERSION = '([^']+)'/.exec((await import('node:fs')).readFileSync('public/sw.js', 'utf8'))[1]; // follows the worker's own version

let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed++; console.log('  ✓', m); };

// ---------------------------------------------------------------- service worker sandbox
const ORIGIN = 'https://shop.example';
function makeWorld() {
  const stores = new Map(), puts = [], reads = [];
  const keyOf = (r) => (typeof r === 'string' ? new URL(r, ORIGIN).href : r.url);
  class MemCache {
    constructor(name) { this.name = name; if (!stores.has(name)) stores.set(name, new Map()); this.m = stores.get(name); }
    async match(r) { reads.push(keyOf(r)); const v = this.m.get(keyOf(r)); return v ? v.clone() : undefined; }
    async put(r, res) { puts.push({ cache: this.name, url: keyOf(r) }); this.m.set(keyOf(r), res); }
    async add(r) { const res = await world.fetch(r); if (!res.ok) throw new Error('bad'); await this.put(r, res); }
    async addAll(rs) { for (const r of rs) await this.add(r); }
    async keys() { return [...this.m.keys()].map((url) => ({ url })); }
    async delete(r) { return this.m.delete(typeof r === 'string' ? r : r.url); }
  }
  const world = {
    net: () => { throw new TypeError('offline'); },
    fetch: async (r) => world.net(r),
    puts, reads, stores, handlers: {},
    caches: {
      open: async (n) => new MemCache(n),
      match: async (r) => { for (const m of stores.values()) { const v = m.get(keyOf(r)); if (v) return v.clone(); } },
      keys: async () => [...stores.keys()],
      delete: async (n) => stores.delete(n),
    },
  };
  const self = { location: { origin: ORIGIN }, addEventListener: (t, f) => { world.handlers[t] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} } };
  // Browsers resolve relative URLs against the site; Node has no base, so the sandbox's Request does it.
  class SiteRequest extends Request { constructor(u, init) { super(typeof u === 'string' && u.startsWith('/') ? ORIGIN + u : u, init); } }
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, caches: world.caches, fetch: (r) => world.fetch(r), Request: SiteRequest, Response, URL, Promise, console });
  const req = (path, { method = 'GET', mode = 'navigate', origin = ORIGIN } = {}) => ({ url: origin + path, method, mode, headers: new Headers() });
  world.run = async (type, request) => { let p; const e = { request, respondWith: (x) => { p = x; }, waitUntil: (x) => { p = x; } }; world.handlers[type](e); return p === undefined ? undefined : await p; };
  world.req = req;
  world.page = (body = '<html>page</html>', headers = { 'Cache-Control': 'public, max-age=0' }, status = 200) => new Response(body, { status, headers });
  return world;
}
const OFFLINE_HTML = '<link rel="stylesheet" href="/_astro/offline.abc.css"><h1>You are offline</h1>';
async function installed() {
  const w = makeWorld();
  w.net = async (r) => { const u = new URL(r.url ?? r, ORIGIN).pathname; return u === '/offline' ? w.page(OFFLINE_HTML) : u.startsWith('/_astro/') ? new Response('css') : new Response('x'); };
  w.stores.set('jm-static-v0', new Map()); w.stores.set('some-old-cache', new Map());
  await w.run('install', undefined); await w.run('activate', undefined);
  w.puts.length = 0; w.reads.length = 0;
  return w;
}

console.log('Service worker (sandbox)');
{
  const w = await installed();
  ok(w.stores.get(`jm-static-${SW_VERSION}`).has(ORIGIN + '/offline') && w.stores.get(`jm-static-${SW_VERSION}`).has(ORIGIN + '/_astro/offline.abc.css'), 'install precaches the offline page and its stylesheet');
  ok(!w.stores.has('jm-static-v0') && !w.stores.has('some-old-cache'), 'activate removes old caches');
}
{
  const PRIVATE_PATHS = ['/api/orders', '/api/orders/JM-ABCDE-FGHJK/delivery', '/api/admin/products', '/checkout', '/checkout/', '/checkout?x=1', '/order/JM-ABCDE-FGHJK', '/admin', '/admin/', '/admin/orders/JM-ABCDE-FGHJK', '/admin/login', '//admin/orders', '/admin//customers'];
  for (const p of PRIVATE_PATHS) {
    const w = await installed();
    w.net = async () => w.page('<html>SECRET customer 9876543210</html>', { 'Cache-Control': 'public, max-age=600' }); // even if a server wrongly allowed caching
    const res = await w.run('fetch', w.req(p));
    ok((await res.text()).includes('SECRET') && w.puts.length === 0, `online navigation to ${p} is passed through and never stored`);
  }
  for (const p of ['/checkout', '/order/JM-ABCDE-FGHJK', '/admin/orders', '/api/admin/x']) {
    const w = await installed();
    w.net = async () => { throw new TypeError('offline'); }; // the device has no connection
    await (await w.caches.open(`jm-runtime-${SW_VERSION}`)).put(w.req(p), w.page('<html>POISONED stale private copy</html>')); w.puts.length = 0; w.reads.length = 0;
    const res = await w.run('fetch', w.req(p)); const body = await res.text();
    ok(body.includes('offline') && !body.includes('POISONED') && !w.reads.includes(ORIGIN + p), `offline ${p}: shows the generic offline page, never a stored copy`);
  }
  const w = await installed(); w.net = async () => w.page('{"orders":[1]}');
  ok(await w.run('fetch', w.req('/api/orders/JM-ABCDE-FGHJK', { mode: 'cors' })) === undefined && w.puts.length === 0, 'API fetches bypass the worker entirely');
  for (const m of ['POST', 'PATCH', 'PUT', 'DELETE']) ok(await w.run('fetch', w.req('/api/orders', { method: m, mode: 'cors' })) === undefined, `${m} requests are never intercepted`);
  for (const p of ['/api/admin/login', '/api/orders', '/']) ok(await w.run('fetch', w.req(p, { method: 'POST', mode: 'navigate' })) === undefined, `a form POST navigation to ${p} is never intercepted`);
}
{
  const w = await installed();
  w.net = async () => w.page('<html>home</html>');
  const online = await w.run('fetch', w.req('/'));
  ok((await online.text()) === '<html>home</html>' && w.puts.some((x) => x.url === ORIGIN + '/'), 'public home page is cached after a successful load');
  w.net = async () => { throw new TypeError('offline'); };
  ok((await (await w.run('fetch', w.req('/'))).text()) === '<html>home</html>', 'public home page is served from cache when offline');
  const unknown = await w.run('fetch', w.req('/products/never-visited'));
  ok((await unknown.text()).includes('offline'), 'a page never visited shows the offline page');
}
{
  const w = await installed();
  w.net = async () => w.page('<html>x</html>', { 'Cache-Control': 'no-store' }); await w.run('fetch', w.req('/'));
  ok(w.puts.length === 0, 'a public page the server marks no-store is not cached');
  w.net = async () => w.page('<html>x</html>', { 'Cache-Control': 'private' }); await w.run('fetch', w.req('/credits'));
  ok(w.puts.length === 0, 'a response marked private is not cached');
  w.net = async () => w.page('missing', {}, 404); await w.run('fetch', w.req('/products/gone'));
  ok(w.puts.length === 0, 'error responses are not cached');
  w.net = async () => w.page('<html>x</html>'); await w.run('fetch', w.req('/some/other/page'));
  ok(w.puts.length === 0, 'only the shop, product and credits pages are ever cached');
}
{
  const w = await installed();
  w.net = async () => new Response('body{}', { headers: { 'Cache-Control': 'public, max-age=31536000' } });
  for (const p of ['/_astro/app.123.css', '/images/hero.webp', '/uploads/products/0f0f0f0f-0f0f-0f0f-0f0f-0f0f0f0f0f0f.webp', '/icons/icon-192.png']) {
    await w.run('fetch', w.req(p, { mode: 'no-cors' }));
    ok(w.puts.some((x) => x.url === ORIGIN + p), `static file ${p} is cached`);
  }
  ok(await w.run('fetch', w.req('/sw.js', { mode: 'no-cors' })) === undefined, 'the worker script itself is never cached by the worker');
  ok(await w.run('fetch', w.req('/admin/x.css', { mode: 'no-cors' })) === undefined && w.puts.every((x) => !x.url.includes('/admin')), 'nothing under /admin is cached, even static-looking files');
  ok(await w.run('fetch', w.req('/x', { origin: 'https://evil.example', mode: 'no-cors' })) === undefined, 'other websites are never intercepted');
  const f = await w.run('fetch', w.req('/css2?family=Young+Serif', { origin: 'https://fonts.googleapis.com', mode: 'no-cors' }));
  ok(f !== undefined, 'web fonts are cached so the shop keeps its look offline');
}

// ---------------------------------------------------------------- real server
const DB = './data/test-phase5.db', PORT = 4397, BASE = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, DATABASE_PATH: DB, HOST: '127.0.0.1', PORT: String(PORT), ADMIN_USERNAME: '', ADMIN_PASSWORD: '', SESSION_SECRET: '' };
for (const s of ['', '-wal', '-shm']) rmSync(DB + s, { force: true });
execFileSync('node', ['scripts/seed.mjs'], { env, stdio: 'ignore' });
const server = spawn('node', ['dist/server/entry.mjs'], { env, stdio: 'ignore' });
const get = (p, init) => fetch(BASE + p, { redirect: 'manual', ...init });
try {
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/'); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }

  console.log('PWA files');
  let r = await get('/manifest.webmanifest'); const mf = await r.json();
  ok(r.status === 200 && /manifest\+json|json/.test(r.headers.get('content-type')), 'manifest.webmanifest is served as JSON');
  ok(mf.display === 'standalone' && mf.theme_color === '#3d2010' && mf.start_url === '/' && mf.scope === '/' && mf.name && mf.short_name, 'manifest is standalone with the dark wood theme colour');
  for (const ic of mf.icons) {
    const res = await get(ic.src); const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata(); const [w, h] = ic.sizes.split('x').map(Number);
    ok(res.status === 200 && meta.width === w && meta.height === h, `icon ${ic.src} is ${ic.sizes} (${ic.purpose})`);
  }
  ok(mf.icons.some((i) => i.sizes === '192x192') && mf.icons.some((i) => i.sizes === '512x512') && mf.icons.some((i) => i.purpose === 'maskable'), 'manifest has 192, 512 and maskable icons');
  r = await get('/sw.js'); const swCC = r.headers.get('cache-control') ?? '';
  ok(r.status === 200 && /javascript/.test(r.headers.get('content-type')), 'service worker is served as JavaScript from the site root');
  ok(!/max-age=(?!0\b)\d+/.test(swCC) && !/immutable/.test(swCC), `service worker is not cached for long (${swCC || 'no cache header'})`);
  r = await get('/offline'); const off = await r.text();
  ok(r.status === 200 && off.includes("You're offline") && !/<script/i.test(off), 'offline page exists and needs no scripts');
  const home = await (await get('/')).text();
  ok(/rel="manifest" href="\/manifest.webmanifest"/.test(home) && home.includes("serviceWorker") && home.includes('/sw.js'), 'home page links the manifest and registers the worker');
  ok(home.includes('apple-touch-icon') && home.includes('name="theme-color"'), 'home page declares the touch icon and theme colour');
  const adminPage = await get('/admin/login'); const adminHtml = await adminPage.text();
  ok(!adminHtml.includes('/sw.js'), 'admin pages do not register the worker');

  console.log('Server cache headers');
  for (const p of ['/checkout', '/order/JM-ABCDE-FGHJK', '/admin/login', '/api/orders']) { r = await get(p); ok(r.headers.get('cache-control') === 'no-store', `${p} is Cache-Control: no-store`); }
  r = await get('/'); ok(r.headers.get('cache-control') !== 'no-store', 'public shop pages are not marked no-store');

  console.log('Business rules sweep');
  for (const p of ['/login', '/register', '/signup', '/account', '/profile', '/my-orders', '/api/login', '/api/register', '/api/signup', '/api/customers']) { r = await get(p); ok(r.status === 404 || r.status === 405, `rule 1: no customer account route at ${p}`); }
  const co = await (await get('/checkout')).text();
  const inputs = [...co.matchAll(/<input[^>]*>/g)].map((m) => m[0]).filter((t) => !/type="hidden"/.test(t));
  ok(inputs.length === 2 && inputs.some((t) => /name="name"/.test(t)) && inputs.some((t) => /name="mobile"/.test(t)), 'rule 8: checkout asks only for name and mobile number');
  ok(!/type="password"|name="address"|name="email"/.test(co), 'rules 1, 8, 9: checkout has no password, email or address fields');
  const dbr = new Database(DB, { readonly: true });
  const cols = dbr.prepare("select name from pragma_table_info('customers')").all().map((c) => c.name);
  ok(!cols.some((c) => /pass|email|token|secret/i.test(c)), `rule 1: customers table holds no credentials (${cols.join(', ')})`);
  ok(dbr.prepare("select sql from sqlite_master where name='customers'").get().sql.includes('UNIQUE'), 'rules 2, 3: mobile number is unique in the database');
  const oc = dbr.prepare("select name from pragma_table_info('orders')").all().map((c) => c.name);
  ok(['delivery_address', 'delivery_landmark', 'delivery_instructions', 'customer_name', 'customer_mobile'].every((c) => oc.includes(c)), 'rules 5, 6: every order carries its own delivery and customer snapshot columns');
  const trig = dbr.prepare("select name from sqlite_master where type='trigger'").all().map((t) => t.name);
  ok(['order_items_no_update', 'order_items_no_delete', 'orders_no_delete', 'orders_frozen_fields', 'orders_delivery_active_only'].every((t) => trig.includes(t)), 'rule 7: immutability triggers are installed in the database');
  dbr.close();
  const placed = await (await fetch(`${BASE}/api/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Rule Check', mobile: '9000000001', items: [{ packId: 1, qty: 1 }] }) })).json();
  const page = await (await get(`/order/${placed.orderNumber}`, { headers: { Cookie: 'jm_lang=en' } })).text();
  ok(page.includes('Order confirmed') && page.includes('name="address"'), 'rule 9: delivery details are requested only on the post-confirmation page');
  console.log(`\nAll ${passed} checks passed.`);
} catch (e) {
  console.error('\nFAILED:', e.message); process.exitCode = 1;
} finally {
  const exited = new Promise((r) => server.once('exit', r)); server.kill(); await exited;
  for (const s of ['', '-wal', '-shm']) { try { rmSync(DB + s, { force: true }); } catch {} }
}
