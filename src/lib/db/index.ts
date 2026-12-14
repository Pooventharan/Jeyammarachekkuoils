import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import schema from './schema.sql?raw';

let db: Database.Database | undefined;

export function getDb(): Database.Database {
  if (db) return db;
  const path = process.env.DATABASE_PATH ?? './data/jeyam.db';
  mkdirSync(dirname(path), { recursive: true });
  db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(schema);
  // Databases created before the Tamil descriptions existed get the column added once.
  if (!(db.prepare("SELECT 1 FROM pragma_table_info('products') WHERE name = 'description_ta'").get())) db.exec('ALTER TABLE products ADD COLUMN description_ta TEXT');
  return db;
}
