import {
  createInitialPlayState,
  DIR_DELTA,
  inBounds,
  isWall,
  stepFloor,
} from './engine';
import type { DailyModifierId, FloorConfig, Point } from './types';

export type SolveResult = {
  solvable: boolean;
  minMoves: number | null;
  minMovesWithBonus: number | null;
  minMovesNoVent: number | null;
  distinctRoutes: number;
  bestRoute: Point[];
  bestInputs: Point[];
  bonusRoute: Point[] | null;
};

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function lcm(a: number, b: number): number {
  return (a * b) / gcd(a, b);
}

export function dedupeSpatialRoute(route: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of route) {
    const prev = out[out.length - 1];
    if (!prev || prev.x !== p.x || prev.y !== p.y) {
      out.push(p);
    }
  }
  return out;
}

export function computeHazardPeriod(floor: FloorConfig): number {
  let period = 1;
  for (const g of floor.guards) {
    period = lcm(period, Math.max(1, g.frames.length));
  }
  for (const l of floor.lasers) {
    period = lcm(period, Math.max(1, l.period));
  }
  return Math.min(period, 240);
}

export function solveFloor(
  floor: FloorConfig,
  modifierId: DailyModifierId = 'standard',
  maxTurns = 28
): SolveResult {
  const period = computeHazardPeriod(floor);
  const startState = createInitialPlayState(floor);

  type Node = {
    state: typeof startState;
  };

  const visited = new Set<string>();
  const keyOf = (s: typeof startState) =>
    `${s.pos.x},${s.pos.y},${s.hasLoot ? 1 : 0},${s.hasBonus ? 1 : 0},${s.usedVent ? 1 : 0},${s.turn % period}`;

  const queue: Node[] = [{ state: startState }];
  visited.add(keyOf(startState));

  let minMoves: number | null = null;
  let minMovesWithBonus: number | null = null;
  let minMovesNoVent: number | null = null;
  let bestRoute: Point[] = [];
  let bestInputs: Point[] = [];
  let bonusRoute: Point[] | null = null;
  const distinctSignatures = new Set<string>();

  const offsets: Point[] = [
    { x: 0, y: 0 },
    DIR_DELTA.N,
    DIR_DELTA.E,
    DIR_DELTA.S,
    DIR_DELTA.W,
  ];

  let head = 0;
  while (head < queue.length) {
    const node = queue[head++]!;
    const cur = node.state;
    if (cur.turn >= maxTurns) continue;

    for (const d of offsets) {
      const target = { x: cur.pos.x + d.x, y: cur.pos.y + d.y };
      if (!inBounds(target, floor.size) || isWall(floor, target)) continue;

      const { nextState } = stepFloor(floor, cur, target, modifierId);
      if (nextState.status === 'caught') continue;

      if (nextState.status === 'cleared') {
        if (minMoves === null || nextState.turn < minMoves) {
          minMoves = nextState.turn;
          bestRoute = nextState.route;
          bestInputs = nextState.inputs;
        }
        if (
          nextState.hasBonus &&
          (minMovesWithBonus === null || nextState.turn < minMovesWithBonus)
        ) {
          minMovesWithBonus = nextState.turn;
          bonusRoute = nextState.route;
        }
        if (
          !nextState.usedVent &&
          (minMovesNoVent === null || nextState.turn < minMovesNoVent)
        ) {
          minMovesNoVent = nextState.turn;
        }
        const sig = `${nextState.usedVent ? 'V' : 'S'}:${nextState.hasBonus ? 'B' : 'N'}:${dedupeSpatialRoute(
          nextState.route
        )
          .map((p) => `${p.x}${p.y}`)
          .join('-')}`;
        distinctSignatures.add(sig);
        continue;
      }

      const k = keyOf(nextState);
      if (!visited.has(k)) {
        visited.add(k);
        queue.push({ state: nextState });
      }
    }
  }

  return {
    solvable: minMoves !== null,
    minMoves,
    minMovesWithBonus,
    minMovesNoVent,
    distinctRoutes: distinctSignatures.size,
    bestRoute,
    bestInputs,
    bonusRoute,
  };
}
