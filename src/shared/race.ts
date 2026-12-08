import {
  createInitialPlayState,
  detectHazardAt,
  isAdjacentOrSame,
  isWall,
  samePoint,
  stepFloor,
  type PlayState,
} from './engine';
import { computeHazardPeriod } from './solver';
import {
  PRESET_VAULT_TITLES,
  VAULT_LIMITS,
  asFloor,
  emptyLayout,
  parseLayout,
  validateSolution,
  type VaultLayout,
} from './layout';
import type { Direction, GuardSpec, Point } from './types';

export type Difficulty = 'Easy' | 'Medium' | 'Hard' | 'Brutal';

export const RACE_RULES = {
  CAUGHT_PENALTY_MS: 10_000,
  HINT_PENALTY_MS: 20_000,
  MAX_HINTS_PER_DAY: 3,
  ATTEMPT_IDLE_CAP_MS: 5 * 60 * 1000,
  MIN_LEADERBOARD_PLAYS: 5,
  MIN_PLAYS_FOR_CROWN: 5,
  MAX_ATTEMPTS_PER_DAY: 30,
  MAX_ACTIVE_RAID_ATTEMPTS: 30,
  VAULT_LIFETIME_MS: 72 * 60 * 60 * 1000,
  REPORT_HIDE_THRESHOLD: 3,
  RACE_ERRAND: 'Crack the vault faster than anyone.',
} as const;

export function attemptDeadline(
  mode: 'race' | 'raid' | 'training',
  startedAt: number,
  raidExpiresAt?: number
): number | null {
  if (mode === 'training') return null;
  const cap = startedAt + RACE_RULES.ATTEMPT_IDLE_CAP_MS;
  const closesAt =
    mode === 'race'
      ? (Math.floor(startedAt / 86_400_000) + 1) * 86_400_000
      : (raidExpiresAt ?? cap);
  return Math.min(cap, closesAt);
}

export const DAILY_VAULT_RULES = {
  parMin: 16,
  parMax: 28,
  maxOptimalSolutions: 3,
  maxNearOptimalSolutions: 12,
  nearOptimalWindow: 4,
  minDecoyBranches: 3,
  maxGuardCycle: 8,
  maxLaserPeriod: 6,
  maxHazardDensity: 0.24,
} as const;

export const PLAYER_VAULT_RULES = {
  parMin: 12,
  parMax: 28,
  maxOptimalSolutions: 3,
  maxNearOptimalSolutions: 12,
  nearOptimalWindow: 4,
  minDecoyBranches: 2,
  maxGuardCycle: 8,
  maxLaserPeriod: 6,
  maxHazardDensity: 0.32,
} as const;

export type VaultMetrics = {
  solvable: boolean;
  par: number | null;
  optimalSolutions: number;
  nearOptimalSolutions: number;
  decoyBranches: number;
  difficulty: Difficulty | null;
  bestInputs: Point[];
  bestRoute: Point[];
  counted: boolean;
  reason?: string;
};

export type RaceVault = {
  dayKey: string;
  caseNumber: number;
  title: string;
  layout: VaultLayout;
  metrics: VaultMetrics;
  hash: string;
  fallback?: boolean;
};

export const LAUNCH_DAY = '2026-12-08';
export function caseNumberFor(dayKey: string): number {
  return Math.max(
    1,
    Math.round(
      (Date.parse(`${dayKey}T00:00:00Z`) -
        Date.parse(`${LAUNCH_DAY}T00:00:00Z`)) /
        86400000
    ) + 1
  );
}

export type TrainingVault = {
  layout: VaultLayout;
  firstStep: Point;
  hints: string[];
};

export const TRAINING_HINTS = [
  'Tap a glowing tile to step. Your first move is marked.',
  'Tap your own tile to wait one turn. Guards and lasers move on every turn.',
  'Gold cones are guard sight. Red laser bars are lethal while lit.',
  'Steel grates are vents. Step on one to warp, or walk around it.',
  'Collect the diamond, then reach the green exit. Exits stay locked until you do.',
];

type LiteState = {
  pos: Point;
  turn: number;
  hasLoot: boolean;
  status: PlayState['status'];
};

type ShortestNode = {
  key: string;
  state: LiteState;
  inputs: Point[];
  route: Point[];
};

function liteState(state: PlayState): LiteState {
  return {
    pos: { ...state.pos },
    turn: state.turn,
    hasLoot: state.hasLoot,
    status: state.status,
  };
}

function stepLite(
  floor: ReturnType<typeof asFloor>,
  state: LiteState,
  target: Point
): { next: LiteState; caught: boolean; cleared: boolean } {
  const probe: PlayState = {
    pos: { ...state.pos },
    turn: state.turn,
    hasLoot: state.hasLoot,
    hasBonus: false,
    heat: 0,
    usedVent: false,
    waitedTurns: 0,
    route: [],
    inputs: [],
    status: state.status,
    caughtBy: null,
  };
  const { nextState } = stepFloor(floor, probe, target);
  return {
    next: {
      pos: nextState.pos,
      turn: nextState.turn,
      hasLoot: nextState.hasLoot,
      status: nextState.status,
    },
    caught: nextState.status === 'caught',
    cleared: nextState.status === 'cleared',
  };
}

function phaseKey(state: LiteState, period: number) {
  return `${state.pos.x},${state.pos.y},${state.hasLoot ? 1 : 0},${state.turn % period}`;
}

const moves = (pos: Point): Point[] => [
  { x: pos.x, y: pos.y },
  { x: pos.x + 1, y: pos.y },
  { x: pos.x - 1, y: pos.y },
  { x: pos.x, y: pos.y + 1 },
  { x: pos.x, y: pos.y - 1 },
];

function shortestPath(
  floor: ReturnType<typeof asFloor>,
  period: number,
  maxTurns = VAULT_LIMITS.actions
): ShortestNode | null {
  const start: ShortestNode = {
    key: phaseKey(liteState(createInitialPlayState(floor)), period),
    state: liteState(createInitialPlayState(floor)),
    inputs: [],
    route: [{ ...floor.start }],
  };
  const visited = new Set<string>([start.key]);
  const queue: ShortestNode[] = [start];
  let head = 0;
  while (head < queue.length) {
    const node = queue[head++]!;
    if (node.state.turn >= maxTurns) continue;
    for (const target of moves(node.state.pos)) {
      const result = stepLite(floor, node.state, target);
      if (result.caught || result.next.turn !== node.state.turn + 1) continue;
      if (result.cleared) {
        return {
          key: phaseKey(result.next, period),
          state: result.next,
          inputs: [...node.inputs, target],
          route: [...node.route, { ...result.next.pos }],
        };
      }
      const key = phaseKey(result.next, period);
      if (visited.has(key)) continue;
      visited.add(key);
      queue.push({
        key,
        state: result.next,
        inputs: [...node.inputs, target],
        route: [...node.route, { ...result.next.pos }],
      });
    }
  }
  return null;
}

export function shortestFromState(
  layout: VaultLayout | ReturnType<typeof asFloor>,
  state: PlayState,
  maxTurns = 60
): { turns: number; firstStep: Point } | null {
  const floor = 'motifId' in layout ? layout : asFloor(layout);
  const period = computeHazardPeriod(floor);
  const start: LiteState = liteState(state);
  const queue: Array<{ state: LiteState; turns: number; first: Point | null }> =
    [{ state: start, turns: 0, first: null }];
  const visited = new Set<string>([phaseKey(start, period)]);
  let head = 0;
  while (head < queue.length) {
    const node = queue[head++]!;
    if (node.turns >= maxTurns) continue;
    for (const target of moves(node.state.pos)) {
      const result = stepLite(floor, node.state, target);
      if (result.caught || result.next.turn !== node.state.turn + 1) continue;
      const first = node.first ?? target;
      if (result.cleared) return { turns: node.turns + 1, firstStep: first };
      const key = phaseKey(result.next, period);
      if (visited.has(key)) continue;
      visited.add(key);
      queue.push({ state: result.next, turns: node.turns + 1, first });
    }
  }
  return null;
}

function countRoutes(
  floor: ReturnType<typeof asFloor>,
  par: number,
  rules: typeof DAILY_VAULT_RULES | typeof PLAYER_VAULT_RULES
): { optimal: number; near: number; overflow: boolean } {
  const lastTurn = par + rules.nearOptimalWindow;
  const canFinishCache = new Map<string, boolean>();
  const canFinish = (state: LiteState): boolean => {
    if (state.status === 'cleared') return true;
    if (state.turn >= lastTurn || state.status === 'caught') return false;
    const key = phaseKey(state, lastTurn + 1);
    const cached = canFinishCache.get(key);
    if (cached !== undefined) return cached;
    const possible = moves(state.pos).some((target) => {
      const { next } = stepLite(floor, state, target);
      return next.turn > state.turn && canFinish(next);
    });
    canFinishCache.set(key, possible);
    return possible;
  };

  // One route is one ordered sequence of moves (including vent entries),
  // with no tile revisited on either side of collecting the diamond. Different
  // wait timings for that route are grouped by carrying every viable arrival.
  let optimal = 0;
  let near = 0;
  let prefixes = 0;
  const overLimit = () =>
    optimal > rules.maxOptimalSolutions || near > rules.maxNearOptimalSolutions;
  const search = (arrivals: LiteState[], visited: Set<string>) => {
    const state = arrivals[0]!;
    if (state.status === 'cleared') {
      if (arrivals.some(({ turn }) => turn === par)) optimal++;
      near++;
      return;
    }
    if (++prefixes > 20_000) return;

    const departures = new Map(
      arrivals.map((arrival) => [arrival.turn, arrival])
    );
    for (const arrival of arrivals) {
      let waiting = arrival;
      while (waiting.turn + 1 < lastTurn) {
        const { next } = stepLite(floor, waiting, waiting.pos);
        if (departures.has(next.turn) || !canFinish(next)) break;
        departures.set(next.turn, next);
        waiting = next;
      }
    }

    for (const target of moves(state.pos).slice(1)) {
      const nextArrivals = new Map<number, LiteState>();
      for (const departure of departures.values()) {
        const { next } = stepLite(floor, departure, target);
        if (next.turn > departure.turn && canFinish(next))
          nextArrivals.set(next.turn, next);
      }
      if (!nextArrivals.size) continue;
      const next = nextArrivals.values().next().value;
      if (!next) continue;
      const tile = pointKey(next.pos);
      if (next.hasLoot === state.hasLoot && visited.has(tile)) continue;
      const nextVisited =
        next.hasLoot === state.hasLoot ? new Set(visited) : new Set<string>();
      nextVisited.add(tile);
      search([...nextArrivals.values()], nextVisited);
      if (overLimit() || prefixes > 20_000) return;
    }
  };
  const start = liteState(createInitialPlayState(floor));
  search([start], new Set([pointKey(start.pos)]));
  return { optimal, near, overflow: prefixes > 20_000 };
}

function countDecoys(
  floor: ReturnType<typeof asFloor>,
  bestInputs: Point[],
  bestRoute: Point[],
  par: number
): number {
  const targets = new Set<string>();
  const routeKeys = new Set(bestRoute.map((p) => `${p.x},${p.y}`));
  let state = createInitialPlayState(floor);
  for (const input of bestInputs) {
    for (const target of moves(state.pos).slice(1)) {
      if (routeKeys.has(`${target.x},${target.y}`)) continue;
      const result = stepFloor(floor, state, target);
      if (
        result.nextState.turn !== state.turn + 1 ||
        result.nextState.status === 'cleared'
      )
        continue;
      if (result.nextState.status === 'caught') {
        targets.add(`${target.x},${target.y}`);
        continue;
      }
      const tail = shortestFromState(
        floor,
        result.nextState,
        par - state.turn - 1
      );
      if (!tail) targets.add(`${target.x},${target.y}`);
    }
    state = stepFloor(floor, state, input).nextState;
  }
  return targets.size;
}

function guardCycle(guard: GuardSpec) {
  return Math.max(1, guard.frames.length);
}

export function hazardDensity(layout: VaultLayout): number {
  const tiles = new Set<string>();
  for (const laser of layout.lasers) tiles.add(`${laser.x},${laser.y}`);
  for (const guard of layout.guards)
    for (const frame of guard.frames) tiles.add(`${frame.x},${frame.y}`);
  return tiles.size / 64;
}

export function difficultyFor(
  par: number,
  optimal: number,
  near: number,
  decoys: number,
  hazards: number
): Difficulty | null {
  if (optimal > DAILY_VAULT_RULES.maxOptimalSolutions) return null;
  if (near > DAILY_VAULT_RULES.maxNearOptimalSolutions) return null;
  if (par >= 22 && decoys >= 5 && hazards >= 2) return 'Brutal';
  if (par >= 16 && decoys >= 3) return 'Hard';
  if (par >= 12 && decoys >= 2) return 'Medium';
  return 'Easy';
}

export function analyzeVault(
  layout: VaultLayout,
  rules:
    typeof DAILY_VAULT_RULES | typeof PLAYER_VAULT_RULES = DAILY_VAULT_RULES
): VaultMetrics {
  const floor = asFloor(layout);
  const period = computeHazardPeriod(floor);
  const best = shortestPath(floor, period, rules.parMax);
  if (!best) {
    return {
      solvable: false,
      par: null,
      optimalSolutions: 0,
      nearOptimalSolutions: 0,
      decoyBranches: 0,
      difficulty: null,
      bestInputs: [],
      bestRoute: [],
      counted: false,
      reason: `No safe escape within ${rules.parMax} moves.`,
    };
  }
  const par = best.state.turn;
  if (par < rules.parMin)
    return {
      solvable: true,
      par,
      optimalSolutions: 1,
      nearOptimalSolutions: 1,
      decoyBranches: 0,
      difficulty: 'Easy',
      bestInputs: best.inputs,
      bestRoute: best.route,
      counted: false,
      reason: `Too short. Par must be at least ${rules.parMin} moves.`,
    };
  const counts = countRoutes(floor, par, rules);
  const decoys = countDecoys(floor, best.inputs, best.route, par);
  const hazards = layout.guards.length + layout.lasers.length;
  const difficulty = difficultyFor(
    par,
    counts.optimal,
    counts.near,
    decoys,
    hazards
  );
  const reason =
    hazardDensity(layout) > rules.maxHazardDensity
      ? 'Too many tiles contain security. Leave more safe space.'
      : counts.overflow
        ? 'This vault has too many distinct routes to verify fairly.'
        : counts.optimal === 0
          ? 'The fastest escape must have a route without repeated tiles on each leg.'
          : counts.optimal > rules.maxOptimalSolutions
            ? 'Too many optimal routes. Add one fair chokepoint.'
            : counts.near > rules.maxNearOptimalSolutions
              ? 'Too many near-optimal routes. Tighten the layout.'
              : decoys < rules.minDecoyBranches
                ? `Add at least ${rules.minDecoyBranches} believable dead ends.`
                : undefined;
  return {
    solvable: true,
    par,
    optimalSolutions: counts.optimal,
    nearOptimalSolutions: counts.near,
    decoyBranches: decoys,
    difficulty: reason ? null : difficulty,
    bestInputs: best.inputs,
    bestRoute: best.route,
    counted: true,
    ...(reason ? { reason } : {}),
  };
}

export function validateVaultForPublish(layout: VaultLayout): {
  ok: boolean;
  message: string;
  metrics: VaultMetrics;
} {
  const metrics = analyzeVault(layout, PLAYER_VAULT_RULES);
  if (!metrics.solvable)
    return {
      ok: false,
      message: metrics.reason ?? 'Vault has no verified escape.',
      metrics,
    };
  if (!metrics.counted || !metrics.difficulty)
    return {
      ok: false,
      message: metrics.reason ?? 'Vault does not meet the fair-play bounds.',
      metrics,
    };
  if (metrics.difficulty === 'Easy')
    return {
      ok: false,
      message: 'Player vaults must rate Medium or higher.',
      metrics,
    };
  if (metrics.bestInputs.length === 0)
    return { ok: false, message: 'Vault has no verified escape.', metrics };
  return { ok: true, message: 'Vault verified.', metrics };
}

function transformPoint(p: Point, orientation: number): Point {
  switch (orientation) {
    case 1:
      return { x: 7 - p.y, y: p.x };
    case 2:
      return { x: 7 - p.x, y: 7 - p.y };
    case 3:
      return { x: p.y, y: 7 - p.x };
    case 4:
      return { x: 7 - p.x, y: p.y };
    case 5:
      return { x: p.x, y: 7 - p.y };
    case 6:
      return { x: p.y, y: p.x };
    case 7:
      return { x: 7 - p.y, y: 7 - p.x };
    default:
      return { x: p.x, y: p.y };
  }
}
function transformDirection(d: Direction, orientation: number): Direction {
  const dx = d === 'E' ? 1 : d === 'W' ? -1 : 0;
  const dy = d === 'N' ? -1 : d === 'S' ? 1 : 0;
  let x = dx;
  let y = dy;
  if (orientation === 1) {
    x = -dy;
    y = dx;
  } else if (orientation === 2) {
    x = -dx;
    y = -dy;
  } else if (orientation === 3) {
    x = dy;
    y = -dx;
  } else if (orientation === 4) {
    x = -dx;
  } else if (orientation === 5) {
    y = -dy;
  } else if (orientation === 6) {
    x = dy;
    y = dx;
  } else if (orientation === 7) {
    x = -dy;
    y = -dx;
  }
  if (x > 0) return 'E';
  if (x < 0) return 'W';
  if (y > 0) return 'S';
  return 'N';
}
const pointKey = (p: Point) => `${p.x},${p.y}`;
function canonicalLayout(layout: VaultLayout): string {
  const orientations = Array.from({ length: 8 }, (_, orientation) => {
    const p = (point: Point) => transformPoint(point, orientation);
    const walls = layout.walls
      .map(p)
      .sort((a, b) => pointKey(a).localeCompare(pointKey(b)));
    const lasers = layout.lasers
      .map((laser) => ({
        ...p(laser),
        period: laser.period,
        onSteps: [...laser.onSteps].sort(),
      }))
      .sort((a, b) => pointKey(a).localeCompare(pointKey(b)));
    const vents = layout.vents
      .map((vent) => {
        const a = p(vent.a);
        const b = p(vent.b);
        return pointKey(a) <= pointKey(b)
          ? `${pointKey(a)}:${pointKey(b)}`
          : `${pointKey(b)}:${pointKey(a)}`;
      })
      .sort();
    const guards = layout.guards
      .map((guard) =>
        JSON.stringify({
          range: guard.range,
          frames: guard.frames.map((frame) => ({
            ...p(frame),
            dir: transformDirection(frame.dir, orientation),
          })),
        })
      )
      .sort();
    return JSON.stringify({
      start: p(layout.start),
      loot: p(layout.loot),
      exit: p(layout.exit),
      bonus: layout.bonus ? p(layout.bonus) : null,
      walls,
      vents,
      lasers,
      guards,
    });
  });
  orientations.sort();
  return orientations[0]!;
}
export function layoutHash(layout: VaultLayout): string {
  let hash = 2166136261;
  const text = canonicalLayout(layout);
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const makeRandom = mulberry32;

function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export const hashSeed = hashString;

function neighbors(point: Point): Point[] {
  return [
    { x: point.x + 1, y: point.y },
    { x: point.x - 1, y: point.y },
    { x: point.x, y: point.y + 1 },
    { x: point.x, y: point.y - 1 },
  ].filter((p) => p.x >= 0 && p.x < 8 && p.y >= 0 && p.y < 8);
}

function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

function inducedPath(random: () => number, target: number): Point[] | null {
  for (let attempt = 0; attempt < 90; attempt++) {
    const start = {
      x: Math.floor(random() * 8),
      y: Math.floor(random() * 8),
    };
    const path: Point[] = [{ ...start }];
    const used = new Set<string>([pointKey(start)]);
    let explored = 0;
    const extend = (): boolean => {
      if (path.length >= target) return true;
      if (++explored > 4_000) return false;
      const last = path[path.length - 1]!;
      const options = neighbors(last).filter((candidate) => {
        if (used.has(pointKey(candidate))) return false;
        for (let i = 0; i < path.length - 1; i++) {
          const p = path[i]!;
          if (Math.abs(p.x - candidate.x) + Math.abs(p.y - candidate.y) <= 1)
            return false;
        }
        return true;
      });
      for (const next of shuffle(options, random)) {
        path.push(next);
        used.add(pointKey(next));
        if (extend()) return true;
        path.pop();
        used.delete(pointKey(next));
      }
      return false;
    };
    if (extend()) return path;
  }
  return null;
}

function branchCells(path: Point[], random: () => number): Point[] {
  const route = new Set(path.map(pointKey));
  const candidates: Point[] = [];
  for (const point of path) {
    for (const neighbor of neighbors(point)) {
      if (route.has(pointKey(neighbor))) continue;
      const routeNeighbors = neighbors(neighbor).filter((other) =>
        route.has(pointKey(other))
      );
      if (routeNeighbors.length !== 1) continue;
      candidates.push(neighbor);
    }
  }
  const unique = [...new Map(candidates.map((p) => [pointKey(p), p])).values()];
  const chosen: Point[] = [];
  for (const candidate of shuffle(unique, random)) {
    if (chosen.length >= 4) break;
    if (
      chosen.some(
        (p) => Math.abs(p.x - candidate.x) + Math.abs(p.y - candidate.y) <= 1
      )
    )
      continue;
    chosen.push(candidate);
  }
  return chosen;
}

function buildCandidate(random: () => number): VaultLayout | null {
  const target = 16 + Math.floor(random() * 7);
  const path = inducedPath(random, target);
  if (!path) return null;
  const diamondIndex = Math.max(
    5,
    Math.floor(path.length * (0.45 + random() * 0.25))
  );
  const loot = path[Math.min(path.length - 2, diamondIndex)]!;
  const start = path[0]!;
  const exit = path[path.length - 1]!;
  const branches = branchCells(path, random);
  if (branches.length < 3) return null;
  const open = new Set([...path, ...branches].map(pointKey));
  const walls: Point[] = [];
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++)
      if (!open.has(`${x},${y}`)) walls.push({ x, y });

  const safeRoute = path.filter(
    (p) => !samePoint(p, start) && !samePoint(p, loot) && !samePoint(p, exit)
  );
  const lasers = [];
  if (safeRoute.length > 3 && random() < 0.8) {
    const laserPoint = safeRoute[Math.floor(random() * safeRoute.length)]!;
    const period = 2 + Math.floor(random() * 3);
    lasers.push({
      x: laserPoint.x,
      y: laserPoint.y,
      period,
      onSteps: [Math.floor(random() * period)],
    });
  }
  const guards: GuardSpec[] = [];
  for (const branch of branches.slice(0, 3)) {
    if (random() < 0.45) continue;
    const dirs: Direction[] = ['N', 'E', 'S', 'W', 'N', 'E'];
    guards.push({
      id: `guard_${guards.length + 1}`,
      range: random() < 0.65 ? 1 : 2,
      frames: dirs.map((dir) => ({ ...branch, dir })),
    });
  }
  if (guards.length === 0 && branches[0])
    guards.push({
      id: 'guard_1',
      range: 1,
      frames: (['W', 'N', 'E', 'S'] as Direction[]).map((dir) => ({
        ...branches[0]!,
        dir,
      })),
    });

  const layout: VaultLayout = {
    size: 8,
    start: { ...start },
    loot: { ...loot },
    exit: { ...exit },
    bonus: null,
    walls,
    vents: [],
    lasers,
    guards,
  };
  const parsed = parseLayout(layout, { ...VAULT_LIMITS, walls: 40 });
  if (!parsed.ok) return null;
  if (detectHazardAt(asFloor(parsed.layout), parsed.layout.start, 0))
    return null;
  return parsed.layout;
}

export function generateDailyVault(dayKey: string, salt = 0): RaceVault | null {
  const seed = hashString(`vaultline:${dayKey}:${salt}`);
  const random = mulberry32(seed);
  for (let attempt = 0; attempt < 80; attempt++) {
    const layout = buildCandidate(random);
    if (!layout) continue;
    const metrics = analyzeVault(layout);
    if (!metrics.solvable || !metrics.difficulty) continue;
    if (metrics.difficulty !== 'Hard' && metrics.difficulty !== 'Brutal')
      continue;
    const hash = layoutHash(layout);
    return {
      dayKey,
      caseNumber: caseNumberFor(dayKey),
      title: PRESET_VAULT_TITLES[seed % PRESET_VAULT_TITLES.length]!,
      layout,
      metrics,
      hash,
    };
  }
  return null;
}

function trainingLayout(): VaultLayout {
  const layout = emptyLayout();
  return {
    ...layout,
    start: { x: 0, y: 7 },
    loot: { x: 3, y: 5 },
    exit: { x: 7, y: 1 },
    walls: [
      { x: 1, y: 6 },
      { x: 2, y: 4 },
      { x: 3, y: 3 },
      { x: 5, y: 6 },
      { x: 6, y: 3 },
      { x: 4, y: 1 },
      { x: 1, y: 1 },
    ],
    lasers: [{ x: 5, y: 5, period: 2, onSteps: [0] }],
    guards: [
      {
        id: 'guard_1',
        range: 1,
        frames: [
          { x: 6, y: 6, dir: 'W' },
          { x: 6, y: 6, dir: 'N' },
          { x: 6, y: 6, dir: 'E' },
          { x: 6, y: 6, dir: 'S' },
        ],
      },
    ],
  };
}

export function trainingVault(): { race: RaceVault; training: TrainingVault } {
  const layout = trainingLayout();
  const metrics = analyzeVault(layout, PLAYER_VAULT_RULES);
  const firstStep = metrics.bestInputs[0] ?? layout.start;
  const race: RaceVault = {
    dayKey: 'training',
    caseNumber: 0,
    title: 'Practice Vault',
    layout,
    metrics,
    hash: layoutHash(layout),
  };
  return {
    race,
    training: {
      layout,
      firstStep,
      hints: TRAINING_HINTS,
    },
  };
}

export function raceRankKey(input: {
  userId: string;
  totalMs: number;
  penaltyMs: number;
  attempts: number;
  moves: number;
  clearedAt: number;
}): { score: number; member: string } {
  // Redis sorts equal numeric scores by member. Fixed-width fields preserve
  // every millisecond and all tie-breaks without packing them into a double.
  const attempts = String(input.attempts).padStart(2, '0');
  const moves = String(input.moves).padStart(3, '0');
  const clearedAt = String(input.clearedAt).padStart(16, '0');
  return {
    score: input.totalMs + input.penaltyMs,
    member: `${attempts}:${moves}:${clearedAt}:${input.userId}`,
  };
}

export function formatRaceTime(ms: number): string {
  const safe = Math.max(0, ms);
  const minutes = Math.floor(safe / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  const tenths = Math.floor((safe % 1000) / 100);
  return minutes > 0
    ? `${minutes}:${String(seconds).padStart(2, '0')}.${tenths}`
    : `${seconds}.${tenths}s`;
}

export function formatShareLine(ms: number, attempts: number): string {
  const seconds = Math.floor(ms / 1000);
  const time =
    seconds >= 60
      ? `${Math.floor(seconds / 60)}m ${seconds % 60}s`
      : `${seconds}s`;
  return `Cracked in ${time}, ${attempts} ${attempts === 1 ? 'try' : 'tries'}`;
}

export function formatRouteGlyph(vault: RaceVault, moves: number): string {
  return `VAULTLINE #${String(vault.caseNumber).padStart(3, '0')} · ${moves} moves · ${vault.metrics.difficulty ?? 'Vault'}`;
}

export function validateDailyMetrics(vault: RaceVault): string | null {
  const metrics = vault.metrics;
  if (!metrics.solvable || metrics.par === null) return 'unsolvable';
  if (metrics.par < DAILY_VAULT_RULES.parMin) return 'par too low';
  if (metrics.par > DAILY_VAULT_RULES.parMax) return 'par too high';
  if (metrics.optimalSolutions > DAILY_VAULT_RULES.maxOptimalSolutions)
    return 'too many optimal routes';
  if (metrics.nearOptimalSolutions > DAILY_VAULT_RULES.maxNearOptimalSolutions)
    return 'too many near-optimal routes';
  if (metrics.decoyBranches < DAILY_VAULT_RULES.minDecoyBranches)
    return 'not enough decoys';
  if (metrics.difficulty !== 'Hard' && metrics.difficulty !== 'Brutal')
    return 'not hard enough';
  if (hazardDensity(vault.layout) > DAILY_VAULT_RULES.maxHazardDensity)
    return 'lethal density too high';
  for (const guard of vault.layout.guards) {
    if (guard.frames.length > DAILY_VAULT_RULES.maxGuardCycle)
      return 'guard cycle too long';
    for (let i = 1; i < guard.frames.length; i++)
      if (!isAdjacentOrSame(guard.frames[i - 1]!, guard.frames[i]!))
        return 'guard patrol must move one tile at a time';
  }
  for (const laser of vault.layout.lasers)
    if (laser.period > DAILY_VAULT_RULES.maxLaserPeriod)
      return 'laser cycle too long';
  const proof = validateSolution(vault.layout, metrics.bestInputs);
  if (!proof.ok) return 'solver route rejected';
  return null;
}

export function rangeWithin(point: Point, size = 8): boolean {
  return point.x >= 0 && point.y >= 0 && point.x < size && point.y < size;
}

export function firstLegalTarget(
  state: PlayState,
  target: Point,
  floor: ReturnType<typeof asFloor>
): Point {
  if (
    rangeWithin(target) &&
    !isWall(floor, target) &&
    isAdjacentOrSame(state.pos, target)
  )
    return { ...target };
  return { ...state.pos };
}

export function directionTo(from: Point, to: Point): Point {
  return { x: to.x - from.x, y: to.y - from.y };
}

export function clampMove(
  state: PlayState,
  target: Point,
  floor: ReturnType<typeof asFloor>
): Point {
  return firstLegalTarget(state, target, floor);
}

export function isTrainingCleared(state: PlayState): boolean {
  return state.status === 'cleared';
}

export const _test = {
  countRoutes,
  countDecoys,
  shortestPath,
  canonicalLayout,
  inducedPath,
  branchCells,
  guardCycle,
  buildCandidate,
};
