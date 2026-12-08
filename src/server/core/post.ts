import { context, reddit, redis } from '@devvit/web/server';
import { caseNumberFor, formatShareLine } from '../../shared/race';
import { CommunityError, type CommunityRedis } from '../communityStore';

export const postKeys = {
  dayOf: (id: string) => `vaultline:post:${id}:dayKey`,
  daily: (day: string) => `vaultline:posted:${day}`,
  pinned: (id: string) => `vaultline:pinned:${id}`,
};

export type PostDeps = {
  subredditName?: string;
  submitCustomPost: (opts: {
    title: string;
    subredditName?: string;
    entry?: string;
  }) => Promise<{ id: `t3_${string}` | string }>;
  submitComment: (opts: { id: `t3_${string}`; text: string }) => Promise<{
    id: string;
    distinguish: (sticky?: boolean) => Promise<void>;
  }>;
  redis: CommunityRedis;
};

const defaultPostDeps: PostDeps = {
  get subredditName() {
    return context.subredditName;
  },
  submitCustomPost: (opts) => reddit.submitCustomPost(opts),
  submitComment: (opts) => reddit.submitComment(opts),
  redis,
};

export function isT3(
  value: string | null | undefined
): value is `t3_${string}` {
  return typeof value === 'string' && /^t3_[a-z0-9]+$/i.test(value);
}

function utcDayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

async function claim(store: CommunityRedis, key: string) {
  const saved = await store.set(key, 'pending', {
    nx: true,
    expiration: new Date(Date.now() + 120_000),
  });
  if (saved !== 'OK')
    throw new CommunityError(
      'This action is already being saved. Try again shortly.',
      409
    );
}

export async function createPost(
  targetDayKey?: string,
  deps: PostDeps = defaultPostDeps
) {
  const dayKey = targetDayKey ?? utcDayKey();
  const key = postKeys.daily(dayKey);
  const existing = await deps.redis.get(key);
  if (isT3(existing)) return { id: existing };
  await claim(deps.redis, key);
  const title = `Vaultline — Case #${String(caseNumberFor(dayKey)).padStart(
    3,
    '0'
  )}: crack today's vault`;

  let post;
  try {
    post = await deps.submitCustomPost({
      title,
      ...(deps.subredditName ? { subredditName: deps.subredditName } : {}),
      entry: 'default',
    });
  } catch (error) {
    await deps.redis.del(key);
    throw error;
  }

  await Promise.all([
    deps.redis.set(postKeys.dayOf(post.id), dayKey),
    deps.redis.set(key, post.id),
  ]);
  return post;
}

export async function pinRaceRules(
  postId: string | undefined,
  deps: PostDeps = defaultPostDeps
) {
  const day = isT3(postId)
    ? await deps.redis.get(postKeys.dayOf(postId))
    : null;
  if (!day || !isT3(postId))
    throw new CommunityError('Open a Vaultline race post first.');
  const key = postKeys.pinned(postId);
  const existing = await deps.redis.get(key);
  if (existing?.startsWith('t1_')) return;
  await claim(deps.redis, key);
  let comment;
  try {
    comment = await deps.submitComment({
      id: postId,
      text: [
        `**Daily Vault Race — ${day} UTC**`,
        '',
        'Collect the diamond and reach the exit. Your time includes every attempt. Getting caught adds 10 seconds; a hint adds 20 seconds.',
        '',
        `Result format: \`${formatShareLine(41_000, 2)}\``,
      ].join('\n'),
    });
  } catch (error) {
    await deps.redis.del(key);
    throw error;
  }
  await deps.redis.set(key, comment.id);
  await comment.distinguish(true);
}
