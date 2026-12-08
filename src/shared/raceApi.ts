import type { PlayState, StepEvent } from './engine';
import type { VaultContents, VaultLayout } from './layout';
import type { Difficulty } from './race';
import type { Point } from './types';

export type AttemptMode = 'race' | 'training' | 'raid';
export type AttemptStatus = 'active' | 'cleared' | 'caught' | 'abandoned';

export type PublicUser = {
  id: string;
  username: string;
};

export type DailyVaultView = {
  dayKey: string;
  caseNumber: number;
  title: string;
  difficulty: Difficulty;
  par: number;
  layout: VaultLayout;
};

export type SplashResponse = {
  vault: DailyVaultView;
  payoff: string;
  serverNow: number;
};

export type AttemptView = {
  id: string;
  mode: AttemptMode;
  vaultId: string;
  startedAt: number;
  finishedAt: number | null;
  expiresAt: number | null;
  firstStep: Point | null;
  status: AttemptStatus;
  state: PlayState;
  actions: Point[];
};

export type RaceEntryView = {
  totalMs: number;
  penaltyMs: number;
  attempts: number;
  caught: number;
  hints: number;
  clearedAt: number | null;
  clearMoves: number | null;
  clearAttemptId: string | null;
  openAttempt: AttemptView | null;
};

export type LeaderRow = {
  rank: number;
  userId: string;
  username: string;
  totalMs: number;
  penaltyMs: number;
  attempts: number;
  moves: number;
  clearedAt: number;
  isYou: boolean;
};

export type LeaderboardView = {
  dayKey: string;
  rows: LeaderRow[];
  you: LeaderRow | null;
  plays: number | null;
  clears: number | null;
  crowdVisible: boolean;
};

export type ProfileView = {
  xp: number;
  streak: number;
  bestMs: number | null;
  clearedDays: number;
  rankTitle: 'Rookie' | 'Lockpick' | 'Cat Burglar' | 'Phantom';
  trainingDone: boolean;
  published: number;
  raidsCleared: number;
};

export type BuilderDraft = {
  title: string;
  layout: VaultLayout;
  updatedAt: number;
};

export type PublishedVaultView = {
  id: string;
  title: string;
  author: PublicUser;
  publishedAt: number;
  difficulty: Difficulty;
  par: number;
  expiresAt: number;
  plays: number;
  clears: number;
  isCrew: boolean;
  archived: boolean;
  hidden: boolean;
};

export type BuilderView = {
  unlocked: boolean;
  canPublishToday: boolean;
  draft: BuilderDraft | null;
  published: PublishedVaultView | null;
  earlierVaults: PublishedVaultView[];
};

export type RaidTopRow = {
  rank: number;
  username: string;
  timeMs: number;
};

export type RaidCard = {
  id: string;
  title: string;
  author: PublicUser;
  isCrew: boolean;
  difficulty: Difficulty;
  par: number;
  publishedAt: number;
  expiresAt: number;
  plays: number;
  clears: number;
  top3: RaidTopRow[];
  isOwn: boolean;
  played: boolean;
  canResume?: boolean;
  contents: VaultContents;
};

export type RaidVaultView = RaidCard & {
  layout: VaultLayout;
};

export type VaultOfDay = {
  title: string;
  author: string;
  plays: number;
};

export type InitResponse = {
  type: 'vaultline-init';
  serverNow: number;
  dayKey: string;
  vault: DailyVaultView;
  user: PublicUser | null;
  entry: RaceEntryView | null;
  leaderboard: LeaderboardView;
  builder: BuilderView;
  trainingDone: boolean;
  profile: ProfileView;
  raids: RaidCard[];
  recentRaid: RaidCard | null;
  vaultOfTheDay: VaultOfDay | null;
  payoff: string;
  discussionUrl: string | null;
};

export type BeginAttemptResponse = {
  serverNow: number;
  attempt: AttemptView;
  vault: DailyVaultView | RaidVaultView;
  entry: RaceEntryView | null;
};

export type MoveAttemptResponse = {
  serverNow: number;
  attempt: AttemptView;
  event: StepEvent | null;
};

export type FinishAttemptResponse = {
  serverNow: number;
  result: 'cleared' | 'caught' | 'abandoned';
  attempt: AttemptView;
  elapsedMs: number;
  entry: RaceEntryView | null;
  leaderboard: LeaderboardView;
  rank: number | null;
  shareLine: string;
  message: string;
  raid: RaidCard | null;
  discussionUrl: string | null;
};

export type HintResponse = {
  hint: string | null;
  hintsUsed: number;
  penaltyMs: number;
};

export type PublishVaultResponse = {
  vault: PublishedVaultView;
  message: string;
  metrics: {
    par: number;
    difficulty: Difficulty;
    optimalSolutions: number;
    nearOptimalSolutions: number;
    decoyBranches: number;
  };
};

export type RaidsResponse = {
  serverNow: number;
  vaults: RaidCard[];
  vaultOfTheDay: VaultOfDay | null;
  recentRaid: RaidCard | null;
};

export type ReportVaultResponse = {
  ok: boolean;
  hidden: boolean;
  message: string;
};

export type CommentResultResponse = {
  ok: boolean;
  message: string;
};
