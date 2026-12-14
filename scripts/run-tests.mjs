// Builds the site, then runs every automated check. Exits non-zero if any suite fails.
import { spawnSync } from 'node:child_process';

const suites = [
  ['Build', ['npx', 'astro', 'build']],
  ['Phase 1: database rules', ['node', 'scripts/verify-phase1.mjs']],
  ['Phase 3: checkout and customers', ['node', 'scripts/test-phase3.mjs']],
  ['Phase 4: admin panel', ['node', 'scripts/test-phase4.mjs']],
  ['Phase 5: PWA, cache isolation, business rules', ['node', 'scripts/test-phase5.mjs']],
  ['Language: Tamil default, English switch', ['node', 'scripts/test-i18n.mjs']],
];
const results = [];
for (const [name, [cmd, ...args]] of suites) {
  console.log(`\n=== ${name} ===`);
  const r = spawnSync(cmd, args, { stdio: name === 'Build' ? 'ignore' : 'inherit', shell: process.platform === 'win32' });
  results.push([name, r.status === 0]);
  if (r.status !== 0 && name === 'Build') { console.log('Build failed.'); break; }
}
console.log('\n=== Summary ===');
for (const [n, okay] of results) console.log(`${okay ? 'PASS' : 'FAIL'}  ${n}`);
process.exit(results.every(([, okay]) => okay) && results.length === suites.length ? 0 : 1);
