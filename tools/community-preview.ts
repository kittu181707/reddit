// Loopback-only development harness. Uses the real community router with an
// in-memory Redis adapter and explicit test identities; never shipped to Reddit.
import { readFile } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { createCommunityRouter } from '../src/server/routes/api.ts';
import { createMemoryRedis } from '../src/server/testing/memoryRedis.ts';

const { redis } = createMemoryRedis();
let identity: string | null = 'test_creator';
let clockOffset = 0;
const app = new Hono();
app.post('/__preview/identity', async (c) => {
  const body = await c.req.json();
  identity =
    typeof body.username === 'string' && /^[a-z_]{1,30}$/.test(body.username)
      ? body.username
      : null;
  return c.json({ identity });
});
app.post('/__preview/clock', async (c) => {
  const body = await c.req.json();
  clockOffset = typeof body.time === 'number' ? body.time - Date.now() : 0;
  return c.json({ now: Date.now() + clockOffset });
});
app.all('/api/*', (c) => {
  const id = identity;
  const community = createCommunityRouter({
    redis,
    now: () => Date.now() + clockOffset,
    context: {
      ...(id ? { userId: id } : {}),
      postId: 't3_local',
      subredditName: 'local_test_only',
    },
    getUser: async () => (id ? { id, username: id, avatarUrl: null } : null),
  });
  const url = new URL(c.req.url);
  url.pathname = url.pathname.slice(4);
  return community.router.fetch(new Request(url, c.req.raw));
});
const root = resolve('dist/client');
const mime: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
};
app.get('*', async (c) => {
  const path = resolve(
    root,
    `.${decodeURIComponent(c.req.path === '/' ? '/game.html' : c.req.path)}`
  );
  if (!path.startsWith(root + sep)) return c.text('Not found', 404);
  try {
    const bytes = await readFile(path);
    return new Response(bytes, {
      headers: {
        'Content-Type': mime[extname(path)] ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return c.text('Not found', 404);
  }
});
serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 4173 });
console.log(
  'Local community preview: http://127.0.0.1:4173/game.html (test identities only)'
);
