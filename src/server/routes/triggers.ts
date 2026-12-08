import { Hono } from 'hono';
import type {
  OnCommentDeleteRequest,
  OnPostDeleteRequest,
  TriggerResponse,
} from '@devvit/web/shared';
import { redis } from '@devvit/web/server';
import { isT3, postKeys } from '../core/post';

export type TriggerRedis = {
  get: (key: string) => Promise<string | undefined | null>;
  del: (...keys: string[]) => Promise<unknown>;
};

export type TriggerDeps = {
  redis: TriggerRedis;
};

const defaultTriggerDeps: TriggerDeps = {
  redis,
};

export function createTriggersRouter(
  deps: TriggerDeps = defaultTriggerDeps
): Hono {
  const router = new Hono();

  router.post('/on-post-delete', async (c) => {
    try {
      const input = await c.req.json<Partial<OnPostDeleteRequest>>();
      const postId = typeof input.postId === 'string' ? input.postId : '';
      if (isT3(postId)) {
        const dayKeyKey = postKeys.dayOf(postId);
        const pinnedKey = postKeys.pinned(postId);
        const dayKey = await deps.redis.get(dayKeyKey);

        await deps.redis.del(dayKeyKey, pinnedKey);

        if (dayKey) {
          const postedKey = postKeys.daily(dayKey);
          const postedId = await deps.redis.get(postedKey);
          if (postedId === postId) {
            await deps.redis.del(postedKey);
          }
        }
      }
      return c.json<TriggerResponse>({ status: 'ok' }, 200);
    } catch (error) {
      console.error('Error handling onPostDelete:', error);
      return c.json<TriggerResponse>({ status: 'error' }, 500);
    }
  });

  router.post('/on-comment-delete', async (c) => {
    try {
      const input = await c.req.json<Partial<OnCommentDeleteRequest>>();
      const postId = typeof input.postId === 'string' ? input.postId : '';
      const commentId =
        typeof input.commentId === 'string' ? input.commentId : '';
      if (isT3(postId) && /^t1_[a-z0-9]+$/i.test(commentId)) {
        const pinnedKey = postKeys.pinned(postId);
        const pinnedId = await deps.redis.get(pinnedKey);
        if (pinnedId === commentId) {
          await deps.redis.del(pinnedKey);
        }
      }
      return c.json<TriggerResponse>({ status: 'ok' }, 200);
    } catch (error) {
      console.error('Error handling onCommentDelete:', error);
      return c.json<TriggerResponse>({ status: 'error' }, 500);
    }
  });

  return router;
}

export const triggers = createTriggersRouter();
