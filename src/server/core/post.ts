import { context, reddit, redis } from '@devvit/web/server';
import { getUtcDayKey } from '../../shared/daily';

export type PostDeps = {
  subredditName?: string;
  submitCustomPost: (opts: {
    title: string;
    subredditName?: string;
    entry?: string;
  }) => Promise<{ id: `t3_${string}` | string }>;
  setPostFlair?: (opts: {
    postId: `t3_${string}`;
    subredditName: string;
    text: string;
    textColor?: 'light' | 'dark';
    backgroundColor?: string;
  }) => Promise<void>;
  submitComment: (opts: {
    id: `t3_${string}`;
    text: string;
  }) => Promise<{
    id: string;
    distinguish: (sticky?: boolean) => Promise<void>;
  }>;
  redisSet: (key: string, value: string) => Promise<unknown>;
};

const defaultPostDeps: PostDeps = {
  get subredditName() {
    return context.subredditName;
  },
  submitCustomPost: (opts) => reddit.submitCustomPost(opts),
  setPostFlair: (opts) => reddit.setPostFlair(opts),
  submitComment: (opts) => reddit.submitComment(opts),
  redisSet: (k, v) => redis.set(k, v),
};

function isT3(val: string): val is `t3_${string}` {
  return val.startsWith('t3_');
}

export async function createPost(
  targetDayKey?: string,
  deps: PostDeps = defaultPostDeps
) {
  const dayKey = targetDayKey ?? getUtcDayKey();
  const title = `Vaultline · ${dayKey} · Build your vault. Challenge the community.`;

  const post = await deps.submitCustomPost({
    title,
    ...(deps.subredditName ? { subredditName: deps.subredditName } : {}),
    entry: 'default',
  });

  await Promise.all([
    deps.redisSet(`vaultline:post:${post.id}:dayKey`, dayKey),
    deps.redisSet(`vaultline:posted:${dayKey}`, post.id),
  ]);

  if (deps.setPostFlair && deps.subredditName && isT3(post.id)) {
    try {
      await deps.setPostFlair({
        postId: post.id,
        subredditName: deps.subredditName,
        text: `Community Heists · ${dayKey}`,
        textColor: 'light',
        backgroundColor: '#16324F',
      });
    } catch {
      // Flair templates or permissions vary by subreddit; never fail post creation
    }
  }

  if (isT3(post.id)) {
    try {
      const comment = await deps.submitComment({
        id: post.id,
        text: `**VAULTLINE — ${dayKey} community vaults**\n\nBuild an 8×8 vault, prove your escape, then challenge other creators. One published vault and one official attempt per opponent's vault each day.\n\nSolutions reveal at **00:00 UTC**. Discuss your heists here; keep active-day routes spoiler-free.`,
      });
      await deps.redisSet(`vaultline:pinned:${post.id}`, comment.id);
      try {
        await comment.distinguish(true);
      } catch {
        // Non-mod playtest environments may disallow distinguish; reply threading still works
      }
    } catch (err) {
      console.warn('Could not pre-create pinned thread comment:', err);
    }
  }

  return post;
}
