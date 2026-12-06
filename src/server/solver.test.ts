import assert from 'node:assert/strict';
import test from 'node:test';
import {
  validateCustomVault,
  validatePlantedTrapOnFloor,
} from '../shared/daily';
import {
  computeHazardPeriod,
  dedupeSpatialRoute,
  solveFloor,
} from '../shared/solver';
import type { Direction, FloorConfig, Point, TrapPieceKind } from '../shared/types';

function makeValidBaseFloor(overrides: Partial<FloorConfig> = {}): FloorConfig {
  return {
    floorIndex: 2,
    motifId: 'custom_test',
    title: 'Test Vault',
    hint: 'Test',
    size: 6,
    start: { x: 0, y: 5 },
    exit: { x: 5, y: 0 },
    loot: { x: 2, y: 2 },
    bonus: { x: 4, y: 4 },
    walls: [
      { x: 1, y: 3 },
      { x: 3, y: 1 },
    ],
    vents: [],
    lasers: [{ x: 3, y: 2, period: 2, onSteps: [1] }],
    guards: [
      {
        id: 'g1',
        range: 1,
        frames: [
          { x: 2, y: 4, dir: 'N' },
          { x: 2, y: 4, dir: 'E' },
        ],
      },
    ],
    par: 10,
    minMovesWithBonus: null,
    distinctRoutes: 2,
    plantSlots: [
      { x: 1, y: 1 },
      { x: 3, y: 2 }, // intentionally overlaps existing laser
      { x: 2, y: 4 }, // intentionally overlaps existing guard
    ],
    houseGhost: [],
    ...overrides,
  };
}

void test('dedupeSpatialRoute collapses consecutive wait steps while preserving revisits', () => {
  const deduped = dedupeSpatialRoute([
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 0 },
  ]);
  assert.deepEqual(deduped, [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 0 },
  ]);
});

void test('solver anti-troll regression: 1-wide corridor with waits returns distinctRoutes === 1 and fails validateCustomVault', () => {
  const corridor = makeValidBaseFloor({
    start: { x: 0, y: 0 },
    loot: { x: 3, y: 0 },
    exit: { x: 5, y: 0 },
    bonus: null,
    walls: [
      { x: 0, y: 1 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 4, y: 1 },
      { x: 5, y: 1 },
    ],
    lasers: [{ x: 2, y: 0, period: 2, onSteps: [0] }],
    guards: [],
    vents: [],
    plantSlots: [],
  });

  const solved = solveFloor(corridor, 'standard');
  assert.equal(solved.solvable, true);
  assert.ok(solved.minMoves !== null && solved.minMoves >= 5);
  assert.equal(solved.distinctRoutes, 1);

  const validation = validateCustomVault(corridor);
  assert.equal(validation.valid, false);
  assert.match(validation.reason ?? '', /2 distinct routes/i);
});

void test('solver distinguishes spatial routes that diverge after step 4', () => {
  // Forced single lane from (0,0) -> (1,0) -> (2,0) -> (3,0) -> (4,0), then splits
  const lateSplit = makeValidBaseFloor({
    start: { x: 0, y: 0 },
    loot: { x: 5, y: 2 },
    exit: { x: 5, y: 3 },
    bonus: null,
    walls: [
      { x: 0, y: 1 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 3, y: 2 },
    ],
    lasers: [],
    guards: [],
    vents: [],
    plantSlots: [],
  });

  const solved = solveFloor(lateSplit, 'standard');
  assert.equal(solved.solvable, true);
  assert.ok(solved.distinctRoutes >= 2);
});

void test('computeHazardPeriod computes exact LCM above 48 and caps at 240', () => {
  const lcm60Floor = makeValidBaseFloor({
    lasers: [
      { x: 1, y: 1, period: 3, onSteps: [0] },
      { x: 4, y: 1, period: 5, onSteps: [0] },
    ],
    guards: [
      {
        id: 'g4',
        range: 1,
        frames: [
          { x: 2, y: 4, dir: 'N' },
          { x: 2, y: 4, dir: 'E' },
          { x: 2, y: 4, dir: 'S' },
          { x: 2, y: 4, dir: 'W' },
        ],
      },
    ],
  });
  assert.equal(computeHazardPeriod(lcm60Floor), 60);

  const lcmCappedFloor = makeValidBaseFloor({
    lasers: [
      { x: 1, y: 1, period: 5, onSteps: [0] },
      { x: 4, y: 1, period: 6, onSteps: [0] },
      { x: 4, y: 2, period: 7, onSteps: [0] },
    ],
    guards: [
      {
        id: 'g8',
        range: 1,
        frames: Array.from({ length: 8 }, () => ({
          x: 2,
          y: 4,
          dir: 'N' as const,
        })),
      },
    ],
  });
  assert.equal(computeHazardPeriod(lcmCappedFloor), 240);
});

void test('validateCustomVault rejects adversarial invalid configurations', () => {
  // Baseline must pass
  assert.equal(validateCustomVault(makeValidBaseFloor()).valid, true);

  const cases: Array<{ name: string; floor: FloorConfig }> = [
    {
      name: 'wrong grid size',
      floor: { ...makeValidBaseFloor(), size: 5 as unknown as 6 },
    },
    {
      name: 'out-of-bounds start',
      floor: makeValidBaseFloor({ start: { x: -1, y: 5 } }),
    },
    {
      name: 'out-of-bounds wall',
      floor: makeValidBaseFloor({ walls: [{ x: 6, y: 0 }] }),
    },
    {
      name: 'non-integer loot coordinate',
      floor: makeValidBaseFloor({ loot: { x: 2.5, y: 2 } }),
    },
    {
      name: 'start overlaps exit',
      floor: makeValidBaseFloor({ exit: { x: 0, y: 5 } }),
    },
    {
      name: 'bonus overlaps loot',
      floor: makeValidBaseFloor({ bonus: { x: 2, y: 2 } }),
    },
    {
      name: 'wall overlaps start',
      floor: makeValidBaseFloor({ walls: [{ x: 0, y: 5 }] }),
    },
    {
      name: 'wall overlaps laser',
      floor: makeValidBaseFloor({ walls: [{ x: 3, y: 2 }] }),
    },
    {
      name: 'wall overlaps guard frame',
      floor: makeValidBaseFloor({ walls: [{ x: 2, y: 4 }] }),
    },
    {
      name: 'duplicate walls',
      floor: makeValidBaseFloor({
        walls: [
          { x: 1, y: 3 },
          { x: 1, y: 3 },
        ],
      }),
    },
    {
      name: 'duplicate lasers',
      floor: makeValidBaseFloor({
        lasers: [
          { x: 3, y: 2, period: 2, onSteps: [0] },
          { x: 3, y: 2, period: 2, onSteps: [1] },
        ],
      }),
    },
    {
      name: 'two guards share frame 0',
      floor: makeValidBaseFloor({
        guards: [
          { id: 'g1', range: 1, frames: [{ x: 2, y: 4, dir: 'N' }] },
          { id: 'g2', range: 1, frames: [{ x: 2, y: 4, dir: 'S' }] },
        ],
      }),
    },
    {
      name: 'vent endpoints identical',
      floor: makeValidBaseFloor({
        vents: [{ a: { x: 1, y: 1 }, b: { x: 1, y: 1 } }],
      }),
    },
    {
      name: 'vent overlaps exit',
      floor: makeValidBaseFloor({
        vents: [{ a: { x: 5, y: 0 }, b: { x: 1, y: 1 } }],
      }),
    },
    {
      name: 'two vents share endpoint',
      floor: makeValidBaseFloor({
        vents: [
          { a: { x: 1, y: 1 }, b: { x: 4, y: 1 } },
          { a: { x: 4, y: 1 }, b: { x: 1, y: 4 } },
        ],
      }),
    },
    {
      name: 'laser period <= 0',
      floor: makeValidBaseFloor({
        lasers: [{ x: 3, y: 2, period: 0, onSteps: [0] }],
      }),
    },
    {
      name: 'laser period > 6',
      floor: makeValidBaseFloor({
        lasers: [{ x: 3, y: 2, period: 7, onSteps: [0] }],
      }),
    },
    {
      name: 'laser empty onSteps',
      floor: makeValidBaseFloor({
        lasers: [{ x: 3, y: 2, period: 2, onSteps: [] }],
      }),
    },
    {
      name: 'laser invalid onSteps (>= period)',
      floor: makeValidBaseFloor({
        lasers: [{ x: 3, y: 2, period: 2, onSteps: [2] }],
      }),
    },
    {
      name: 'guard invalid range',
      floor: makeValidBaseFloor({
        guards: [
          {
            id: 'g1',
            range: 3 as unknown as 1 | 2,
            frames: [{ x: 2, y: 4, dir: 'N' }],
          },
        ],
      }),
    },
    {
      name: 'guard empty frames',
      floor: makeValidBaseFloor({
        guards: [{ id: 'g1', range: 1, frames: [] }],
      }),
    },
    {
      name: 'guard > 8 frames',
      floor: makeValidBaseFloor({
        guards: [
          {
            id: 'g1',
            range: 1,
            frames: Array.from({ length: 9 }, () => ({
              x: 2,
              y: 4,
              dir: 'N' as const,
            })),
          },
        ],
      }),
    },
    {
      name: 'guard invalid direction',
      floor: makeValidBaseFloor({
        guards: [
          {
            id: 'g1',
            range: 1,
            frames: [{ x: 2, y: 4, dir: 'NE' as unknown as Direction }],
          },
        ],
      }),
    },
    {
      name: 'turn-0 laser spawn hazard at start',
      floor: makeValidBaseFloor({
        lasers: [{ x: 0, y: 5, period: 2, onSteps: [0] }],
      }),
    },
    {
      name: 'turn-0 guard vision spawn hazard at start',
      floor: makeValidBaseFloor({
        guards: [
          { id: 'g1', range: 1, frames: [{ x: 0, y: 4, dir: 'S' }] },
        ],
      }),
    },
    {
      name: 'exceeds 10 walls cap',
      floor: makeValidBaseFloor({
        walls: Array.from({ length: 11 }, (_, i) => ({
          x: i % 6,
          y: Math.floor(i / 6),
        })),
      }),
    },
    {
      name: 'exceeds 2 vents cap',
      floor: makeValidBaseFloor({
        vents: [
          { a: { x: 0, y: 0 }, b: { x: 1, y: 0 } },
          { a: { x: 0, y: 1 }, b: { x: 1, y: 1 } },
          { a: { x: 0, y: 2 }, b: { x: 1, y: 2 } },
        ],
      }),
    },
    {
      name: 'exceeds 4 guards cap',
      floor: makeValidBaseFloor({
        guards: [
          { id: 'g1', range: 1, frames: [{ x: 1, y: 0, dir: 'S' }] },
          { id: 'g2', range: 1, frames: [{ x: 2, y: 0, dir: 'S' }] },
          { id: 'g3', range: 1, frames: [{ x: 3, y: 0, dir: 'S' }] },
          { id: 'g4', range: 1, frames: [{ x: 4, y: 0, dir: 'S' }] },
          { id: 'g5', range: 1, frames: [{ x: 4, y: 1, dir: 'S' }] },
        ],
      }),
    },
    {
      name: 'exceeds 6 total hazards cap (lasers + guards)',
      floor: makeValidBaseFloor({
        lasers: [
          { x: 0, y: 0, period: 2, onSteps: [0] },
          { x: 1, y: 0, period: 2, onSteps: [0] },
          { x: 2, y: 0, period: 2, onSteps: [0] },
          { x: 3, y: 0, period: 2, onSteps: [0] },
        ],
        guards: [
          { id: 'g1', range: 1, frames: [{ x: 4, y: 0, dir: 'S' }] },
          { id: 'g2', range: 1, frames: [{ x: 4, y: 1, dir: 'S' }] },
          { id: 'g3', range: 1, frames: [{ x: 4, y: 2, dir: 'S' }] },
        ],
      }),
    },
    {
      name: 'too short (par < 5)',
      floor: makeValidBaseFloor({
        start: { x: 0, y: 0 },
        loot: { x: 1, y: 0 },
        exit: { x: 2, y: 0 },
        bonus: null,
        walls: [],
        lasers: [],
        guards: [],
      }),
    },
    {
      name: 'unsolvable (blocked exit)',
      floor: makeValidBaseFloor({
        walls: [
          { x: 4, y: 0 },
          { x: 5, y: 1 },
        ],
      }),
    },
  ];

  for (const tc of cases) {
    const res = validateCustomVault(tc.floor);
    assert.equal(res.valid, false, `Expected invalid for case: ${tc.name}`);
  }
});

void test('validatePlantedTrapOnFloor rejects occupied laser and guard slots', () => {
  const floor = makeValidBaseFloor();

  const onLaser = validatePlantedTrapOnFloor(
    floor,
    { x: 3, y: 2 },
    'laser_even',
    'standard'
  );
  assert.equal(onLaser.valid, false);
  assert.match(onLaser.reason ?? '', /occupied/i);

  const onGuard = validatePlantedTrapOnFloor(
    floor,
    { x: 2, y: 4 },
    'sentry_spin',
    'standard'
  );
  assert.equal(onGuard.valid, false);
  assert.match(onGuard.reason ?? '', /occupied/i);

  const legal = validatePlantedTrapOnFloor(
    floor,
    { x: 1, y: 1 },
    'laser_odd',
    'standard'
  );
  assert.equal(legal.valid, true);
  assert.ok(legal.par !== undefined && legal.par >= 5);
});

void test('validateCustomVault and validatePlantedTrapOnFloor handle null, missing arrays, and invalid piece without throwing', () => {
  assert.equal(
    validateCustomVault(null as unknown as FloorConfig).valid,
    false
  );

  const missingWalls = makeValidBaseFloor();
  delete (missingWalls as Partial<FloorConfig>).walls;
  assert.equal(validateCustomVault(missingWalls).valid, false);

  const nonArrayWalls = {
    ...makeValidBaseFloor(),
    walls: 'not-an-array',
  } as unknown as FloorConfig;
  assert.equal(validateCustomVault(nonArrayWalls).valid, false);

  const missingGuards = makeValidBaseFloor();
  delete (missingGuards as Partial<FloorConfig>).guards;
  assert.equal(validateCustomVault(missingGuards).valid, false);

  const nonArrayGuards = {
    ...makeValidBaseFloor(),
    guards: { bad: true },
  } as unknown as FloorConfig;
  assert.equal(validateCustomVault(nonArrayGuards).valid, false);

  const floor = makeValidBaseFloor();
  assert.equal(
    validatePlantedTrapOnFloor(
      floor,
      null as unknown as Point,
      'laser_even',
      'standard'
    ).valid,
    false
  );
  assert.equal(
    validatePlantedTrapOnFloor(
      floor,
      { x: 1, y: 1 },
      'evil_piece' as unknown as TrapPieceKind,
      'standard'
    ).valid,
    false
  );
  assert.equal(
    validatePlantedTrapOnFloor(
      null as unknown as FloorConfig,
      { x: 1, y: 1 },
      'laser_even',
      'standard'
    ).valid,
    false
  );
});
