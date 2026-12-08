import assert from 'node:assert/strict';
import test from 'node:test';
import {
  competitionAt,
  emptyLayout,
  parseLayout,
  validateSolution,
  type ChallengeAttempt,
  type CommunityInit,
  type PublicVault,
  type VaultLayout,
} from '../shared/community';
import { createCommunityRouter } from './routes/api';
import { createMemoryRedis } from './testing/memoryRedis';
import type { Point } from '../shared/types';

const DAY = '2026-12-07';
function proof(): Point[] {
  return [
    { x: 0, y: 6 },
    { x: 0, y: 5 },
    { x: 0, y: 4 },
    { x: 0, y: 3 },
    { x: 1, y: 3 },
    { x: 2, y: 3 },
    { x: 3, y: 3 },
    { x: 4, y: 3 },
    { x: 4, y: 2 },
    { x: 4, y: 1 },
    { x: 4, y: 0 },
    { x: 5, y: 0 },
    { x: 6, y: 0 },
    { x: 7, y: 0 },
  ];
}
function harness() {
  const memory = createMemoryRedis();
  let now = Date.parse(`${DAY}T12:00:00Z`);
  const app = (id: string | null) =>
    createCommunityRouter({
      redis: memory.redis,
      now: () => now,
      context: {
        ...(id ? { userId: id } : {}),
        postId: 't3_test',
        subredditName: 'vaultline_test',
      },
      getUser: async () => (id ? { id, username: id, avatarUrl: null } : null),
    }).router;
  const creator = app('alice'),
    challenger = app('bob');
  const publish = (
    layout = emptyLayout(),
    solution = proof(),
    creatorApp = creator
  ) =>
    request<{ vault: PublicVault }>(creatorApp, '/vaults', {
      competitionId: competitionAt(now).id,
      title: 'Velvet Vault',
      layout,
      solution,
    });
  return {
    ...memory,
    app,
    creator,
    challenger,
    publish,
    now: () => now,
    time: (value: number) => {
      now = value;
    },
  };
}
async function request<T>(
  app: ReturnType<typeof createCommunityRouter>['router'],
  path: string,
  body?: unknown
) {
  const response = await app.request(
    path,
    body === undefined
      ? undefined
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
  );
  const data: T = await response.json();
  return { status: response.status, data };
}
async function start(
  h: ReturnType<typeof harness>,
  id: string,
  app = h.challenger
) {
  return request<{ attempt: ChallengeAttempt }>(app, `/vaults/${id}/start`, {});
}
async function move(
  h: ReturnType<typeof harness>,
  id: string,
  revision: number,
  target: Point | 'abandon',
  app = h.challenger,
  commandId = `command_${revision}`
) {
  return request<{ attempt: ChallengeAttempt }>(app, `/vaults/${id}/action`, {
    revision,
    commandId,
    target,
    cleared: true,
    success: true,
  });
}
void test('8×8 validation sanitizes unknown fields and rejects malformed boards, collisions, disconnected patrols and impossible proofs', () => {
  const layout = emptyLayout();
  assert.equal(parseLayout(layout).ok, true);
  const cases: unknown[] = [
    null,
    [],
    { ...layout, size: 6 },
    { ...layout, loot: { x: 8, y: 0 } },
    { ...layout, exit: layout.start },
    { ...layout, walls: [layout.start] },
    { ...layout, walls: Array(21).fill({ x: 1, y: 1 }) },
    { ...layout, vents: [{ a: { x: 2, y: 2 }, b: { x: 2, y: 2 } }] },
    { ...layout, lasers: [{ x: 2, y: 2, period: 0, onSteps: [0] }] },
    {
      ...layout,
      guards: [
        {
          range: 2,
          frames: [
            { x: 2, y: 2, dir: 'N' },
            { x: 7, y: 7, dir: 'E' },
          ],
        },
      ],
    },
  ];
  for (const raw of cases) assert.equal(parseLayout(raw).ok, false);
  const injected = parseLayout({
    ...layout,
    solution: proof(),
    houseGhost: proof(),
    title: '<script>',
  });
  assert.ok(injected.ok);
  assert.equal('solution' in injected.layout, false);
  assert.equal('houseGhost' in injected.layout, false);
  assert.equal(validateSolution(layout, proof()).ok, true);
  for (const actions of [
    [],
    [{ x: 7, y: 0 }],
    proof().slice(0, 4),
    [...proof(), { x: 7, y: 0 }],
    [{ x: -1, y: 0 }],
  ])
    assert.equal(validateSolution(layout, actions).ok, false);
  const blocked = {
    ...layout,
    walls: [
      { x: 0, y: 6 },
      { x: 1, y: 7 },
    ],
  };
  assert.equal(validateSolution(blocked, proof()).ok, false);
});
void test('server validates the creator proof, freezes publication and never exposes active solutions (including owner/profile/feed)', async () => {
  const h = harness();
  const invalid = await h.publish(emptyLayout(), proof().slice(0, 4));
  assert.equal(invalid.status, 400);
  assert.equal(
    (await request<{ vaults: PublicVault[] }>(h.challenger, '/vaults')).data
      .vaults.length,
    0
  );
  const published = await h.publish();
  assert.equal(published.status, 201);
  const id = published.data.vault.id;
  assert.equal(published.data.vault.reveal, null);
  for (const [app, path] of [
    [h.creator, `/vaults/${id}`],
    [h.challenger, '/vaults'],
    [h.creator, '/profile'],
  ] satisfies Array<[typeof h.creator, string]>) {
    const response = await app.request(path);
    const raw = await response.text();
    assert.equal(response.status, 200);
    assert.equal(
      /"solution"|"solutionRoute"|"houseGhost"|"bestInputs"/.test(raw),
      false
    );
    assert.equal(raw.includes('"reveal":{'), false);
  }
  assert.equal((await h.publish()).status, 409);
  assert.equal(
    (
      await request(h.creator, '/draft', {
        title: 'Velvet Vault',
        layout: emptyLayout(),
        competitionId: DAY,
      })
    ).status,
    409
  );
  assert.equal(
    (
      await request(h.challenger, '/raid-result', {
        vaultId: id,
        cleared: true,
      })
    ).status,
    404
  );
});
void test('concurrent publication and duplicate official starts create exactly one immutable vault/attempt with real zero-based stats', async () => {
  const h = harness();
  const published = await Promise.all([h.publish(), h.publish()]);
  assert.deepEqual(published.map((x) => x.status).sort(), [201, 409]);
  const id = published.find((x) => x.status === 201)!.data.vault.id;
  assert.equal((await start(h, id, h.creator)).status, 403);
  assert.equal((await start(h, id, h.app(null))).status, 401);
  const starts = await Promise.all([start(h, id), start(h, id), start(h, id)]);
  assert.ok(starts.every((x) => x.status === 200));
  assert.ok(
    starts.every((x) => x.data.attempt.id === starts[0]!.data.attempt.id)
  );
  const detail = await request<{ vault: PublicVault }>(
    h.challenger,
    `/vaults/${id}`
  );
  assert.equal(detail.data.vault.stats.challengers, 1);
  assert.equal(detail.data.vault.stats.escaped, 0);
  assert.equal(h.activeTransactions(), 0);
});
void test('feed filters use maintained indexes instead of filtering a single page', async () => {
  const h = harness();
  const id = (await h.publish()).data.vault.id;
  const feed = async (app: typeof h.creator, sort: string) =>
    (
      await request<{ vaults: PublicVault[]; nextOffset: number | null }>(
        app,
        `/vaults?sort=${sort}`
      )
    ).data;
  assert.equal((await feed(h.challenger, 'newest')).vaults.length, 1);
  assert.equal((await feed(h.challenger, 'unbeaten')).vaults.length, 1);
  assert.equal((await feed(h.challenger, 'attempted')).vaults.length, 0);
  assert.equal((await feed(h.challenger, 'escaped')).vaults.length, 0);

  await start(h, id);
  assert.equal((await feed(h.challenger, 'attempted')).vaults[0]?.id, id);
  assert.equal((await feed(h.creator, 'attempted')).vaults.length, 0);
  assert.equal((await feed(h.challenger, 'escaped')).vaults.length, 0);

  const actions = proof();
  for (let i = 0; i < actions.length; i++)
    assert.equal((await move(h, id, i, actions[i]!)).status, 200);
  assert.equal((await feed(h.challenger, 'escaped')).vaults[0]?.id, id);
  assert.equal((await feed(h.creator, 'escaped')).vaults.length, 0);
  assert.equal((await feed(h.challenger, 'unbeaten')).vaults.length, 0);
  assert.equal((await feed(h.challenger, 'challenged')).vaults.length, 1);
});
void test('server-authoritative moves enforce revisions and idempotency, resume after refresh, and consume a successful run once', async () => {
  const h = harness();
  const id = (await h.publish()).data.vault.id;
  await start(h, id);
  assert.equal((await move(h, id, 0, { x: 7, y: 0 })).status, 400);
  const actions = proof();
  const duplicate = await Promise.all([
    move(h, id, 0, actions[0]!),
    move(h, id, 0, actions[0]!),
  ]);
  assert.ok(duplicate.every((x) => x.data.attempt.revision === 1));
  assert.equal(
    (await move(h, id, 0, { x: 1, y: 7 }, h.challenger, 'different_command'))
      .status,
    409
  );
  const resumed = await start(h, id);
  assert.equal(resumed.data.attempt.state.turn, 1);
  for (let i = 1; i < actions.length; i++)
    assert.equal((await move(h, id, i, actions[i]!)).status, 200);
  const finished = await start(h, id);
  assert.equal(finished.data.attempt.status, 'escaped');
  assert.equal(finished.data.attempt.state.hasLoot, true);
  assert.equal((await move(h, id, 14, { x: 6, y: 0 })).status, 409);
  const profile = await request<{
    stats: { successfulHeists: number; uniqueVaultsChallenged: number };
  }>(h.challenger, '/profile');
  assert.equal(profile.data.stats.successfulHeists, 1);
  assert.equal(profile.data.stats.uniqueVaultsChallenged, 1);
  assert.equal(h.activeTransactions(), 0);
});
void test('caught runs cannot restart and do not prevent challenging a different creator', async () => {
  const h = harness();
  const layout = emptyLayout();
  layout.lasers = [{ x: 1, y: 7, period: 2, onSteps: [1] }];
  const id = (await h.publish(layout)).data.vault.id;
  await start(h, id);
  const caught = await move(h, id, 0, { x: 1, y: 7 });
  assert.equal(caught.data.attempt.status, 'caught');
  assert.equal((await start(h, id)).data.attempt.status, 'caught');
  assert.equal((await move(h, id, 1, { x: 0, y: 6 })).status, 409);
  const otherId = (await h.publish(emptyLayout(), proof(), h.app('charlie')))
    .data.vault.id;
  assert.equal((await start(h, otherId)).data.attempt.status, 'in_progress');
  const profile = await request<{ stats: { failedChallenges: number } }>(
    h.challenger,
    '/profile'
  );
  assert.equal(profile.data.stats.failedChallenges, 1);
});
void test('UTC reveal, deadline abandonment and next-day eligibility use server time and do not grant refresh retries', async () => {
  const h = harness();
  const id = (await h.publish()).data.vault.id;
  const attempt = (await start(h, id)).data.attempt;
  h.time(attempt.deadline + 1);
  const expired = await start(h, id);
  assert.equal(expired.data.attempt.status, 'abandoned');
  assert.equal((await move(h, id, 0, proof()[0]!)).status, 409);
  h.time(Date.parse('2026-12-08T00:00:00Z'));
  const revealed = await request<{ vault: PublicVault }>(
    h.challenger,
    `/vaults/${id}`
  );
  assert.deepEqual(revealed.data.vault.reveal?.actions, proof());
  assert.equal(revealed.data.vault.stats.abandoned, 1);
  assert.equal((await start(h, id)).status, 410);
  const nextId = (await h.publish()).data.vault.id;
  assert.notEqual(nextId, id);
  assert.equal((await start(h, nextId)).status, 200);
  const init = await request<CommunityInit>(h.creator, '/init');
  assert.equal(init.data.competition.id, '2026-12-08');
  assert.equal(
    init.data.competition.endsAt,
    Date.parse('2026-12-09T00:00:00Z')
  );
});
void test('exit without diamond never escapes; waits and vent inputs are validated with actual security timing', () => {
  const layout: VaultLayout = {
    ...emptyLayout(),
    start: { x: 0, y: 0 },
    exit: { x: 1, y: 0 },
    loot: { x: 3, y: 0 },
  };
  assert.equal(validateSolution(layout, [{ x: 1, y: 0 }]).ok, false);
  const vented: VaultLayout = {
    ...layout,
    vents: [{ a: { x: 0, y: 1 }, b: { x: 2, y: 0 } }],
    lasers: [{ x: 3, y: 0, period: 2, onSteps: [0] }],
  };
  const route = [
    { x: 0, y: 1 },
    { x: 2, y: 0 },
    { x: 3, y: 0 },
    { x: 2, y: 0 },
    { x: 0, y: 0 },
    { x: 1, y: 0 },
  ];
  assert.equal(validateSolution(vented, route).ok, true);
  assert.equal(
    validateSolution(vented, [route[0], ...route.slice(2)]).ok,
    false
  );
});
