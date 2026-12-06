import type {
  DailyHeist,
  DayStats,
  FloorConfig,
  FloorOutcome,
  Grade,
  Point,
  RaidVault,
  TrapPieceKind,
} from './types';

export type InitResponse = {
  type: 'init';
  postId: string;
  username: string;
  tomorrowDayKey: string;
  heist: DailyHeist;
  stats: DayStats;
  raidQueue: RaidVault[];
  streak: number;
  plantedTomorrow: boolean;
};

export type CompleteRunRequest = {
  dayKey: string;
  outcomes: FloorOutcome[];
};

export type CompleteRunResponse = {
  type: 'complete-run';
  stats: DayStats;
  grade: Grade;
  score: number;
  beatPct: number;
  streak: number;
  escaped: boolean;
};

export type PlantTrapRequest = {
  floorIndex: 2 | 3;
  slot: Point;
  piece: TrapPieceKind;
  targetDayKey?: string;
};

export type PlantTrapResponse = {
  ok: boolean;
  message: string;
  par?: number;
};

export type RaidResultRequest = {
  vaultId: string;
  cleared: boolean;
};

export type CreateVaultRequest = {
  titlePreset: string;
  floor: FloorConfig;
};

export type CreateVaultResponse = {
  ok: boolean;
  message: string;
  vault?: RaidVault;
};

export type ShareRouteRequest = {
  glyph: string;
  note: string;
};

export type ShareRouteResponse = {
  ok: boolean;
  message: string;
};

export type SubscribeResponse = {
  ok: boolean;
  message: string;
  subscribed?: boolean;
};
