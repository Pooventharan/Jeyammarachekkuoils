// Language checks against the built server on a throwaway database: Tamil by default, English on request.
import { spawn, execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

const DB = './data/test-i18n.db', PORT = 4396, BASE = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, DATABASE_PATH: DB, HOST: '127.0.0.1', PORT: String(PORT), ADMIN_USERNAME: '', ADMIN_PASSWORD: '', SESSION_SECRET: '' };
for (const s of ['', '-wal', '-shm']) rmSync(DB + s, { force: true });
execFileSync('node', ['scripts/seed.mjs'], { env, stdio: 'ignore' });
const server = spawn('node', ['dist/server/entry.mjs'], { env, stdio: 'ignore' });
let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed++; console.log('  ✓', m); };
const get = (p, lang) => fetch(BASE + p, { redirect: 'manual', headers: lang ? { Cookie: `jm_lang=${lang}` } : {} });
const TAMIL = /[஀-௿]/;

try {
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/'); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }

  console.log('Default is Tamil');
  let r = await get('/'); let html = await r.text();
  ok(/<html lang="ta"/.test(html) && html.includes('இப்போதே ஆர்டர் செய்ய') && html.includes('கடலை எண்ணெய்'), 'home page is Tamil with no cookie');
  ok(r.headers.get('content-language') === 'ta' && /cookie/i.test(r.headers.get('vary') ?? ''), 'response says Content-Language: ta and Vary: Cookie');
  ok(html.includes('வெயிலில் காயவைத்த') === false, 'home page does not dump long descriptions');
  ok(html.includes('500 மி.லி') && html.includes('15 லிட்டர் டின்'), 'pack sizes are shown in Tamil');
  html = await (await get('/', 'xx')).text();
  ok(/<html lang="ta"/.test(html), 'an unknown language cookie falls back to Tamil');

  console.log('English on request');
  html = await (await get('/', 'en')).text();
  ok(/<html lang="en"/.test(html) && html.includes('Order now') && html.includes('Groundnut Oil') && html.includes('500 ml'), 'home page is English with jm_lang=en');
  ok(html.includes('கடலை எண்ணெய்'), 'English page still shows the Tamil product name as the second line');

  console.log('Switcher');
  r = await get('/api/lang?to=en&next=%2Fproducts%2Fsesame-oil');
  const sc = r.headers.get('set-cookie') ?? '';
  ok(r.status === 303 && r.headers.get('location') === '/products/sesame-oil' && /jm_lang=en/.test(sc) && /Max-Age=\d{6,}/i.test(sc), 'switching sets a one-year cookie and returns to the same page');
  ok(r.headers.get('cache-control') === 'no-store', 'the switch endpoint is never cached');
  for (const bad of ['https://evil.example/', '//evil.example/', '/\\evil.example', 'javascript:alert(1)']) {
    r = await get(`/api/lang?to=ta&next=${encodeURIComponent(bad)}`);
    ok(r.status === 303 && r.headers.get('location') === '/', `unsafe redirect target is refused: ${bad}`);
  }
  r = await get('/api/lang?to=fr'); ok(!/jm_lang=/.test(r.headers.get('set-cookie') ?? ''), 'an unsupported language is not stored');
  ok(html.includes('/api/lang?to=ta') && html.includes('/api/lang?to=en') && html.includes('aria-current="true"'), 'every page has a Tamil and an English link, with the current one marked');

  console.log('Product page, checkout, order, errors');
  const ta = await (await get('/products/sesame-oil')).text(), en = await (await get('/products/sesame-oil', 'en')).text();
  ok(ta.includes('மரச்செக்கில் மெதுவாக ஆட்டிய பொன்னிற நல்லெண்ணெய்') && !ta.includes('Golden gingelly oil pressed'), 'product description is Tamil by default');
  ok(en.includes('Golden gingelly oil pressed') && !en.includes('மரச்செக்கில் மெதுவாக ஆட்டிய'), 'product description is English on request');
  ok(ta.includes('செறிவான, வறுத்த மணம்') && en.includes('Rich and toasty'), 'taste and best-for notes translate');
  const coTa = await (await get('/checkout')).text(), coEn = await (await get('/checkout', 'en')).text();
  ok(coTa.includes('உங்கள் பெயர்') && coTa.includes('மொபைல் எண்') && coEn.includes('Your name') && coEn.includes('Mobile number'), 'checkout fields translate');
  for (const html of [coTa, coEn]) {
    const inputs = [...html.matchAll(/<input[^>]*>/g)].map((m) => m[0]).filter((t) => !/type="hidden"/.test(t));
    ok(inputs.length === 2, 'checkout still has exactly two inputs (name, mobile)');
  }
  const placed = await (await fetch(`${BASE}/api/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Lang Check', mobile: '9000000002', items: [{ packId: 1, qty: 1 }] }) })).json();
  const oTa = await (await get(`/order/${placed.orderNumber}`)).text(), oEn = await (await get(`/order/${placed.orderNumber}`, 'en')).text();
  ok(oTa.includes('ஆர்டர் உறுதி செய்யப்பட்டது') && oTa.includes('நிலுவையில் உள்ளது') && oTa.includes('கடலை எண்ணெய்'), 'order page is Tamil: heading, status and product name');
  ok(oEn.includes('Order confirmed') && oEn.includes('Pending') && oEn.includes('Groundnut Oil'), 'order page is English on request');
  r = await get('/no-such-page'); ok(r.status === 404 && TAMIL.test(await r.text()), '404 page is Tamil by default');
  r = await get('/offline'); const off = await r.text();
  ok(TAMIL.test(off) && off.includes("You're offline"), 'offline page shows both Tamil and English (it is cached, so it cannot pick one)');

  console.log('Data and rules');
  const db = new Database(DB, { readonly: true });
  const row = db.prepare("select product_name, pack_label from order_items limit 1").get();
  ok(row.product_name === 'Marachekku Groundnut Oil' && !TAMIL.test(row.pack_label), 'the order snapshot keeps the original English name and pack label');
  ok(db.prepare("select count(*) n from products where description_ta is not null and is_active = 1").get().n === 4, 'all four oils on sale have a Tamil description');
  db.close();
  r = await get('/'); ok(r.headers.get('cache-control') !== 'no-store', 'language does not turn public pages into no-store');

  console.log(`\nAll ${passed} checks passed.`);
} catch (e) { console.error('\nFAILED:', e.message); process.exitCode = 1; }
finally {
  const exited = new Promise((r) => server.once('exit', r));
  server.kill();
  await exited;
  for (const s of ['', '-wal', '-shm']) { try { rmSync(DB + s, { force: true }); } catch {} }
}
