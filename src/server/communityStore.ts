import type { PlayState } from '../shared/engine';
import type { VaultLayout } from '../shared/layout';
import type {
  AttemptMode,
  AttemptStatus,
  BuilderDraft,
  ProfileView,
  PublicUser,
  RaidTopRow,
} from '../shared/raceApi';
import type { Difficulty } from '../shared/race';
import type { Point } from '../shared/types';

export type StoredAttempt = {
  id: string;
  mode: AttemptMode;
  vaultId: string;
  dayKey: string;
  userId: string;
  username: string;
  startedAt: number;
  expiresAt?: number;
  status: AttemptStatus;
  state: PlayState;
  actions: Point[];
  vaultLayout: VaultLayout;
  layoutTitle: string;
  difficulty: Difficulty;
  trainingFirstStep: Point | null;
  settled: boolean;
  finishedAt: number | null;
};

export type StoredRaceEntry = {
  dayKey: string;
  userId: string;
  username: string;
  totalMs: number;
  penaltyMs: number;
  attempts: number;
  caught: number;
  hints: number;
  clearedAt: number | null;
  clearMoves: number | null;
  openAttemptId: string | null;
};

export type StoredRaidVault = {
  id: string;
  title: string;
  layout: VaultLayout;
  author: PublicUser;
  publishedAt: number;
  dayKey: string;
  difficulty: Difficulty;
  par: number;
  metrics: {
    optimalSolutions: number;
    nearOptimalSolutions: number;
    decoyBranches: number;
  };
  solution: Point[];
  solutionRoute: Point[];
  isCrew: boolean;
  hidden: boolean;
};

export type StoredRaidResult = {
  userId: string;
  username: string;
  timeMs: number;
  clearedAt: number;
};

export type StoredProfile = ProfileView & {
  lastClearDay: string | null;
};

export type StoredModLog = {
  at: number;
  action: 'report' | 'hide' | 'publish';
  vaultId: string;
  userId: string;
  reason: string;
};

export type StoredCrewStats = {
  plays: number;
  clears: number;
};

type IndexMember = { member: string; score: number };
export type StoreTransaction = {
  multi(): Promise<void>;
  set(key: string, value: string): Promise<unknown>;
  hIncrBy(key: string, field: string, amount: number): Promise<unknown>;
  zAdd(key: string, ...members: IndexMember[]): Promise<unknown>;
  zIncrBy(key: string, member: string, amount: number): Promise<unknown>;
  zRem(key: string, members: string[]): Promise<unknown>;
  exec(): Promise<unknown>;
  discard(): Promise<unknown>;
  unwatch(): Promise<unknown>;
};
export type CommunityRedis = {
  get(key: string): Promise<string | null | undefined>;
  mGet(keys: string[]): Promise<(string | null)[]>;
  set(key: string, value: string): Promise<unknown>;
  incrBy(key: string, amount: number): Promise<number>;
  expire(key: string, seconds: number): Promise<void>;
  del(...keys: string[]): Promise<unknown>;
  hGetAll(key: string): Promise<Record<string, string>>;
  zRange(
    key: string,
    start: number | string,
    stop: number | string,
    options?: {
      by: 'rank' | 'score';
      reverse?: boolean;
      limit?: { offset: number; count: number };
    }
  ): Promise<IndexMember[]>;
  zRank(key: string, member: string): Promise<number | null | undefined>;
  zScore(key: string, member: string): Promise<number | null | undefined>;
  zCard(key: string): Promise<number>;
  watch(...keys: string[]): Promise<StoreTransaction>;
};
export const storeKeys = {
  user: (user: string) => `vl3:user:${user}`,
  profile: (user: string) => `vl3:profile:${user}`,
  dayVault: (day: string) => `vl3:day:${day}:vault`,
  dayHash: (day: string, hash: string) => `vl3:day:${day}:hash:${hash}`,
  dayHashes: (day: string) => `vl3:day:${day}:hashes`,
  dayEntry: (day: string, user: string) => `vl3:day:${day}:entry:${user}`,
  dayOpen: (day: string, user: string) => `vl3:day:${day}:open:${user}`,
  dayScores: (day: string) => `vl3:day:${day}:scores`,
  dayStats: (day: string) => `vl3:day:${day}:stats`,
  dayBuilt: (day: string, user: string) => `vl3:day:${day}:built:${user}`,
  attempt: (id: string) => `vl3:attempt:${id}`,
  resultComment: (id: string) => `vl3:result-comment:${id}`,
  attemptExpiry: 'vl3:attempt:expiry',
  trainingOpen: (user: string) => `vl3:training:open:${user}`,
  rate: (user: string, action: string, minute: number) =>
    `vl3:rate:${user}:${action}:${minute}`,
  draft: (day: string, user: string) => `vl3:draft:${day}:${user}`,
  raidIndex: 'vl3:raid:index',
  ownerVaults: (user: string) => `vl3:raid:owner:${user}`,
  crownScores: (day: string) => `vl3:raid:crown:${day}`,
  raidVault: (id: string) => `vl3:raid:vault:${id}`,
  raidOpen: (vault: string, user: string) => `vl3:raid:open:${vault}:${user}`,
  raidScores: (vault: string) => `vl3:raid:scores:${vault}`,
  raidStats: (vault: string) => `vl3:raid:stats:${vault}`,
  raidPlayed: (user: string) => `vl3:raid:played:${user}`,
  raidReports: (vault: string) => `vl3:raid:reports:${vault}`,
  raidHidden: (vault: string) => `vl3:raid:hidden:${vault}`,
  raidCrewStats: (vault: string) => `vl3:raid:crew-stats:${vault}`,
  modlog: 'vl3:modlog',
};
export class CommunityError extends Error {
  public status: 400 | 401 | 403 | 404 | 409 | 410 | 429 | 503;
  constructor(
    message: string,
    status: 400 | 401 | 403 | 404 | 409 | 410 | 429 | 503 = 400
  ) {
    super(message);
    this.status = status;
  }
}
export async function readStored<T>(
  redis: CommunityRedis,
  key: string
): Promise<T | null> {
  const raw = await redis.get(key);
  return raw ? JSON.parse(raw) : null;
}
type Changes<T> = {
  result: T;
  writes?: Array<[string, unknown]>;
  increments?: Array<[string, string, number]>;
  indexes?: Array<[string, string, number]>;
  scores?: Array<[string, string, number]>;
  removals?: Array<[string, string]>;
};

export async function atomic<T>(
  redis: CommunityRedis,
  keys: string[],
  prepare: () => Promise<Changes<T>>
): Promise<T> {
  for (let retry = 0; retry < 5; retry++) {
    const tx = await redis.watch(...keys);
    let begun = false;
    let closed = false;
    try {
      const change = await prepare();
      const count =
        (change.writes?.length ?? 0) +
        (change.increments?.length ?? 0) +
        (change.indexes?.length ?? 0) +
        (change.scores?.length ?? 0) +
        (change.removals?.length ?? 0);
      if (!count) {
        await tx.unwatch();
        closed = true;
        return change.result;
      }
      await tx.multi();
      begun = true;
      for (const [key, value] of change.writes ?? [])
        await tx.set(key, JSON.stringify(value));
      for (const [key, field, amount] of change.increments ?? [])
        await tx.hIncrBy(key, field, amount);
      for (const [key, member, score] of change.indexes ?? [])
        await tx.zAdd(key, { member, score });
      for (const [key, member, amount] of change.scores ?? [])
        await tx.zIncrBy(key, member, amount);
      for (const [key, member] of change.removals ?? [])
        await tx.zRem(key, [member]);
      const result = await tx.exec();
      closed = true;
      if (Array.isArray(result) && result.length === count)
        return change.result;
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !/watch.*(changed|fail)|transaction.*(abort|conflict)|transaction.*discarded/i.test(
          error.message
        )
      )
        throw error;
    } finally {
      if (!closed) await (begun ? tx.discard() : tx.unwatch()).catch(() => {});
    }
  }
  throw new CommunityError('Another action is saving. Please try again.', 409);
}

export function emptyProfile(): StoredProfile {
  return {
    xp: 0,
    streak: 0,
    bestMs: null,
    clearedDays: 0,
    rankTitle: 'Rookie',
    trainingDone: false,
    published: 0,
    raidsCleared: 0,
    lastClearDay: null,
  };
}

export function parseProfile(values: Record<string, string>): StoredProfile {
  const profile = emptyProfile();
  const number = (key: string) => Math.max(0, Number(values[key]) || 0);
  profile.xp = number('xp');
  profile.streak = number('streak');
  profile.clearedDays = number('clearedDays');
  profile.published = number('published');
  profile.raidsCleared = number('raidsCleared');
  profile.trainingDone = values.trainingDone === '1';
  profile.lastClearDay = values.lastClearDay ?? null;
  profile.bestMs = values.bestMs ? number('bestMs') : null;
  const rank =
    profile.xp >= 2500
      ? 'Phantom'
      : profile.xp >= 1000
        ? 'Cat Burglar'
        : profile.xp >= 300
          ? 'Lockpick'
          : 'Rookie';
  return { ...profile, rankTitle: rank };
}

export function profileToHash(profile: StoredProfile): Record<string, string> {
  return {
    xp: String(profile.xp),
    streak: String(profile.streak),
    clearedDays: String(profile.clearedDays),
    published: String(profile.published),
    raidsCleared: String(profile.raidsCleared),
    trainingDone: profile.trainingDone ? '1' : '0',
    ...(profile.lastClearDay ? { lastClearDay: profile.lastClearDay } : {}),
    ...(profile.bestMs !== null ? { bestMs: String(profile.bestMs) } : {}),
  };
}

export function rankTitleForXp(xp: number): ProfileView['rankTitle'] {
  if (xp >= 2500) return 'Phantom';
  if (xp >= 1000) return 'Cat Burglar';
  if (xp >= 300) return 'Lockpick';
  return 'Rookie';
}

export type { BuilderDraft, RaidTopRow };
