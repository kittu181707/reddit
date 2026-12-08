import type {
  ChallengeAttempt,
  CommunityUser,
  VaultLayout,
} from '../shared/community';
import type { Point } from '../shared/types';

export type StoredVault = {
  id: string;
  title: string;
  creator: CommunityUser;
  competitionId: string;
  publishedAt: number;
  layout: VaultLayout;
  solution: Point[];
  solutionRoute: Point[];
  validation: 'verified';
  postId: string | null;
};
export type StoredAttempt = ChallengeAttempt & {
  userId: string;
  lastCommand: {
    id: string;
    revision: number;
    target: Point | 'abandon';
  } | null;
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
  watch(...keys: string[]): Promise<StoreTransaction>;
};
export const storeKeys = {
  vault: (id: string) => `vl2:vault:${id}`,
  draft: (day: string, user: string) => `vl2:draft:${day}:${user}`,
  published: (day: string, user: string) => `vl2:published:${day}:${user}`,
  attempt: (id: string, user: string) => `vl2:attempt:${id}:${user}`,
  stats: (id: string) => `vl2:stats:${id}`,
  profile: (user: string) => `vl2:profile:${user}`,
  user: (user: string) => `vl2:user:${user}`,
  feed: (day: string, sort = 'newest') => `vl2:feed:${day}:${sort}`,
  viewerFeed: (day: string, user: string, sort: 'attempted' | 'escaped') =>
    `vl2:viewer-feed:${day}:${user}:${sort}`,
  mine: (user: string) => `vl2:mine:${user}`,
  deadlines: 'vl2:deadlines',
  cycles: 'vl2:cycles',
  leaders: (category: string) => `vl2:leaders:${category}`,
};
export class CommunityError extends Error {
  public status: 400 | 401 | 403 | 404 | 409 | 410 | 503;
  constructor(
    message: string,
    status: 400 | 401 | 403 | 404 | 409 | 410 | 503 = 400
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
