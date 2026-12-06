import { Hono } from 'hono';
import type {
  OnAppInstallRequest,
  OnCommentDeleteRequest,
  OnPostDeleteRequest,
  TriggerResponse,
} from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { createPost } from '../core/post';

export type TriggerRedis = {
  get: (key: string) => Promise<string | undefined | null>;
  del: (...keys: string[]) => Promise<unknown>;
};

export type TriggerDeps = {
  context: { subredditName?: string };
  redis: TriggerRedis;
  createPost: (targetDayKey?: string) => Promise<{ id: string }>;
};

const defaultTriggerDeps: TriggerDeps = {
  context,
  redis,
  createPost,
};

export function createTriggersRouter(deps: TriggerDeps = defaultTriggerDeps): Hono {
  const router = new Hono();

  router.post('/on-app-install', async (c) => {
    try {
      const post = await deps.createPost();
      const input = await c.req.json<OnAppInstallRequest>();

      return c.json<TriggerResponse>(
        {
          status: 'success',
          message: `Post created in subreddit ${deps.context.subredditName ?? 'unknown'} with id ${post.id} (trigger: ${input.type})`,
        },
        200
      );
    } catch (error) {
      console.error(`Error creating post: ${error}`);
      return c.json<TriggerResponse>(
        {
          status: 'error',
          message: 'Failed to create post',
        },
        400
      );
    }
  });

  router.post('/on-post-delete', async (c) => {
    try {
      const input = await c.req.json<Partial<OnPostDeleteRequest>>();
      const postId = typeof input.postId === 'string' ? input.postId : '';
      if (postId) {
        const dayKeyKey = `vaultline:post:${postId}:dayKey`;
        const pinnedKey = `vaultline:pinned:${postId}`;
        const dayKey = await deps.redis.get(dayKeyKey);

        await deps.redis.del(dayKeyKey, pinnedKey);

        if (dayKey) {
          const postedKey = `vaultline:posted:${dayKey}`;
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
      if (postId && commentId) {
        const pinnedKey = `vaultline:pinned:${postId}`;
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
