import type { VaultLayout } from './layout';

export type Direction = 'N' | 'E' | 'S' | 'W';
export type Point = { x: number; y: number };
export type GuardFrame = Point & { dir: Direction };
export type GuardSpec = {
  id: string;
  range: 1 | 2;
  frames: GuardFrame[];
  kind?: 'dog';
};
export type LaserSpec = Point & { period: number; onSteps: number[] };
export type VentPair = { a: Point; b: Point };
export type SecurityTile = Point &
  // Keep 'plate' readable in saved layouts; it now acts as ordinary floor.
  (
    | { kind: 'shutter' | 'plate' | 'hole' }
    | { kind: 'turnstile'; dir: Direction }
    | { kind: 'mine'; armedOn: 0 | 1 }
  );
export type FloorConfig = VaultLayout & { title: string };
