import type {
  LeaderboardEntry,
  ProgressReward,
  ProgressUpdate,
  PublicProfile,
} from './gamification';
import type {
  DailyHeist,
  DayStats,
  FloorConfig,
  FloorOutcome,
  Grade,
  HintKind,
  HintsSeen,
  Point,
  RaidVault,
  RankTitle,
  TrapPieceKind,
  TrapReport,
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
  cumulativeClears: number;
  rank: RankTitle;
  hintsSeen: HintsSeen;
  plantedTomorrow: boolean;
  yourTrapReport: TrapReport | null;
  deadliestYesterdayTrap: TrapReport | null;
  profile?: PublicProfile;
  leaderboard?: LeaderboardEntry[];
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
  beatPct: number | null;
  streak: number;
  cumulativeClears: number;
  rank: RankTitle;
  escaped: boolean;
  profile?: PublicProfile;
  reward?: ProgressReward;
  leaderboard?: LeaderboardEntry[];
};

export type HintSeenRequest = {
  hint: HintKind;
};

export type HintSeenResponse = {
  ok: boolean;
  hintsSeen: HintsSeen;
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
  progress?: ProgressUpdate;
};

export type RaidResultRequest = {
  vaultId: string;
  cleared: boolean;
};

export type RaidResultResponse = {
  ok: boolean;
  message?: string;
  progress?: ProgressUpdate;
};

export type CreateVaultRequest = {
  titlePreset: string;
  floor: FloorConfig;
};

export type CreateVaultResponse = {
  ok: boolean;
  message: string;
  vault?: RaidVault;
  progress?: ProgressUpdate;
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
