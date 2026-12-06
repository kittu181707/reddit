import type {
  DailyModifierId,
  DailyObjective,
  Direction,
  FloorConfig,
  FloorOutcome,
  Grade,
  GuardSpec,
  LaserSpec,
  Point,
  RankTitle,
} from './types';

export type PlayState = {
  pos: Point;
  turn: number;
  hasLoot: boolean;
  hasBonus: boolean;
  heat: number;
  usedVent: boolean;
  waitedTurns: number;
  route: Point[];
  inputs: Point[];
  status: 'playing' | 'caught' | 'cleared';
  caughtBy: 'guard' | 'laser' | null;
};

export type StepEvent =
  | 'step'
  | 'wait'
  | 'vent'
  | 'loot'
  | 'bonus'
  | 'caught'
  | 'cleared';

export const DIR_DELTA: Record<Direction, Point> = {
  N: { x: 0, y: -1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: 1 },
  W: { x: -1, y: 0 },
};

export function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

export function inBounds(p: Point, size: number): boolean {
  return p.x >= 0 && p.x < size && p.y >= 0 && p.y < size;
}

export function isWall(floor: FloorConfig, p: Point): boolean {
  return floor.walls.some((w) => w.x === p.x && w.y === p.y);
}

export function isAdjacentOrSame(a: Point, b: Point): boolean {
  const dist = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  return dist === 0 || dist === 1;
}

export function resolveVent(
  floor: FloorConfig,
  p: Point
): { dest: Point; usedVent: boolean } {
  for (const v of floor.vents) {
    if (samePoint(v.a, p)) return { dest: { ...v.b }, usedVent: true };
    if (samePoint(v.b, p)) return { dest: { ...v.a }, usedVent: true };
  }
  return { dest: p, usedVent: false };
}

export function isLaserActive(laser: LaserSpec, turn: number): boolean {
  const idx = ((turn % laser.period) + laser.period) % laser.period;
  return laser.onSteps.includes(idx);
}

export function getGuardFrame(guard: GuardSpec, turn: number) {
  const idx = ((turn % guard.frames.length) + guard.frames.length) % guard.frames.length;
  return guard.frames[idx]!;
}

export function getGuardVisionTiles(
  floor: FloorConfig,
  guard: GuardSpec,
  turn: number
): Point[] {
  const frame = getGuardFrame(guard, turn);
  const delta = DIR_DELTA[frame.dir];
  const tiles: Point[] = [{ x: frame.x, y: frame.y }];
  for (let step = 1; step <= guard.range; step++) {
    const next = { x: frame.x + delta.x * step, y: frame.y + delta.y * step };
    if (!inBounds(next, floor.size) || isWall(floor, next)) {
      break;
    }
    tiles.push(next);
  }
  return tiles;
}

export function detectHazardAt(
  floor: FloorConfig,
  pos: Point,
  turn: number
): 'guard' | 'laser' | null {
  for (const laser of floor.lasers) {
    if (samePoint(laser, pos) && isLaserActive(laser, turn)) {
      return 'laser';
    }
  }
  for (const guard of floor.guards) {
    const vision = getGuardVisionTiles(floor, guard, turn);
    if (vision.some((t) => samePoint(t, pos))) {
      return 'guard';
    }
  }
  return null;
}

export function createInitialPlayState(floor: FloorConfig): PlayState {
  return {
    pos: { ...floor.start },
    turn: 0,
    hasLoot: false,
    hasBonus: false,
    heat: 0,
    usedVent: false,
    waitedTurns: 0,
    route: [{ ...floor.start }],
    inputs: [],
    status: 'playing',
    caughtBy: null,
  };
}

export function stepFloor(
  floor: FloorConfig,
  state: PlayState,
  target: Point,
  modifierId: DailyModifierId = 'standard'
): { nextState: PlayState; event: StepEvent } {
  if (state.status !== 'playing') {
    return { nextState: state, event: 'wait' };
  }
  if (!inBounds(target, floor.size) || isWall(floor, target)) {
    return { nextState: state, event: 'wait' };
  }
  if (!isAdjacentOrSame(state.pos, target)) {
    return { nextState: state, event: 'wait' };
  }

  const waited = samePoint(state.pos, target);
  const nextTurn = state.turn + 1;
  const ventResult = waited
    ? { dest: target, usedVent: false }
    : resolveVent(floor, target);

  const landed = ventResult.dest;
  const heatGain = ventResult.usedVent
    ? modifierId === 'vent_heatwave'
      ? 2
      : 1
    : 0;

  const pickedLoot = !state.hasLoot && samePoint(landed, floor.loot);
  const pickedBonus =
    !state.hasBonus && floor.bonus !== null && samePoint(landed, floor.bonus);

  const hasLoot = state.hasLoot || pickedLoot;
  const hasBonus = state.hasBonus || pickedBonus;
  const heat = state.heat + heatGain;
  const usedVent = state.usedVent || ventResult.usedVent;
  const waitedTurns = state.waitedTurns + (waited ? 1 : 0);
  const route = [...state.route, { ...landed }];
  const inputs = [...state.inputs, { ...target }];

  const hazard = detectHazardAt(floor, landed, nextTurn);
  if (hazard !== null) {
    return {
      nextState: {
        pos: landed,
        turn: nextTurn,
        hasLoot,
        hasBonus,
        heat,
        usedVent,
        waitedTurns,
        route,
        inputs,
        status: 'caught',
        caughtBy: hazard,
      },
      event: 'caught',
    };
  }

  if (hasLoot && samePoint(landed, floor.exit)) {
    return {
      nextState: {
        pos: landed,
        turn: nextTurn,
        hasLoot,
        hasBonus,
        heat,
        usedVent,
        waitedTurns,
        route,
        inputs,
        status: 'cleared',
        caughtBy: null,
      },
      event: 'cleared',
    };
  }

  let event: StepEvent = waited ? 'wait' : 'step';
  if (ventResult.usedVent) event = 'vent';
  else if (pickedLoot) event = 'loot';
  else if (pickedBonus) event = 'bonus';

  return {
    nextState: {
      pos: landed,
      turn: nextTurn,
      hasLoot,
      hasBonus,
      heat,
      usedVent,
      waitedTurns,
      route,
      inputs,
      status: 'playing',
      caughtBy: null,
    },
    event,
  };
}

export function computeHeistScore(
  outcomes: FloorOutcome[],
  modifierId: DailyModifierId = 'standard'
): {
  grade: Grade;
  totalMoves: number;
  totalPar: number;
  totalHeat: number;
  bonusCount: number;
  score: number;
} {
  let totalMoves = 0;
  let totalPar = 0;
  let totalHeat = 0;
  let bonusCount = 0;
  for (const o of outcomes) {
    if (!o.cleared) continue;
    totalMoves += o.moves;
    totalPar += o.par;
    totalHeat += o.heatAdded;
    if (o.gotBonus) bonusCount += 1;
  }
  const clearedCount = outcomes.filter((o) => o.cleared).length;
  if (clearedCount === 0) {
    return {
      grade: 'C',
      totalMoves,
      totalPar,
      totalHeat,
      bonusCount,
      score: 0,
    };
  }

  const moveDelta = Math.max(0, totalMoves - totalPar);
  const bonusValue = modifierId === 'bonus_rush' ? 350 : 200;
  const score = Math.max(
    100,
    clearedCount * 500 + bonusCount * bonusValue - moveDelta * 25 - totalHeat * 60
  );

  let grade: Grade = 'C';
  if (clearedCount === 3 && moveDelta <= 2 && totalHeat <= 1 && bonusCount >= 1) {
    grade = 'S';
  } else if (clearedCount >= 2 && moveDelta <= 4 && totalHeat <= 2) {
    grade = 'A';
  } else if (clearedCount >= 1 && moveDelta <= 6) {
    grade = 'B';
  }

  return { grade, totalMoves, totalPar, totalHeat, bonusCount, score };
}

export function formatRouteGlyph(
  caseNumber: number,
  outcomes: FloorOutcome[],
  grade: Grade
): string {
  const num = String(caseNumber).padStart(3, '0');
  const parts = outcomes
    .filter((o) => o.cleared)
    .map((o) => {
      const ventMark = o.usedVent ? 'V' : '';
      const bonusMark = o.gotBonus ? '+' : '';
      return `F${o.floorIndex}:${o.moves}/${o.par}${ventMark}${bonusMark}`;
    });
  if (parts.length === 0) {
    const firstOutcome = outcomes[0];
    return `VAULTLINE #${num} [${grade}] | ${firstOutcome ? `F${firstOutcome.floorIndex}:X(${firstOutcome.moves})` : 'CAUGHT'}`;
  }
  return `VAULTLINE #${num} [${grade}] | ${parts.join(' · ')}`;
}

export function getRankForClears(cumulativeClears: number): RankTitle {
  if (cumulativeClears >= 15) return 'Phantom';
  if (cumulativeClears >= 7) return 'Cat Burglar';
  if (cumulativeClears >= 3) return 'Lockpick';
  return 'Rookie';
}

export function evaluateDailyObjectives(
  outcomes: FloorOutcome[]
): DailyObjective[] {
  const cleared = outcomes.filter((o) => o.cleared);
  return [
    {
      id: 'no_wait',
      label: 'Ghost Stepper (No Wait)',
      achieved:
        cleared.length > 0 &&
        cleared.every((o) => (o.waitedTurns ?? 0) === 0),
    },
    {
      id: 'vent_risk',
      label: 'Vent Runner (Shortcut)',
      achieved: cleared.some((o) => o.usedVent),
    },
    {
      id: 'ruby_grab',
      label: 'Ruby Hunter (Bonus)',
      achieved: cleared.some((o) => o.gotBonus),
    },
  ];
}
