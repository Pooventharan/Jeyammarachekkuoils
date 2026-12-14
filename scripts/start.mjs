// Production entry: seeds the sample catalog once (only when the database file does not exist yet), then starts the server.
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const dbPath = process.env.DATABASE_PATH ?? './data/jeyam.db';
if (!existsSync(dbPath)) {
  console.log('No database found, creating it and loading the starter catalog.');
  const r = spawnSync(process.execPath, ['scripts/seed.mjs'], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
await import('../dist/server/entry.mjs');
