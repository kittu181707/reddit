import type { FloorConfig } from './types';

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

export function computeHazardPeriod(floor: FloorConfig): number {
  const cycles = [
    ...floor.guards.map((guard) => guard.frames.length),
    ...floor.lasers.map((laser) => laser.period),
    ...(floor.security?.some((tile) => tile.kind === 'mine') ? [2] : []),
  ];
  return cycles.reduce(
    (period, cycle) => (period * cycle) / gcd(period, cycle),
    1
  );
}
