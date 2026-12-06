import {
  detectHazardAt,
  DIR_DELTA,
  getGuardVisionTiles,
  inBounds,
  isLaserActive,
  isWall,
  resolveVent,
  samePoint,
  type PlayState,
} from '../shared/engine';
import type { FloorConfig, Point } from '../shared/types';

export type TensionLabel = 'CALM' | 'ALERT' | 'DANGER' | 'CRITICAL';

export type BoardTension = {
  value: number;
  label: TensionLabel;
  color: string;
  safeMoves: number;
  dangerMoves: number;
  nearestThreat: number;
};

const TENSION_COLORS: Record<TensionLabel, string> = {
  CALM: '#2AA198',
  ALERT: '#D4A843',
  DANGER: '#F59E0B',
  CRITICAL: '#E85D3F',
};

function manhattan(a: Point, b: Point): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function computeBoardTension(
  floor: FloorConfig,
  state: PlayState
): BoardTension {
  if (state.status === 'caught') {
    return {
      value: 1,
      label: 'CRITICAL',
      color: TENSION_COLORS.CRITICAL,
      safeMoves: 0,
      dangerMoves: 0,
      nearestThreat: 0,
    };
  }
  if (state.status === 'cleared') {
    return {
      value: 0.08,
      label: 'CALM',
      color: TENSION_COLORS.CALM,
      safeMoves: 1,
      dangerMoves: 0,
      nearestThreat: 99,
    };
  }

  const candidates: Point[] = [{ ...state.pos }];
  for (const delta of Object.values(DIR_DELTA)) {
    const next = { x: state.pos.x + delta.x, y: state.pos.y + delta.y };
    if (inBounds(next, floor.size) && !isWall(floor, next)) {
      candidates.push(next);
    }
  }

  let safeMoves = 0;
  let dangerMoves = 0;
  for (const target of candidates) {
    const waited = samePoint(target, state.pos);
    const landing = waited ? target : resolveVent(floor, target).dest;
    if (detectHazardAt(floor, landing, state.turn + 1) === null) {
      safeMoves += 1;
    } else {
      dangerMoves += 1;
    }
  }

  let nearestThreat = 99;
  for (const guard of floor.guards) {
    for (const tile of getGuardVisionTiles(floor, guard, state.turn + 1)) {
      nearestThreat = Math.min(nearestThreat, manhattan(state.pos, tile));
    }
  }
  for (const laser of floor.lasers) {
    if (!isLaserActive(laser, state.turn + 1)) continue;
    nearestThreat = Math.min(
      nearestThreat,
      manhattan(state.pos, { x: laser.x, y: laser.y })
    );
  }

  const totalMoves = safeMoves + dangerMoves;
  const dangerRatio = totalMoves > 0 ? dangerMoves / totalMoves : 0;
  const proximity = Math.max(0, Math.min(3, nearestThreat)) / 3;
  const pace = Math.min(1, state.turn / Math.max(1, floor.par));
  const lootPressure = state.hasLoot ? 0.08 : 0;

  let value =
    0.1 +
    dangerRatio * 0.38 +
    (1 - proximity) * 0.22 +
    pace * 0.18 +
    lootPressure;
  if (safeMoves === 0) value = Math.max(value, 0.9);
  value = clamp01(value);

  const label: TensionLabel =
    value >= 0.82
      ? 'CRITICAL'
      : value >= 0.58
        ? 'DANGER'
        : value >= 0.32
          ? 'ALERT'
          : 'CALM';

  return {
    value,
    label,
    color: TENSION_COLORS[label],
    safeMoves,
    dangerMoves,
    nearestThreat,
  };
}
