import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SCHEDULE_DAYS,
  prevalidateSchedule,
  scheduleHashes,
  vaultForDay,
} from '../shared/schedule';
import { DAILY_VAULT_RULES, validateDailyMetrics } from '../shared/race';

void test('the Dec 8-20 launch schedule is fully verified', () => {
  const rows = prevalidateSchedule();
  assert.equal(rows.length, 13);
  assert.deepEqual(
    rows.map((row) => row.dayKey),
    SCHEDULE_DAYS
  );
  for (const row of rows) {
    assert.equal(row.error, null, `${row.dayKey}: ${row.error}`);
    const metrics = row.vault.metrics;
    assert.ok(metrics.par !== null);
    assert.ok(metrics.par >= DAILY_VAULT_RULES.parMin);
    assert.ok(metrics.par <= DAILY_VAULT_RULES.parMax);
    assert.ok(
      metrics.optimalSolutions <= DAILY_VAULT_RULES.maxOptimalSolutions
    );
    assert.ok(
      metrics.nearOptimalSolutions <= DAILY_VAULT_RULES.maxNearOptimalSolutions
    );
    assert.ok(metrics.decoyBranches >= DAILY_VAULT_RULES.minDecoyBranches);
    assert.equal(metrics.difficulty, 'Brutal', row.dayKey);
    assert.equal(
      new Set(metrics.bestRoute.slice(0, 3).map(({ x, y }) => `${x},${y}`))
        .size,
      3,
      row.dayKey
    );
    assert.deepEqual(
      new Set(row.vault.layout.security?.map((tile) => tile.kind)),
      new Set(['shutter', 'turnstile', 'hole', 'mine'])
    );
    assert.ok(row.vault.layout.walls.length <= 32, row.dayKey);
    assert.ok(row.vault.layout.lasers.length >= 2, row.dayKey);
    assert.ok(row.vault.layout.guards.length > 0);
    assert.equal(
      row.vault.layout.guards.filter((guard) => guard.kind === 'dog').length,
      1,
      row.dayKey
    );
    for (const guard of row.vault.layout.guards) {
      assert.ok(
        new Set(guard.frames.map(({ x, y }) => `${x},${y}`)).size >= 4,
        row.dayKey
      );
    }
    assert.equal(validateDailyMetrics(row.vault), null);
  }
});

void test('launch vault hashes are unique after symmetry normalization', () => {
  const hashes = scheduleHashes();
  assert.equal(hashes.length, 13);
  assert.equal(new Set(hashes.map((row) => row.hash)).size, hashes.length);
});

void test('vaultForDay is deterministic and never reaches into the future', () => {
  const first = vaultForDay('2026-12-15');
  const second = vaultForDay('2026-12-15');
  assert.equal(first.hash, second.hash);
  assert.equal(first.dayKey, '2026-12-15');
  assert.equal(first.caseNumber, 8);
  const next = vaultForDay('2026-12-16');
  assert.notEqual(first.hash, next.hash);
});
