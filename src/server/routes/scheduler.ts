import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { redis } from '@devvit/web/server';
import { getUtcDayKey } from '../../shared/daily';
import { createPost } from '../core/post';
import { settleExpiredAttempts } from './api';

export const schedulerRoutes = new Hono();

schedulerRoutes.post('/settle-attempts', async (c) => {
  await settleExpiredAttempts();
  return c.json<TaskResponse>({ status: 'ok' });
});

schedulerRoutes.post('/daily-vault', async (c) => {
  const dayKey = getUtcDayKey();
  const lockKey = `vaultline:posted:${dayKey}`;
  const already = await redis.get(lockKey);
  if (already) {
    return c.json<TaskResponse>({ status: 'ok' }, 200);
  }
  try {
    const post = await createPost(dayKey);
    await redis.set(lockKey, post.id);
    return c.json<TaskResponse>({ status: 'ok' }, 200);
  } catch (err) {
    console.error('Daily vault scheduler error:', err);
    return c.json({ status: 'error' }, 500);
  }
});
