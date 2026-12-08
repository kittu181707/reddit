import assert from 'node:assert/strict';
import test from 'node:test';
import { createPost, pinRaceRules, postKeys, type PostDeps } from './core/post';
import { createTriggersRouter } from './routes/triggers';
import { createMemoryRedis } from './testing/memoryRedis';

const DAY = '2026-12-08';

void test('creating a daily thread never comments; pinning rules is a separate explicit action', async () => {
  const { redis } = createMemoryRedis();
  let posts = 0;
  let pinned = false;
  const comments: string[] = [];
  const deps: PostDeps = {
    redis,
    subredditName: 'vaultline_test',
    submitCustomPost: async () => {
      posts++;
      return { id: 't3_race' };
    },
    submitComment: async ({ id, text }) => {
      assert.equal(id, 't3_race');
      comments.push(text);
      return {
        id: 't1_guide',
        distinguish: async (sticky) => {
          pinned = sticky === true;
        },
      };
    },
  };
  await createPost(DAY, deps);
  await createPost(DAY, deps);
  assert.equal(posts, 1);
  assert.deepEqual(comments, []);
  await assert.rejects(pinRaceRules('t3_unrelated', deps));
  await pinRaceRules('t3_race', deps);
  await pinRaceRules('t3_race', deps);
  assert.equal(comments.length, 1);
  assert.match(comments[0]!, /`Cracked in 41s, 2 tries`/);
  assert.equal(pinned, true);
  assert.equal(await redis.get(postKeys.pinned('t3_race')), 't1_guide');
});

void test('deletion hooks clear the matching post or pin without disturbing other threads or results', async () => {
  const { redis } = createMemoryRedis();
  const router = createTriggersRouter({ redis });
  const send = (path: string, data: unknown) =>
    router.request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  await redis.set(postKeys.dayOf('t3_old'), DAY);
  await redis.set(postKeys.dayOf('t3_race'), DAY);
  await redis.set(postKeys.daily(DAY), 't3_race');
  await redis.set(postKeys.pinned('t3_race'), 't1_guide');
  assert.equal((await send('/on-app-install', {})).status, 404);
  assert.equal(
    (
      await send('/on-comment-delete', {
        postId: 't3_race',
        commentId: 't1_unrelated',
      })
    ).status,
    200
  );
  assert.equal(await redis.get(postKeys.pinned('t3_race')), 't1_guide');
  assert.equal(
    (
      await send('/on-comment-delete', {
        postId: 't3_race',
        commentId: 't1_guide',
      })
    ).status,
    200
  );
  assert.equal(await redis.get(postKeys.pinned('t3_race')), undefined);
  assert.equal(
    (await send('/on-post-delete', { postId: 't3_old' })).status,
    200
  );
  assert.equal(await redis.get(postKeys.daily(DAY)), 't3_race');
  assert.equal(await redis.get(postKeys.dayOf('t3_old')), undefined);
  await redis.set(postKeys.pinned('t3_race'), 't1_new');
  assert.equal(
    (await send('/on-post-delete', { postId: 't3_race' })).status,
    200
  );
  assert.equal(await redis.get(postKeys.dayOf('t3_race')), undefined);
  assert.equal(await redis.get(postKeys.daily(DAY)), undefined);
  assert.equal(await redis.get(postKeys.pinned('t3_race')), undefined);
});
