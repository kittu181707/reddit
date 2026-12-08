import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInitialPlayState,
  getGuardVisionTiles,
  stepFloor,
} from '../shared/engine';
import {
  asFloor,
  emptyLayout,
  normalizeVaultTitle,
  parseLayout,
  validateSolution,
  VAULT_TITLE_MAX,
  vaultContents,
  type VaultLayout,
} from '../shared/layout';
import {
  analyzeVault,
  layoutHash,
  LEGACY_VAULT_RULES,
  trainingVault,
} from '../shared/race';
import { computeHazardPeriod } from '../shared/solver';
import type { Direction } from '../shared/types';

function tinyLayout(): VaultLayout {
  return {
    ...emptyLayout(),
    start: { x: 1, y: 1 },
    loot: { x: 2, y: 1 },
    exit: { x: 1, y: 0 },
  };
}

function horizontalMirror(layout: VaultLayout): VaultLayout {
  const point = (p: { x: number; y: number }) => ({
    x: 7 - p.x,
    y: p.y,
  });
  const mirrorDirection = (dir: Direction): Direction =>
    dir === 'E' ? 'W' : dir === 'W' ? 'E' : dir;
  return {
    ...layout,
    start: point(layout.start),
    loot: point(layout.loot),
    exit: point(layout.exit),
    bonus: layout.bonus ? point(layout.bonus) : null,
    walls: layout.walls.map(point),
    vents: layout.vents.map((v) => ({ a: point(v.a), b: point(v.b) })),
    lasers: layout.lasers.map((l) => ({
      x: 7 - l.x,
      y: l.y,
      period: l.period,
      onSteps: [...l.onSteps],
    })),
    guards: layout.guards.map((g) => ({
      ...g,
      frames: g.frames.map((f) => ({
        x: 7 - f.x,
        y: f.y,
        dir: mirrorDirection(f.dir),
      })),
    })),
    ...(layout.security
      ? {
          security: layout.security.map((tile) =>
            tile.kind === 'turnstile'
              ? { ...tile, ...point(tile), dir: mirrorDirection(tile.dir) }
              : { ...tile, ...point(tile) }
          ),
        }
      : {}),
  };
}

void test('parseLayout accepts a fair 8x8 vault and rejects broken geometry', () => {
  const training = trainingVault().race.layout;
  assert.equal(parseLayout(training).ok, true);

  const onWall = {
    ...training,
    walls: [...training.walls, { ...training.start }],
  };
  assert.equal(parseLayout(onWall).ok, false);

  const outside = {
    ...training,
    exit: { x: 8, y: 0 },
  };
  assert.equal(parseLayout(outside).ok, false);

  const missing = {
    ...training,
    walls: Array.from({ length: 21 }, (_, i) => ({
      x: i % 8,
      y: Math.floor(i / 8),
    })),
  };
  assert.equal(parseLayout(missing).ok, false);
});

void test('a police dog catches on its tile only; adjacent moves and waits are safe', () => {
  const layout: VaultLayout = {
    ...tinyLayout(),
    guards: [
      {
        id: 'k9',
        kind: 'dog',
        range: 1,
        frames: [
          { x: 1, y: 3, dir: 'N' },
          { x: 1, y: 2, dir: 'N' },
          { x: 0, y: 2, dir: 'S' },
          { x: 0, y: 3, dir: 'E' },
        ],
      },
    ],
  };
  const parsed = parseLayout(layout);
  assert.ok(parsed.ok);
  const dog = parsed.layout.guards[0]!;
  assert.equal(dog.kind, 'dog');
  assert.deepEqual(vaultContents(parsed.layout), [{ kind: 'dog', count: 1 }]);
  const floor = asFloor(parsed.layout);
  const start = createInitialPlayState(floor);
  assert.deepEqual(getGuardVisionTiles(floor, dog, 1), [{ x: 1, y: 2 }]);
  const wait = stepFloor(floor, start, start.pos);
  assert.equal(wait.event, 'wait');
  assert.equal(wait.nextState.caughtBy, null);
  const adjacent = stepFloor(floor, wait.nextState, { x: 0, y: 1 });
  assert.equal(adjacent.event, 'step');
  assert.equal(adjacent.nextState.caughtBy, null);
  assert.equal(
    stepFloor(floor, start, { x: 1, y: 2 }).nextState.caughtBy,
    'dog'
  );
  const onPatrol = stepFloor(floor, adjacent.nextState, {
    x: 0,
    y: 2,
  }).nextState;
  const backedOff = stepFloor(floor, onPatrol, onPatrol.pos).nextState;
  const besideAgain = stepFloor(floor, backedOff, backedOff.pos);
  assert.equal(besideAgain.event, 'wait');
  assert.equal(
    stepFloor(floor, besideAgain.nextState, onPatrol.pos).nextState.caughtBy,
    'dog'
  );
  assert.equal(stepFloor(floor, start, layout.loot).event, 'loot');
  assert.equal(
    parseLayout({ ...layout, guards: [{ ...dog, range: 2 }] }).ok,
    false
  );
  assert.notEqual(
    layoutHash(layout),
    layoutHash({
      ...layout,
      guards: [{ id: dog.id, frames: dog.frames, range: dog.range }],
    })
  );
});

void test('custom vault titles normalize names and reject markup, controls, and overlong titles', () => {
  assert.equal(
    normalizeVaultTitle('  Cafe\u0301  Circuit #7  '),
    'Café Circuit #7'
  );
  assert.equal(normalizeVaultTitle('Vault 夜班'), 'Vault 夜班');
  for (const invalid of [
    '',
    '<b>Vault</b>',
    'Vault\u202E',
    'Vault\nTitle',
    'V'.repeat(VAULT_TITLE_MAX + 1),
  ]) {
    assert.equal(normalizeVaultTitle(invalid), null);
  }
});

void test('validateSolution rejects wrong and non-adjacent routes', () => {
  const layout = trainingVault().race.layout;
  const best = trainingVault().race.metrics.bestInputs;
  const good = validateSolution(layout, best);
  assert.equal(good.ok, true);

  const bad = validateSolution(layout, [{ x: 7, y: 7 }]);
  assert.equal(bad.ok, false);

  const incomplete = validateSolution(layout, best.slice(0, 2));
  assert.equal(incomplete.ok, false);
});

void test('layoutHash ignores rotation and mirror symmetry', () => {
  const layout = trainingVault().race.layout;
  assert.equal(layoutHash(layout), layoutHash(horizontalMirror(layout)));
});

void test('engine collects loot before opening the exit', () => {
  const layout = tinyLayout();
  const parsed = parseLayout(layout);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const floor = asFloor(parsed.layout);
  let state = createInitialPlayState(floor);

  const east = stepFloor(floor, state, { x: 2, y: 1 });
  assert.equal(east.event, 'loot');
  assert.equal(east.nextState.hasLoot, true);
  state = east.nextState;

  const west = stepFloor(floor, state, { x: 1, y: 1 });
  assert.equal(west.nextState.status, 'playing');
  state = west.nextState;

  const north = stepFloor(floor, state, { x: 1, y: 0 });
  assert.equal(north.event, 'cleared');
  assert.equal(north.nextState.status, 'cleared');
});

void test('exit stays locked until the diamond is collected', () => {
  const layout = tinyLayout();
  const parsed = parseLayout(layout);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const floor = asFloor(parsed.layout);
  const state = createInitialPlayState(floor);
  const blocked = stepFloor(floor, state, { x: 1, y: 0 });
  assert.equal(blocked.nextState.status, 'playing');
});

void test('lasers catch on active entry and stay safe while occupied', () => {
  const layout = emptyLayout();
  layout.walls = [];
  layout.start = { x: 0, y: 0 };
  layout.loot = { x: 7, y: 7 };
  layout.exit = { x: 6, y: 7 };
  layout.lasers = [{ x: 1, y: 0, period: 2, onSteps: [1] }];
  const parsed = parseLayout(layout);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const floor = asFloor(parsed.layout);
  const state = createInitialPlayState(floor);
  const result = stepFloor(floor, state, { x: 1, y: 0 });
  assert.equal(result.event, 'caught');
  assert.equal(result.nextState.status, 'caught');
  assert.equal(result.nextState.caughtBy, 'laser');
  const target = { x: 1, y: 0 };
  const ready = stepFloor(floor, state, state.pos).nextState;
  const entered = stepFloor(floor, ready, target).nextState;
  assert.equal(entered.status, 'playing');
  const stayed = stepFloor(floor, entered, target).nextState;
  assert.equal(stayed.status, 'playing');
  const left = stepFloor(floor, stayed, state.pos).nextState;
  assert.equal(stepFloor(floor, left, target).nextState.caughtBy, 'laser');
});

void test('a police flashlight reaches just one square on the next turn', () => {
  const layout: VaultLayout = {
    ...tinyLayout(),
    start: { x: 3, y: 1 },
    guards: [
      {
        id: 'legacy',
        range: 2,
        frames: [
          { x: 1, y: 1, dir: 'E' },
          { x: 1, y: 2, dir: 'E' },
        ],
      },
    ],
  };
  const floor = asFloor(layout);
  const start = createInitialPlayState(floor);
  assert.deepEqual(getGuardVisionTiles(floor, layout.guards[0]!, 1), [
    { x: 1, y: 2 },
    { x: 2, y: 2 },
  ]);
  assert.equal(
    stepFloor(floor, start, { x: 2, y: 1 }).nextState.status,
    'playing'
  );
  const beyondBeam = stepFloor(floor, start, { x: 3, y: 2 }).nextState;
  assert.equal(beyondBeam.status, 'playing');
  const turned = stepFloor(floor, beyondBeam, beyondBeam.pos).nextState;
  assert.equal(
    stepFloor(floor, turned, { x: 2, y: 2 }).nextState.caughtBy,
    'guard'
  );
});

void test('vent travel moves the thief to the paired grate', () => {
  const layout = tinyLayout();
  layout.vents = [{ a: { x: 1, y: 2 }, b: { x: 6, y: 6 } }];
  const parsed = parseLayout(layout);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const floor = asFloor(parsed.layout);
  const state = createInitialPlayState(floor);
  const result = stepFloor(floor, state, { x: 1, y: 2 });
  assert.equal(result.event, 'vent');
  assert.deepEqual(result.nextState.pos, { x: 6, y: 6 });
  assert.equal(result.nextState.hasLoot, false);
});

void test('gates require the diamond and turnstiles constrain entry', () => {
  const layout: VaultLayout = {
    ...tinyLayout(),
    security: [
      { x: 1, y: 2, kind: 'shutter' },
      { x: 2, y: 2, kind: 'turnstile', dir: 'E' },
    ],
  };
  assert.equal(parseLayout(layout).ok, true);
  const floor = asFloor(layout);
  const start = createInitialPlayState(floor);
  assert.equal(stepFloor(floor, start, { x: 1, y: 2 }).nextState.turn, 0);
  const looted = stepFloor(floor, start, layout.loot).nextState;
  assert.equal(
    stepFloor(floor, looted, { x: 2, y: 2 }).nextState.turn,
    looted.turn
  );
  const towardGate = stepFloor(floor, looted, layout.start).nextState;
  const throughGate = stepFloor(floor, towardGate, { x: 1, y: 2 }).nextState;
  assert.deepEqual(throughGate.pos, { x: 1, y: 2 });
  const throughTurnstile = stepFloor(floor, throughGate, {
    x: 2,
    y: 2,
  }).nextState;
  assert.deepEqual(throughTurnstile.pos, { x: 2, y: 2 });
});

void test('retired pressure plates load as ordinary floor and drop out of new saves', () => {
  const plate = { x: 1, y: 2, kind: 'plate' } satisfies NonNullable<
    VaultLayout['security']
  >[number];
  const layout = { ...tinyLayout(), security: [plate] };
  const parsed = parseLayout(layout);
  assert.ok(parsed.ok);
  assert.equal(parsed.layout.security, undefined);
  assert.deepEqual(vaultContents(layout), []);
  const floor = asFloor(layout);
  const entered = stepFloor(
    floor,
    createInitialPlayState(floor),
    plate
  ).nextState;
  assert.equal(stepFloor(floor, entered, entered.pos).event, 'wait');
});

void test('security tiles cannot overlap objects or use unknown directions', () => {
  const layout = tinyLayout();
  assert.equal(parseLayout(layout).ok, true);
  assert.equal(
    parseLayout({ ...layout, security: [{ ...layout.loot, kind: 'hole' }] }).ok,
    false
  );
  assert.equal(
    parseLayout({
      ...layout,
      security: [{ x: 4, y: 4, kind: 'turnstile', dir: 'NE' }],
    }).ok,
    false
  );
});

void test('holes always catch; mines arm on alternating entry beats', () => {
  const layout: VaultLayout = {
    ...tinyLayout(),
    security: [
      { x: 0, y: 1, kind: 'hole' },
      { x: 1, y: 2, kind: 'mine', armedOn: 1 },
    ],
  };
  assert.equal(parseLayout(layout).ok, true);
  assert.equal(
    parseLayout({
      ...layout,
      security: [{ x: 0, y: 1, kind: 'mine', armedOn: 2 }],
    }).ok,
    false
  );
  const floor = asFloor(layout);
  const start = createInitialPlayState(floor);
  assert.equal(computeHazardPeriod(floor), 2);
  assert.equal(
    stepFloor(floor, start, { x: 0, y: 1 }).nextState.caughtBy,
    'hole'
  );
  assert.equal(
    stepFloor(floor, start, { x: 1, y: 2 }).nextState.caughtBy,
    'mine'
  );
  const waited = stepFloor(floor, start, start.pos).nextState;
  const crossed = stepFloor(floor, waited, { x: 1, y: 2 }).nextState;
  assert.equal(crossed.status, 'playing');
  const stayed = stepFloor(floor, crossed, crossed.pos).nextState;
  assert.equal(stayed.status, 'playing');
  const left = stepFloor(floor, stayed, start.pos).nextState;
  assert.equal(stepFloor(floor, left, crossed.pos).nextState.caughtBy, 'mine');
});

void test('legacy analysis still identifies open boards with too many routes near PAR', () => {
  const metrics = analyzeVault(emptyLayout(), LEGACY_VAULT_RULES);
  assert.equal(metrics.difficulty, null);
  assert.equal(metrics.par, 14);
  assert.ok(metrics.optimalSolutions > 3 || metrics.nearOptimalSolutions > 12);
  assert.match(metrics.reason ?? '', /too many/i);
});

void test('the solver keeps the full combined hazard cycle', () => {
  const layout = emptyLayout();
  layout.guards = [
    {
      id: 'seven',
      range: 1,
      frames: Array.from({ length: 7 }, () => ({ x: 2, y: 1, dir: 'N' })),
    },
    {
      id: 'eight',
      range: 1,
      frames: Array.from({ length: 8 }, () => ({ x: 3, y: 1, dir: 'N' })),
    },
  ];
  layout.lasers = [
    { x: 4, y: 1, period: 5, onSteps: [0] },
    { x: 5, y: 1, period: 6, onSteps: [1] },
  ];
  assert.equal(computeHazardPeriod(asFloor(layout)), 840);
});
