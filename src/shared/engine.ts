import type {
  Direction,
  FloorConfig,
  GuardSpec,
  LaserSpec,
  Point,
} from './types';

export type PlayState = {
  pos: Point;
  turn: number;
  hasLoot: boolean;
  hasBonus: boolean;
  route: Point[];
  inputs: Point[];
  status: 'playing' | 'caught' | 'cleared';
  caughtBy: 'guard' | 'dog' | 'laser' | 'plate' | 'hole' | 'mine' | null;
};

export type StepEvent =
  'step' | 'wait' | 'vent' | 'loot' | 'bonus' | 'caught' | 'cleared';

export const DIR_DELTA: Record<Direction, Point> = {
  N: { x: 0, y: -1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: 1 },
  W: { x: -1, y: 0 },
};

export function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

export function directionBetween(from: Point, to: Point): Direction {
  if (to.x > from.x) return 'E';
  if (to.x < from.x) return 'W';
  return to.y > from.y ? 'S' : 'N';
}

export function inBounds(p: Point, size: number): boolean {
  return (
    Number.isInteger(p.x) &&
    Number.isInteger(p.y) &&
    p.x >= 0 &&
    p.x < size &&
    p.y >= 0 &&
    p.y < size
  );
}

export function isWall(floor: FloorConfig, p: Point): boolean {
  return floor.walls.some((wall) => samePoint(wall, p));
}

export function isAdjacentOrSame(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) <= 1;
}

export function canStep(
  floor: FloorConfig,
  from: Point,
  target: Point,
  hasLoot: boolean
): boolean {
  if (
    !inBounds(target, floor.size) ||
    !isAdjacentOrSame(from, target) ||
    isWall(floor, target)
  )
    return false;
  if (samePoint(from, target)) return true;
  const tile = floor.security?.find((item) => samePoint(item, target));
  if (tile?.kind === 'shutter') return hasLoot;
  if (tile?.kind === 'turnstile')
    return directionBetween(from, target) === tile.dir;
  return true;
}

function resolveVent(floor: FloorConfig, target: Point): Point {
  for (const vent of floor.vents) {
    if (samePoint(vent.a, target)) return vent.b;
    if (samePoint(vent.b, target)) return vent.a;
  }
  return target;
}

export function isLaserActive(laser: LaserSpec, turn: number): boolean {
  return laser.onSteps.includes(turn % laser.period);
}

export function isMineArmed(mine: { armedOn: 0 | 1 }, turn: number): boolean {
  return turn % 2 === mine.armedOn;
}

export function getGuardFrame(guard: GuardSpec, turn: number) {
  return guard.frames[turn % guard.frames.length]!;
}

export function getGuardVisionTiles(
  floor: FloorConfig,
  guard: GuardSpec,
  turn: number
): Point[] {
  const frame = getGuardFrame(guard, turn);
  const delta = DIR_DELTA[frame.dir];
  const tiles: Point[] = [{ x: frame.x, y: frame.y }];
  if (guard.kind === 'dog') return tiles;
  for (let step = 1; step <= guard.range; step++) {
    const next = { x: frame.x + delta.x * step, y: frame.y + delta.y * step };
    if (!inBounds(next, floor.size) || isWall(floor, next)) break;
    tiles.push(next);
  }
  return tiles;
}

export function detectHazardAt(
  floor: FloorConfig,
  pos: Point,
  turn: number
): 'guard' | 'dog' | 'laser' | null {
  if (
    floor.lasers.some(
      (laser) => samePoint(laser, pos) && isLaserActive(laser, turn)
    )
  )
    return 'laser';
  const guard = floor.guards.find((patrol) =>
    getGuardVisionTiles(floor, patrol, turn).some((tile) =>
      samePoint(tile, pos)
    )
  );
  return guard ? (guard.kind === 'dog' ? 'dog' : 'guard') : null;
}

export function dogHearsWait(
  floor: FloorConfig,
  pos: Point,
  turn: number
): boolean {
  return floor.guards.some(
    (guard) =>
      guard.kind === 'dog' && isAdjacentOrSame(getGuardFrame(guard, turn), pos)
  );
}

export function createInitialPlayState(floor: FloorConfig): PlayState {
  return {
    pos: { ...floor.start },
    turn: 0,
    hasLoot: false,
    hasBonus: false,
    route: [{ ...floor.start }],
    inputs: [],
    status: 'playing',
    caughtBy: null,
  };
}

export function stepFloor(
  floor: FloorConfig,
  state: PlayState,
  target: Point
): { nextState: PlayState; event: StepEvent } {
  if (
    state.status !== 'playing' ||
    !canStep(floor, state.pos, target, state.hasLoot)
  )
    return { nextState: state, event: 'wait' };

  const waited = samePoint(state.pos, target);
  const landed = waited ? target : resolveVent(floor, target);
  const turn = state.turn + 1;
  const pickedLoot = !state.hasLoot && samePoint(landed, floor.loot);
  const pickedBonus =
    !state.hasBonus && floor.bonus !== null && samePoint(landed, floor.bonus);
  const hasLoot = state.hasLoot || pickedLoot;
  const security = floor.security?.find((tile) => samePoint(tile, landed));
  let tileCatch: PlayState['caughtBy'] = null;
  if (security?.kind === 'hole') tileCatch = 'hole';
  if (security?.kind === 'plate' && waited) tileCatch = 'plate';
  if (security?.kind === 'mine' && !waited && isMineArmed(security, turn))
    tileCatch = 'mine';
  const caughtBy =
    tileCatch ??
    detectHazardAt(floor, landed, turn) ??
    (waited && dogHearsWait(floor, landed, turn) ? 'dog' : null);
  const status = caughtBy
    ? 'caught'
    : hasLoot && samePoint(landed, floor.exit)
      ? 'cleared'
      : 'playing';

  let event: StepEvent = waited ? 'wait' : 'step';
  if (status !== 'playing') event = status;
  else if (!samePoint(landed, target)) event = 'vent';
  else if (pickedLoot) event = 'loot';
  else if (pickedBonus) event = 'bonus';

  return {
    nextState: {
      pos: { ...landed },
      turn,
      hasLoot,
      hasBonus: state.hasBonus || pickedBonus,
      route: [...state.route, { ...landed }],
      inputs: [...state.inputs, { ...target }],
      status,
      caughtBy,
    },
    event,
  };
}
