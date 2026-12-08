import assert from 'node:assert/strict';
import test from 'node:test';
import { crewVault, crewVaults } from '../shared/crew';
import { createInitialPlayState } from '../shared/engine';
import {
  asFloor,
  emptyLayout,
  isRecord,
  parseLayout,
  PRESET_VAULT_TITLES,
  type VaultLayout,
  validateSolution,
  vaultContents,
} from '../shared/layout';
import {
  analyzeVault,
  LEGACY_VAULT_RULES,
  RACE_RULES,
  raceRankKey,
  trainingVault,
  vaultDifficultyStars,
} from '../shared/race';
import { vaultForDay } from '../shared/schedule';
import { readStored, storeKeys, type StoredAttempt } from './communityStore';
import { postKeys } from './core/post';
import {
  attemptIdOf,
  attemptStatus,
  caughtPrefix,
  createHarness,
  playRoute,
  user,
  type Harness,
} from './testing/raceHarness';

const DAY = '2026-12-08';
const PLAYER_LAYOUT: VaultLayout = {
  ...emptyLayout(),
  start: { x: 1, y: 0 },
  loot: { x: 1, y: 2 },
  exit: { x: 6, y: 4 },
  walls: ['###.###.', '.#######', '.######.'].flatMap((row, index) =>
    [...row].flatMap((tile, x) =>
      tile === '#' ? [{ x, y: index * 2 + 1 }] : []
    )
  ),
  lasers: [{ x: 4, y: 2, period: 3, onSteps: [1] }],
};
const PROOF = [
  { x: 2, y: 0 },
  { x: 3, y: 0 },
  { x: 3, y: 1 },
  { x: 3, y: 2 },
  { x: 2, y: 2 },
  { x: 1, y: 2 },
  { x: 0, y: 2 },
  { x: 0, y: 3 },
  ...Array.from({ length: 7 }, (_, x) => ({ x, y: 4 })),
];
const PUBLISH = {
  title: PRESET_VAULT_TITLES[0],
  layout: PLAYER_LAYOUT,
  solution: PROOF,
};

function record(value: unknown): Record<string, unknown> {
  assert.ok(isRecord(value));
  return value;
}

async function start(harness: Harness, mode = 'race', vaultId?: string) {
  const response = await harness.call('POST', '/api/begin-attempt', {
    mode,
    vaultId,
  });
  assert.equal(response.status, 200, String(response.body.message));
  const id = attemptIdOf(response.body);
  assert.ok(id);
  return id;
}

function finish(harness: Harness, id: string) {
  return harness.call('POST', '/api/finish-attempt', { attemptId: id });
}

void test('caught attempts and hints count; the first clear uses the server’s terminal move time', async () => {
  const harness = createHarness();
  const daily = vaultForDay(DAY);
  const caught = caughtPrefix(daily.layout);
  assert.ok(caught);
  const first = await start(harness);
  harness.advance(5_000);
  assert.equal(
    attemptStatus((await playRoute(harness, first, caught)).body),
    'caught'
  );
  harness.advance(33_000);
  const failed = await finish(harness, first);
  assert.equal(failed.body.result, 'caught');
  assert.equal(failed.body.elapsedMs, 5_000);
  assert.equal(record(failed.body.entry).penaltyMs, 10_000);

  const second = await start(harness);
  const hint = await harness.call('POST', '/api/hint', { attemptId: second });
  assert.equal(hint.body.penaltyMs, 30_000);
  harness.advance(36_000);
  assert.equal(
    attemptStatus(
      (await playRoute(harness, second, daily.metrics.bestInputs)).body
    ),
    'cleared'
  );
  const clearedAt = harness.now();
  harness.advance(15_000);
  const [clear, retry] = await Promise.all([
    finish(harness, second),
    finish(harness, second),
  ]);
  assert.equal(clear.body.result, 'cleared');
  assert.deepEqual(clear.body.entry, retry.body.entry);
  const entry = record(clear.body.entry);
  assert.equal(entry.clearedAt, clearedAt);
  assert.equal(entry.totalMs, 41_000);
  assert.equal(entry.attempts, 2);
  assert.equal(entry.penaltyMs, 30_000);
  assert.equal(await harness.memory.redis.zCard(storeKeys.dayScores(DAY)), 1);
  const board = record(clear.body.leaderboard);
  assert.equal(board.plays, 1);
  assert.equal(board.clears, 1);
  assert.equal(board.crowdVisible, true);
  assert.ok(Array.isArray(board.rows) && board.rows.length === 1);
  assert.equal(record(board.rows[0]).rank, 1);
  assert.equal(record(board.you).rank, 1);
  assert.equal(
    (await harness.call('POST', '/api/begin-attempt', { mode: 'race' })).status,
    409
  );
  assert.equal(harness.comments.length, 0);
});

void test('a lost connection resumes one Redis attempt; simultaneous starts and duplicate moves are safe', async () => {
  const harness = createHarness();
  const reloaded = createHarness(harness.memory);
  const [id, duplicate] = await Promise.all([start(harness), start(reloaded)]);
  assert.equal(id, duplicate);
  const daily = vaultForDay(DAY);
  const target = daily.metrics.bestInputs[0];
  const request = { attemptId: id, target, turn: 0 };
  const [first, again] = await Promise.all([
    harness.call('POST', '/api/attempt-move', request),
    reloaded.call('POST', '/api/attempt-move', request),
  ]);
  assert.equal(first.status, 200);
  assert.equal(again.status, 200);
  const init = await reloaded.call('GET', '/api/init');
  const open = record(record(init.body.entry).openAttempt);
  assert.equal(open.id, id);
  assert.equal(record(open.state).turn, 1);
  assert.equal(
    await reloaded.memory.redis
      .hGetAll(storeKeys.dayStats(DAY))
      .then((stats) => stats.plays),
    '1'
  );
  assert.equal(harness.memory.activeTransactions(), 0);
});

void test('ranked moves allow waits beside a dog and keep already recorded catches', async () => {
  const harness = createHarness();
  const id = await start(harness);
  const key = storeKeys.attempt(id);
  const stored = await readStored<StoredAttempt>(harness.memory.redis, key);
  assert.ok(stored);
  const layout: VaultLayout = {
    ...emptyLayout(),
    start: { x: 1, y: 1 },
    guards: [
      {
        id: 'k9',
        kind: 'dog',
        range: 1,
        frames: [
          { x: 1, y: 3, dir: 'N' },
          { x: 1, y: 2, dir: 'W' },
          { x: 0, y: 2, dir: 'S' },
          { x: 0, y: 3, dir: 'E' },
        ],
      },
    ],
  };
  await harness.memory.redis.set(
    key,
    JSON.stringify({
      ...stored,
      vaultLayout: layout,
      state: createInitialPlayState(asFloor(layout)),
    })
  );
  const wait = await harness.call('POST', '/api/attempt-move', {
    attemptId: id,
    turn: 0,
    target: layout.start,
  });
  assert.equal(wait.status, 200);
  assert.equal(wait.body.event, 'wait');
  assert.equal(attemptStatus(wait.body), 'active');

  const afterWait = await readStored<StoredAttempt>(harness.memory.redis, key);
  assert.ok(afterWait);
  const legacyCatch: StoredAttempt = {
    ...afterWait,
    status: 'caught',
    state: { ...afterWait.state, status: 'caught', caughtBy: 'dog' },
    finishedAt: harness.now(),
  };
  await harness.memory.redis.set(key, JSON.stringify(legacyCatch));
  const result = await finish(harness, id);
  assert.equal(result.body.result, 'caught');
  assert.equal(
    record(result.body.entry).penaltyMs,
    RACE_RULES.CAUGHT_PENALTY_MS
  );
});

void test('saved runs treat a retired plate as floor without undoing a recorded catch', async () => {
  const harness = createHarness();
  const id = await start(harness);
  const key = storeKeys.attempt(id);
  const stored = await readStored<StoredAttempt>(harness.memory.redis, key);
  assert.ok(stored);
  const tile = { x: 0, y: 6 };
  const layout: VaultLayout = {
    ...emptyLayout(),
    security: [{ ...tile, kind: 'plate' }],
  };
  await harness.memory.redis.set(
    key,
    JSON.stringify({
      ...stored,
      vaultLayout: layout,
      state: createInitialPlayState(asFloor(layout)),
    })
  );

  const resumed = await harness.call('POST', '/api/begin-attempt', {
    mode: 'race',
  });
  assert.equal(attemptIdOf(resumed.body), id);
  assert.deepEqual(record(record(resumed.body.vault).layout).security, []);
  assert.equal(
    attemptStatus((await playRoute(harness, id, [tile, tile])).body),
    'active'
  );

  const afterWait = await readStored<StoredAttempt>(harness.memory.redis, key);
  assert.ok(afterWait);
  const terminal: StoredAttempt = {
    ...afterWait,
    status: 'caught',
    state: { ...afterWait.state, status: 'caught', caughtBy: 'plate' },
    finishedAt: harness.now(),
  };
  await harness.memory.redis.set(key, JSON.stringify(terminal));
  const result = await finish(harness, id);
  assert.equal(result.body.result, 'caught');
  assert.equal(
    record(result.body.entry).penaltyMs,
    RACE_RULES.CAUGHT_PENALTY_MS
  );
});

void test('idle cap and midnight close saved runs even without a finish request', async () => {
  const harness = createHarness();
  const id = await start(harness);
  harness.advance(300_001);
  const late = await harness.call('POST', '/api/attempt-move', {
    attemptId: id,
    turn: 0,
    target: vaultForDay(DAY).metrics.bestInputs[0],
  });
  assert.equal(late.status, 409);
  await harness.settleExpiredAttempts();
  assert.equal((await finish(harness, id)).body.elapsedMs, 300_000);

  harness.setNow(Date.parse(`${DAY}T23:59:59.500Z`));
  const midnight = await start(harness);
  harness.advance(1_000);
  await harness.settleExpiredAttempts();
  const closed = await finish(harness, midnight);
  assert.equal(closed.body.result, 'abandoned');
  assert.equal(closed.body.elapsedMs, 500);
  assert.equal(record(closed.body.entry).attempts, 2);
  assert.notEqual(await start(harness), midnight);
});

void test('malformed, future, impossible and cross-account requests cannot forge a clear', async () => {
  const harness = createHarness();
  assert.equal(
    (await harness.call('GET', '/api/leaderboard?day=2099-01-01')).status,
    400
  );
  assert.equal(
    (
      await harness.call('POST', '/api/begin-attempt', {
        mode: 'race',
        dayKey: '2099-01-01',
      })
    ).status,
    400
  );
  const id = await start(harness);
  const daily = vaultForDay(DAY);
  for (const target of ['x', daily.layout.exit, { x: 0.5, y: 0 }]) {
    const response = await harness.call('POST', '/api/attempt-move', {
      attemptId: id,
      turn: 0,
      target,
    });
    assert.equal(response.status, 400);
  }
  harness.as(user(2));
  assert.equal((await finish(harness, id)).status, 403);
  harness.as(user(1));
  const forged = await harness.call('POST', '/api/finish-attempt', {
    attemptId: id,
    cleared: true,
    totalMs: 0,
    route: daily.metrics.bestInputs,
  });
  assert.equal(forged.body.result, 'abandoned');
  assert.equal(record(forged.body.entry).clearedAt, null);
  assert.equal(
    (await harness.call('POST', '/api/maintenance', {})).status,
    403
  );
});

void test('three hints per day cost twenty seconds each and retries preserve the cap', async () => {
  const harness = createHarness();
  const first = await start(harness);
  for (let i = 1; i <= 3; i++) {
    const reply = await harness.call('POST', '/api/hint', { attemptId: first });
    assert.equal(reply.body.hintsUsed, i);
    assert.equal(reply.body.penaltyMs, i * 20_000);
  }
  await finish(harness, first);
  const next = await start(harness);
  const extra = await harness.call('POST', '/api/hint', { attemptId: next });
  assert.deepEqual(extra.body, { hint: null, hintsUsed: 3, penaltyMs: 60_000 });
});

void test('legacy training forces the marked first move and can finish only once', async () => {
  const harness = createHarness();
  const id = await start(harness, 'training');
  const lesson = trainingVault();
  const wrong = await harness.call('POST', '/api/attempt-move', {
    attemptId: id,
    turn: 0,
    target: lesson.training.layout.start,
  });
  assert.equal(wrong.status, 400);
  harness.advance(600_000);
  assert.equal(
    attemptStatus(
      (await playRoute(harness, id, lesson.race.metrics.bestInputs)).body
    ),
    'cleared'
  );
  const result = await finish(harness, id);
  assert.equal(result.body.elapsedMs, 0);
  assert.equal(result.body.rank, null);
  assert.equal(
    (await harness.call('POST', '/api/begin-attempt', { mode: 'training' }))
      .status,
    409
  );
  const init = await harness.call('GET', '/api/init');
  assert.equal(record(init.body.builder).canPublishToday, true);
});

void test('any signed-in player can build immediately; publication still needs a valid proof and unique vault', async () => {
  const harness = createHarness();
  const publish = (payload: unknown) =>
    harness.call('POST', '/api/vaults', payload);
  harness.as(null);
  assert.equal((await publish(PUBLISH)).status, 401);
  assert.equal(
    record((await harness.call('GET', '/api/init')).body.builder).unlocked,
    false
  );
  harness.as(user(1));
  const init = (await harness.call('GET', '/api/init')).body;
  assert.equal(record(init.builder).canPublishToday, true);
  assert.equal(record(init.profile).clearedDays, 0);
  assert.equal(init.trainingDone, false);
  assert.equal(
    (await publish({ ...PUBLISH, title: '<b>Vault</b>' })).status,
    400
  );
  assert.equal(
    (await publish({ ...PUBLISH, solution: PROOF.slice(1) })).status,
    400
  );
  const custom = { ...PUBLISH, title: '  Café  Circuit #7  ' };
  const draft = await harness.call('POST', '/api/draft', {
    ...custom,
    dayKey: DAY,
  });
  assert.equal(draft.status, 200);
  assert.equal(record(draft.body.draft).title, 'Café Circuit #7');
  const published = await publish(custom);
  assert.equal(published.status, 201);
  assert.equal(record(published.body.vault).title, 'Café Circuit #7');
  assert.equal((await publish(PUBLISH)).status, 409);
  harness.as(user(2));
  assert.equal((await publish(PUBLISH)).status, 409);
});

void test('player vaults publish with three to five stars after a valid escape, regardless of route counts', async () => {
  const harness = createHarness();
  const easy = {
    ...emptyLayout(),
    start: { x: 0, y: 0 },
    loot: { x: 1, y: 0 },
    exit: { x: 2, y: 0 },
  };
  const open = { ...emptyLayout(), loot: { x: 7, y: 0 }, exit: { x: 5, y: 0 } };
  const longer = { ...open, exit: { x: 0, y: 1 } };
  const toDiamond = [
    ...Array.from({ length: 7 }, (_, i) => ({ x: i + 1, y: 7 })),
    ...Array.from({ length: 7 }, (_, i) => ({ x: 7, y: 6 - i })),
  ];
  assert.match(
    analyzeVault(open, LEGACY_VAULT_RULES).reason ?? '',
    /too many/i
  );

  const cases = [
    {
      layout: easy,
      solution: [
        ...Array.from({ length: 24 }, () => easy.start),
        easy.loot,
        easy.exit,
      ],
      par: 2,
      stars: 3,
    },
    {
      layout: open,
      solution: [...toDiamond, { x: 6, y: 0 }, open.exit],
      par: 16,
      stars: 4,
    },
    {
      layout: longer,
      solution: [
        ...toDiamond,
        ...Array.from({ length: 7 }, (_, i) => ({ x: 6 - i, y: 0 })),
        longer.exit,
      ],
      par: 22,
      stars: 5,
    },
  ];
  for (const [i, { layout, solution, par, stars }] of cases.entries()) {
    harness.as(user(i + 1));
    const published = await harness.call('POST', '/api/vaults', {
      title: 'Open Vault',
      layout,
      solution,
    });
    assert.equal(published.status, 201, String(published.body.message));
    const vault = record(published.body.vault);
    assert.equal(vault.par, par);
    const { difficulty } = vault;
    assert.ok(
      difficulty === 'Medium' ||
        difficulty === 'Hard' ||
        difficulty === 'Brutal'
    );
    assert.equal(vaultDifficultyStars(difficulty), stars);
  }
});

void test('Chase lists only player vaults and searches published creators by Reddit username', async () => {
  const harness = createHarness();
  assert.deepEqual((await harness.call('GET', '/api/raids')).body.vaults, []);
  const published = await harness.call('POST', '/api/vaults', PUBLISH);
  assert.equal(published.status, 201);
  const id = record(published.body.vault).id;
  assert.equal(typeof id, 'string');
  assert.ok(typeof id === 'string');
  assert.deepEqual(
    (await harness.call('GET', '/api/raids?user=alpha')).body.vaults,
    []
  );

  harness.as(user(2));
  const all = (await harness.call('GET', '/api/raids')).body.vaults;
  assert.ok(Array.isArray(all) && all.length === 1);
  assert.equal(record(all[0]).id, id);
  assert.equal(record(all[0]).isCrew, false);
  assert.deepEqual(record(all[0]).contents, vaultContents(PLAYER_LAYOUT));
  assert.equal(Object.hasOwn(record(all[0]), 'layout'), false);
  const named = await harness.call('GET', '/api/raids?user=%2Fu%2FALPHA');
  assert.equal(named.status, 200);
  assert.ok(Array.isArray(named.body.vaults) && named.body.vaults.length === 1);
  assert.equal(record(named.body.vaults[0]).id, id);
  assert.deepEqual(
    (await harness.call('GET', '/api/raids?user=notalpha')).body.vaults,
    []
  );
  assert.equal(
    (await harness.call('GET', '/api/raids?user=alpha%20other')).status,
    400
  );

  await start(harness, 'raid', id);
  assert.deepEqual((await harness.call('GET', '/api/raids')).body.vaults, []);
  const resumable = (await harness.call('GET', '/api/raids?user=ALPHA')).body
    .vaults;
  assert.ok(Array.isArray(resumable) && resumable.length === 1);
  assert.equal(record(resumable[0]).canResume, true);
  await harness.memory.redis.set(storeKeys.raidCreator('alpha'), 'null');
  assert.deepEqual(
    (await harness.call('GET', '/api/raids?user=alpha')).body.vaults,
    resumable
  );
  await harness.memory.redis.set(storeKeys.raidHidden(id), '1');
  assert.deepEqual(
    (await harness.call('GET', '/api/raids?user=alpha')).body.vaults,
    []
  );
});

void test('legacy Crew raids stay playable by ID without appearing in Chase', async () => {
  const harness = createHarness();
  const queue = (await harness.call('GET', '/api/raids')).body.vaults;
  assert.deepEqual(queue, []);
  const crew = crewVault(crewVaults()[0]!.id);
  assert.ok(crew);
  const id = await start(harness, 'raid', crew.id);
  harness.advance(9_000);
  assert.equal(
    attemptStatus((await playRoute(harness, id, crew.solution)).body),
    'cleared'
  );
  assert.equal((await finish(harness, id)).body.elapsedMs, 9_000);
  const raid = await harness.call('POST', '/api/begin-attempt', {
    mode: 'raid',
    vaultId: crew.id,
  });
  assert.equal(record(raid.body.vault).clears, 1);
  assert.deepEqual(record(raid.body.vault).top3, [
    { rank: 1, username: 'alpha', timeMs: 9_000 },
  ]);

  const report = () =>
    harness.call('POST', `/api/raids/${crew.id}/report`, { reason: 'broken' });
  assert.equal((await report()).body.hidden, false);
  assert.equal((await report()).status, 409);
  harness.as(user(2));
  assert.equal((await report()).status, 403);
  await start(harness, 'raid', crew.id);
  assert.equal((await report()).body.hidden, false);
  harness.as(user(3));
  await start(harness, 'raid', crew.id);
  assert.equal((await report()).body.hidden, true);
  assert.equal(
    (
      await harness.call('POST', '/api/begin-attempt', {
        mode: 'raid',
        vaultId: crew.id,
      })
    ).status,
    410
  );
  assert.equal(await harness.memory.redis.zCard(storeKeys.modlog), 3);
});

void test('all ten Crew blueprints pass the player builder limits and replay their recorded escapes', () => {
  const vaults = crewVaults();
  assert.equal(vaults.length, 10);
  assert.equal(new Set(vaults.map((vault) => vault.hash)).size, 10);
  for (const vault of vaults) {
    const parsed = parseLayout(vault.layout);
    assert.equal(parsed.ok, true, vault.id);
    assert.ok(parsed.ok);
    const metrics = analyzeVault(parsed.layout, LEGACY_VAULT_RULES);
    assert.equal(metrics.par, vault.par);
    assert.equal(metrics.difficulty, vault.difficulty);
    assert.equal(
      validateSolution(parsed.layout, vault.solution).ok,
      true,
      vault.id
    );
  }
});

void test('raid queue favors unseen player vaults; unique players earn a crown and results archive at 72h', async () => {
  const owner = createHarness();
  const stamp = owner.now();
  const saved = await owner.call('POST', '/api/draft', {
    title: PUBLISH.title,
    layout: PLAYER_LAYOUT,
    dayKey: DAY,
  });
  assert.equal(saved.status, 200);
  const drafts = record((await owner.call('GET', '/api/init')).body.builder);
  assert.deepEqual(record(drafts.draft).layout, PLAYER_LAYOUT);
  const [created, concurrent] = await Promise.all([
    owner.call('POST', '/api/vaults', PUBLISH),
    owner.call('POST', '/api/vaults', PUBLISH),
  ]);
  assert.deepEqual([created.status, concurrent.status].sort(), [201, 409]);
  const vault = record(
    (created.status === 201 ? created : concurrent).body.vault
  );
  const id = vault.id;
  assert.equal(typeof id, 'string');
  assert.ok(typeof id === 'string');
  assert.equal(vault.expiresAt, stamp + RACE_RULES.VAULT_LIFETIME_MS);
  assert.equal(vault.plays, 0);
  assert.ok(!('solution' in vault));
  const ownerQueue = (await owner.call('GET', '/api/raids')).body.vaults;
  assert.ok(
    Array.isArray(ownerQueue) &&
      ownerQueue.every((item) => record(item).id !== id)
  );
  assert.equal(
    (
      await owner.call('POST', '/api/begin-attempt', {
        mode: 'raid',
        vaultId: id,
      })
    ).status,
    403
  );
  assert.equal(
    record((await owner.call('GET', '/api/profile')).body.profile).xp,
    50
  );

  for (let i = 2; i <= 6; i++) {
    const raider = createHarness(owner.memory);
    raider.as(user(i));
    const before = await raider.call('GET', '/api/raids');
    assert.equal(before.body.vaultOfTheDay, null);
    assert.ok(Array.isArray(before.body.vaults));
    assert.equal(record(before.body.vaults[0]).id, id);
    const attempt = await start(raider, 'raid', id);
    assert.equal(await start(raider, 'raid', id), attempt);
    raider.advance(i * 1_000);
    await playRoute(raider, attempt, PROOF);
    const result = await finish(raider, attempt);
    assert.equal(result.body.result, 'cleared');
    assert.equal(record(result.body.raid).plays, i - 1);
    const after = await raider.call('GET', '/api/raids');
    assert.ok(
      Array.isArray(after.body.vaults) &&
        after.body.vaults.every((item) => record(item).id !== id)
    );
    assert.equal(record(after.body.recentRaid).id, id);
    if (i === 6) {
      assert.equal(record(after.body.vaultOfTheDay).plays, 5);
      assert.deepEqual(record(after.body.recentRaid).top3, [
        { rank: 1, username: 'thief2', timeMs: 2_000 },
        { rank: 2, username: 'thief3', timeMs: 3_000 },
        { rank: 3, username: 'thief4', timeMs: 4_000 },
      ]);
    }
  }
  assert.equal(
    record((await owner.call('GET', '/api/profile')).body.profile).xp,
    50
  );
  owner.advance(RACE_RULES.VAULT_LIFETIME_MS);
  const archived = record(
    (await owner.call('GET', '/api/init')).body.builder
  ).earlierVaults;
  assert.ok(Array.isArray(archived));
  assert.equal(record(archived[0]).id, id);
  assert.equal(record(archived[0]).archived, true);
  owner.as(user(7));
  assert.equal(
    (
      await owner.call('POST', '/api/begin-attempt', {
        mode: 'raid',
        vaultId: id,
      })
    ).status,
    410
  );
});

void test('the leaderboard opens on the first verified escape and ranks concurrent finishers', async () => {
  const harness = createHarness();
  const route = vaultForDay(DAY).metrics.bestInputs;
  const racers = Array.from({ length: 11 }, (_, index) => {
    const racer = createHarness(harness.memory);
    racer.as(user(index + 1));
    return racer;
  });
  async function race(racer: Harness, index: number) {
    const id = await start(racer);
    racer.advance(1_000 * (index + 1));
    await playRoute(racer, id, route);
    assert.equal((await finish(racer, id)).body.result, 'cleared');
  }
  const before = record(
    (await racers[0]!.call('GET', '/api/leaderboard')).body.leaderboard
  );
  assert.equal(before.plays, null);
  assert.deepEqual(before.rows, []);
  await race(racers[0]!, 0);
  const first = record(
    (await racers[1]!.call('GET', '/api/leaderboard')).body.leaderboard
  );
  assert.equal(first.plays, 1);
  assert.equal(first.clears, 1);
  assert.equal(first.crowdVisible, true);
  assert.ok(Array.isArray(first.rows) && first.rows.length === 1);
  assert.equal(record(first.rows[0]).isYou, false);
  await Promise.all(
    racers.slice(1).map((racer, index) => race(racer, index + 1))
  );
  const board = record(
    (await racers[10]!.call('GET', '/api/leaderboard')).body.leaderboard
  );
  assert.equal(board.plays, 11);
  assert.equal(board.clears, 11);
  assert.ok(Array.isArray(board.rows));
  assert.equal(board.rows.length, 10);
  assert.equal(record(board.you).rank, 11);
});

void test('Redis ties preserve attempt and move precedence and exact milliseconds', () => {
  const base = {
    userId: 'u1',
    totalMs: 10_000,
    penaltyMs: 0,
    attempts: 1,
    moves: 18,
    clearedAt: Date.parse(`${DAY}T12:00:00Z`),
  };
  const first = raceRankKey(base);
  assert.ok(first.score < raceRankKey({ ...base, totalMs: 10_001 }).score);
  assert.ok(first.score < raceRankKey({ ...base, penaltyMs: 10_000 }).score);
  assert.ok(
    first.member <
      raceRankKey({
        ...base,
        attempts: 2,
        moves: 1,
        clearedAt: base.clearedAt - 2000,
      }).member
  );
  assert.ok(
    first.member <
      raceRankKey({ ...base, moves: 19, clearedAt: base.clearedAt - 2000 })
        .member
  );
  assert.ok(
    first.member <
      raceRankKey({ ...base, clearedAt: base.clearedAt + 1 }).member
  );
});

void test('only an explicit verified result action comments, on the right post and as the player', async () => {
  const harness = createHarness();
  await harness.memory.redis.set(postKeys.daily(DAY), 't3_race');
  await harness.memory.redis.set(postKeys.dayOf('t3_race'), DAY);
  const id = await start(harness);
  const comment = () =>
    harness.call('POST', '/api/comment-result', {
      attemptId: id,
      text: 'forged',
      postId: 't3_wrong',
    });
  assert.equal((await comment()).status, 409);
  harness.advance(41_000);
  await playRoute(harness, id, vaultForDay(DAY).metrics.bestInputs);
  await finish(harness, id);
  assert.deepEqual(harness.comments, []);
  assert.equal((await comment()).status, 200);
  assert.equal((await comment()).status, 200);
  assert.deepEqual(harness.comments, [
    { id: 't3_race', text: 'Cracked in 41s, 1 try', runAs: 'USER' },
  ]);
});

void test('the inline preview is anonymous and shares the persisted daily board without its proof', async () => {
  const harness = createHarness();
  harness.as(null);
  const splash = await harness.call('GET', '/api/splash');
  assert.equal(splash.status, 200);
  assert.equal(record(splash.body.vault).dayKey, DAY);
  assert.ok(!('metrics' in record(splash.body.vault)));
  assert.ok(!('leaderboard' in splash.body));
  harness.as(user(1));
  const actual = await harness.call('POST', '/api/begin-attempt', {
    mode: 'race',
  });
  assert.deepEqual(actual.body.vault, splash.body.vault);
});

void test('rate limits are shared across router instances and reset each minute', async () => {
  const first = createHarness();
  const second = createHarness(first.memory);
  const comment = (harness: Harness) =>
    harness.call('POST', '/api/comment-result', {});
  for (let i = 0; i < 6; i++)
    assert.equal((await comment(i % 2 ? first : second)).status, 400);
  assert.equal((await comment(first)).status, 429);
  second.advance(60_000);
  assert.equal((await comment(second)).status, 400);
});
