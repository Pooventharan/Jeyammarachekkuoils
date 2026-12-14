import { openDb } from './init-db.mjs';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';

const path = './data/verify.db';
rmSync(path, { force: true });
const db = openDb(path);
const throws = (fn, msg) => assert.throws(fn, /constraint|immutable|locked|cannot|CHECK|UNIQUE/i, msg);

const cust = db.prepare('INSERT INTO customers (mobile,name) VALUES (?,?)');
cust.run('9876543210', 'Test');
throws(() => cust.run('9876543210', 'Dup'), 'duplicate mobile rejected');
throws(() => cust.run('12345', 'Bad'), 'invalid mobile rejected');

db.prepare("INSERT INTO orders (order_number,customer_id,customer_name,customer_mobile,total_paise) VALUES ('JM-1',1,'Test','9876543210',1000)").run();
db.prepare("INSERT INTO order_items (order_id,product_name,pack_label,unit_price_paise,quantity,line_total_paise) VALUES (1,'X','1 L',500,2,1000)").run();

throws(() => db.prepare('UPDATE order_items SET quantity=3 WHERE id=1').run(), 'items immutable');
throws(() => db.prepare('DELETE FROM order_items WHERE id=1').run(), 'items undeletable');
throws(() => db.prepare('DELETE FROM orders WHERE id=1').run(), 'orders undeletable');
throws(() => db.prepare('UPDATE orders SET total_paise=1 WHERE id=1').run(), 'total frozen');
throws(() => db.prepare("UPDATE orders SET customer_name='Z' WHERE id=1").run(), 'name snapshot frozen');
db.prepare("UPDATE orders SET delivery_address='12 Main St' WHERE id=1").run();
db.prepare("UPDATE orders SET status='Delivered' WHERE id=1").run();
throws(() => db.prepare("UPDATE orders SET delivery_address='New' WHERE id=1").run(), 'closed order address locked');

db.close();
rmSync(path, { force: true });
rmSync(path + '-wal', { force: true });
rmSync(path + '-shm', { force: true });
console.log('Phase 1 DB rules verified.');
