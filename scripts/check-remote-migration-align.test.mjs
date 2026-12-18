import { test } from 'vitest';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const canonical = readdirSync('supabase/migrations').filter(f => f.endsWith('.sql'));
const groups = [
  ['20261115_rls_initplan_and_fk_indexes.sql', 'rls_initplan_and_fk_indexes', 3],
  ['20261115_studios_members.sql', 'studios_members', 4],
];
function run(names) {
  const dir = mkdtempSync(join(tmpdir(), 'migration-align-'));
  try {
    const file = join(dir, 'remote.json');
    writeFileSync(file, JSON.stringify(names.map(name => ({ name }))));
    return spawnSync(process.execPath, ['scripts/check-remote-migration-align.mjs', file], { encoding: 'utf8' });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
test('complete canonical migration history passes', () => {
  assert.equal(run(canonical).status, 0);
});
for (const [file, prefix, count] of groups) {
  const rest = canonical.filter(f => f !== file);
  const parts = Array.from({ length: count }, (_, i) => prefix + '_part' + (i + 1));
  test(prefix + ' complete historical split passes', () => {
    assert.equal(run([...rest, ...parts]).status, 0);
  });
  test(prefix + ' incomplete historical split fails', () => {
    const result = run([...rest, ...parts.slice(0, -1)]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /incomplete split migration/);
  });
}
test('unknown remote migration fails', () => {
  assert.equal(run([...canonical, 'unknown_fixture']).status, 1);
});
