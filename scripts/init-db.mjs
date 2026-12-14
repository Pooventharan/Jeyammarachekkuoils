import Database from 'better-sqlite3';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDb(path = process.env.DATABASE_PATH ?? './data/jeyam.db') {
  mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(readFileSync(new URL('../src/lib/db/schema.sql', import.meta.url), 'utf8'));
  // Databases created before the Tamil descriptions existed get the column added once.
  if (!(db.prepare("SELECT 1 FROM pragma_table_info('products') WHERE name = 'description_ta'").get())) db.exec('ALTER TABLE products ADD COLUMN description_ta TEXT');
  return db;
}

if (import.meta.url === new URL(process.argv[1], 'file:///').href || process.argv[1]?.endsWith('init-db.mjs')) {
  const db = openDb();
  console.log('Database ready. Tables:', db.prepare("select name from sqlite_master where type='table' and name not like 'sqlite_%'").all().map(r => r.name).join(', '));
}
