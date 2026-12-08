import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { settleExpiredAttempts } from './api';

export const schedulerRoutes = new Hono();

schedulerRoutes.post('/settle-attempts', async (c) => {
  await settleExpiredAttempts();
  return c.json<TaskResponse>({ status: 'ok' });
});
