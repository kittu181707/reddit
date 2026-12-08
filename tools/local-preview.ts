import { fileURLToPath } from 'node:url';
import { getRequestListener } from '@hono/node-server';
import tailwind from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { Hono } from 'hono';
import { createServer } from 'vite';
import { createRaceRouter } from '../src/server/routes/api';
import { createMemoryRedis } from '../src/server/testing/memoryRedis';

const project = fileURLToPath(new URL('../', import.meta.url));
const player = { id: 'local_player', username: 'Local player' };
const { redis } = createMemoryRedis();
const { router, settleExpiredAttempts } = createRaceRouter({
  redis,
  context: { userId: player.id },
  getUser: async () => player,
  now: Date.now,
  submitResultComment: async () => {
    throw new Error('Reddit comments are unavailable in the local preview.');
  },
});
const handleApi = getRequestListener(new Hono().route('/api', router).fetch);

const server = await createServer({
  configFile: false,
  root: fileURLToPath(new URL('../src/client/', import.meta.url)),
  appType: 'mpa',
  plugins: [
    react(),
    tailwind(),
    {
      name: 'vaultline-local-api',
      configureServer({ middlewares }) {
        middlewares.use((req, res, next) => {
          if (req.url?.startsWith('/api/')) {
            void handleApi(req, res);
            return;
          }
          if (req.url === '/') req.url = '/game.html';
          next();
        });
      },
    },
  ],
  server: {
    host: '127.0.0.1',
    port: 4177,
    strictPort: true,
    fs: { allow: [project] },
  },
});

await server.listen();
server.printUrls();
setInterval(() => {
  void settleExpiredAttempts().catch((error: unknown) => {
    console.error('Could not settle expired local attempts:', error);
  });
}, 60_000).unref();
