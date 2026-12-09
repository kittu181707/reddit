import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { createPost } from '../core/post';
import { settleExpiredAttempts } from './api';

export const schedulerRoutes = new Hono();

schedulerRoutes.post('/settle-attempts', async (c) => {
  await settleExpiredAttempts();
  return c.json<TaskResponse>({ status: 'ok' });
});

schedulerRoutes.post('/daily-post', async (c) => {
  try {
    await createPost();
    return c.json<TaskResponse>({ status: 'ok' });
  } catch (error) {
    console.error(`Daily Vaultline post failed: ${error}`);
    return c.json<TaskResponse>({ status: 'error' }, 500);
  }
});
