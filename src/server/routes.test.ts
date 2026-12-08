import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  CompleteRunRequest,
  CompleteRunResponse,
  CreateVaultRequest,
  CreateVaultResponse,
  HintSeenResponse,
  InitResponse,
  PlantTrapRequest,
  PlantTrapResponse,
  ShareRouteResponse,
  SubscribeResponse,
} from '../shared/api';
import {
  generateDailyHeist,
  getUtcDayKey,
  nextUtcDayKey,
  prevUtcDayKey,
  validatePlantedTrapOnFloor,
} from '../shared/daily';
import { evaluateDailyObjectives, getRankForClears } from '../shared/engine';
import { buildFloorFromMotif, MOTIFS, PRESET_VAULT_TITLES } from '../shared/motifs';
import type { FloorConfig, FloorOutcome, PlantedTrap, RaidVault } from '../shared/types';
import { createPost } from './core/post';
import { createApiRouter, type ApiDeps } from './routes/legacyApi';
import { createTriggersRouter } from './routes/triggers';

function createMemoryRedis(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    async get(key: string) {
      return store.get(key);
    },
    async set(key: string, value: string) {
      store.set(key, value);
    },
    async del(...keys: string[]) {
      for (const k of keys) {
        store.delete(k);
      }
    },
  };
}

function createApiMocks(options?: {
  postId?: string;
  userId?: string;
  username?: string;
  initialRedis?: Record<string, string>;
  subscribeShouldThrow?: boolean;
}) {
  const redis = createMemoryRedis(options?.initialRedis);
  const comments: Array<{
    id: string;
    parentId: string;
    text: string;
    runAs?: 'APP' | 'USER';
    distinguished: boolean;
  }> = [];
  let subscribeCalls = 0;

  const deps: ApiDeps = {
    context: {
      ...(options?.postId !== undefined ? { postId: options.postId } : { postId: 't3_post1' }),
      ...(options?.userId !== undefined ? { userId: options.userId } : {}),
      subredditName: 'vaultline_test',
    },
    reddit: {
      async getCurrentUsername() {
        return options?.username;
      },
      async submitComment({ id, text, runAs }) {
        const created = {
          id: `t1_c${comments.length + 1}`,
          parentId: id,
          text,
          ...(runAs ? { runAs } : {}),
          distinguished: false,
        };
        comments.push(created);
        return {
          id: created.id,
          async distinguish() {
            created.distinguished = true;
          },
        };
      },
      async subscribeToCurrentSubreddit() {
        subscribeCalls += 1;
        if (options?.subscribeShouldThrow) {
          throw new Error('subscribe denied');
        }
      },
    },
    redis,
  };

  return {
    app: createApiRouter(deps),
    redis,
    comments,
    getSubscribeCalls: () => subscribeCalls,
  };
}

async function jsonReq<T>(
  app: {
    request: (path: string, init?: RequestInit) => Response | Promise<Response>;
  },
  path: string,
  method: 'GET' | 'POST',
  body?: unknown
): Promise<{ status: number; data: T }> {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  const res = await app.request(path, init);
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

async function rawReq(
  app: {
    request: (path: string, init?: RequestInit) => Response | Promise<Response>;
  },
  path: string,
  rawBody: string
): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await app.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: rawBody,
  });
  const data = (await res.json()) as Record<string, unknown>;
  return { status: res.status, data };
}

void test('triggers: onPostDelete and onCommentDelete clean up matching Redis keys safely', async () => {
  const redis = createMemoryRedis({
    'vaultline:post:t3_del:dayKey': '2026-12-08',
    'vaultline:pinned:t3_del': 't1_pin1',
    'vaultline:posted:2026-12-08': 't3_del',
    'vaultline:post:t3_stale:dayKey': '2026-12-09',
    'vaultline:pinned:t3_stale': 't1_pin2',
    'vaultline:posted:2026-12-09': 't3_newer',
  });

  const router = createTriggersRouter({
    context: { subredditName: 'vaultline_test' },
    redis,
    async createPost() {
      return { id: 't3_created' };
    },
  });

  // onAppInstall
  const installRes = await jsonReq<{ status: string; message?: string }>(
    router,
    '/on-app-install',
    'POST',
    { type: 'AppInstall' }
  );
  assert.equal(installRes.status, 200);
  assert.equal(installRes.data.status, 'success');

  // Deleting matching post removes dayKey, pinned, and posted marker
  const delPostRes = await jsonReq<{ status: string }>(
    router,
    '/on-post-delete',
    'POST',
    { postId: 't3_del' }
  );
  assert.equal(delPostRes.status, 200);
  assert.equal(delPostRes.data.status, 'ok');
  assert.equal(redis.store.has('vaultline:post:t3_del:dayKey'), false);
  assert.equal(redis.store.has('vaultline:pinned:t3_del'), false);
  assert.equal(redis.store.has('vaultline:posted:2026-12-08'), false);

  // Deleting stale post must NOT remove posted marker belonging to t3_newer
  await jsonReq(router, '/on-post-delete', 'POST', { postId: 't3_stale' });
  assert.equal(redis.store.has('vaultline:post:t3_stale:dayKey'), false);
  assert.equal(redis.store.get('vaultline:posted:2026-12-09'), 't3_newer');

  // Comment delete only removes pinned key when commentId matches
  redis.store.set('vaultline:pinned:t3_keep', 't1_real_pin');
  await jsonReq(router, '/on-comment-delete', 'POST', {
    postId: 't3_keep',
    commentId: 't1_reply',
  });
  assert.equal(redis.store.get('vaultline:pinned:t3_keep'), 't1_real_pin');

  await jsonReq(router, '/on-comment-delete', 'POST', {
    postId: 't3_keep',
    commentId: 't1_real_pin',
  });
  assert.equal(redis.store.has('vaultline:pinned:t3_keep'), false);
});

void test('POST /subscribe handles opt-in success and graceful failure', async () => {
  const okMocks = createApiMocks({ userId: 'u1', username: 'alice' });
  const okRes = await jsonReq<SubscribeResponse>(okMocks.app, '/subscribe', 'POST');
  assert.equal(okRes.status, 200);
  assert.equal(okRes.data.ok, true);
  assert.equal(okRes.data.subscribed, true);
  assert.equal(okMocks.getSubscribeCalls(), 1);

  const errMocks = createApiMocks({
    userId: 'u1',
    username: 'alice',
    subscribeShouldThrow: true,
  });
  const errRes = await jsonReq<SubscribeResponse>(errMocks.app, '/subscribe', 'POST');
  assert.equal(errRes.status, 200);
  assert.equal(errRes.data.ok, false);
  assert.equal(errRes.data.subscribed, false);
  assert.equal(errMocks.getSubscribeCalls(), 1);
});

void test('POST /complete-run aggregates hotspots, planted trap telemetry, beatPct=0 on catch, and streak rules', async () => {
  const today = getUtcDayKey();
  const yesterday = prevUtcDayKey(today);
  const earlier = prevUtcDayKey(prevUtcDayKey(yesterday));
  const day0 = prevUtcDayKey(earlier);
  const olderDay = prevUtcDayKey(day0);
  const initialTraps: PlantedTrap[] = [
    {
      id: 'trap_f2',
      dayKey: day0,
      floorIndex: 2,
      slot: { x: 3, y: 4 },
      piece: 'laser_even',
      author: 'builder',
      catches: 0,
      attempts: 0,
    },
    {
      id: 'trap_f3',
      dayKey: day0,
      floorIndex: 3,
      slot: { x: 0, y: 3 },
      piece: 'laser_odd',
      author: 'builder',
      catches: 0,
      attempts: 0,
    },
  ];

  const { app, redis } = createApiMocks({
    userId: 't2_user1',
    username: 'sneaky',
    initialRedis: {
      [`vaultline:traps:${day0}`]: JSON.stringify(initialTraps),
    },
  });

  const makeOutcome = (
    floorIndex: 1 | 2 | 3,
    cleared: boolean,
    moves: number,
    caughtAt: { x: number; y: number } | null = null
  ): FloorOutcome => ({
    floorIndex,
    cleared,
    moves,
    par: moves,
    gotBonus: false,
    heatAdded: 0,
    usedVent: false,
    caughtAt,
    route: [],
  });

  // 1. Run caught on Floor 1 (clearedCount === 0) -> score 0, beatPct 0, escaped false, hotspot recorded, streak untouched
  const caughtF1Res = await jsonReq<CompleteRunResponse>(
    app,
    '/complete-run',
    'POST',
    {
      dayKey: day0,
      outcomes: [makeOutcome(1, false, 3, { x: 2, y: 3 })],
    } satisfies CompleteRunRequest
  );
  assert.equal(caughtF1Res.status, 200);
  assert.equal(caughtF1Res.data.score, 0);
  assert.equal(caughtF1Res.data.grade, 'C');
  assert.equal(caughtF1Res.data.beatPct, null);
  assert.equal(caughtF1Res.data.escaped, false);
  assert.equal(caughtF1Res.data.streak, 0);
  assert.deepEqual(caughtF1Res.data.stats.topHotspot, { x: 2, y: 3 });
  assert.equal(caughtF1Res.data.stats.topHotspotPct, 100);

  // 2. Run clears F1 & F2, caught on F3 at {2,3} -> escaped false, F2/F3 trap attempts=1, F3 catches=1, streak=1
  const caughtF3Res = await jsonReq<CompleteRunResponse>(
    app,
    '/complete-run',
    'POST',
    {
      dayKey: day0,
      outcomes: [
        makeOutcome(1, true, 6),
        makeOutcome(2, true, 8),
        makeOutcome(3, false, 4, { x: 2, y: 3 }),
      ],
    } satisfies CompleteRunRequest
  );
  assert.equal(caughtF3Res.data.escaped, false);
  assert.equal(caughtF3Res.data.streak, 1);
  assert.deepEqual(caughtF3Res.data.stats.topHotspot, { x: 2, y: 3 });
  assert.equal(caughtF3Res.data.stats.topHotspotPct, 100);

  // 3. Another run caught at {1,1} -> hotspots = {2,3: 2, 1,1: 1} => topHotspotPct = 67
  const hotspotRes = await jsonReq<CompleteRunResponse>(
    app,
    '/complete-run',
    'POST',
    {
      dayKey: day0,
      outcomes: [makeOutcome(1, false, 2, { x: 1, y: 1 })],
    } satisfies CompleteRunRequest
  );
  assert.deepEqual(hotspotRes.data.stats.topHotspot, { x: 2, y: 3 });
  assert.equal(hotspotRes.data.stats.topHotspotPct, 67);

  const storedTraps = JSON.parse(
    redis.store.get(`vaultline:traps:${day0}`)!
  ) as PlantedTrap[];
  const f2Trap = storedTraps.find((t) => t.floorIndex === 2)!;
  const f3Trap = storedTraps.find((t) => t.floorIndex === 3)!;
  assert.equal(f2Trap.attempts, 1);
  assert.equal(f2Trap.catches, 0);
  assert.equal(f3Trap.attempts, 1);
  assert.equal(f3Trap.catches, 1);

  // 4. Consecutive day (earlier = next day after day0) increments streak to 2 & escaped true
  const earlierRes = await jsonReq<CompleteRunResponse>(
    app,
    '/complete-run',
    'POST',
    {
      dayKey: earlier,
      outcomes: [makeOutcome(1, true, 6), makeOutcome(2, true, 8)],
    } satisfies CompleteRunRequest
  );
  assert.equal(earlierRes.data.escaped, true);
  assert.equal(earlierRes.data.streak, 2);

  // 5. Same day replay & older day replay do NOT inflate streak
  const sameDayRes = await jsonReq<CompleteRunResponse>(
    app,
    '/complete-run',
    'POST',
    {
      dayKey: earlier,
      outcomes: [makeOutcome(1, true, 6)],
    } satisfies CompleteRunRequest
  );
  assert.equal(sameDayRes.data.streak, 2);

  const olderDayRes = await jsonReq<CompleteRunResponse>(
    app,
    '/complete-run',
    'POST',
    {
      dayKey: olderDay,
      outcomes: [makeOutcome(1, true, 6)],
    } satisfies CompleteRunRequest
  );
  assert.equal(olderDayRes.data.streak, 2);

  // 6. Gap from earlier -> yesterday (skips prevUtcDayKey(yesterday)) resets streak to 1, then today increments to 2
  const gapRes = await jsonReq<CompleteRunResponse>(
    app,
    '/complete-run',
    'POST',
    {
      dayKey: yesterday,
      outcomes: [makeOutcome(1, true, 6)],
    } satisfies CompleteRunRequest
  );
  assert.equal(gapRes.data.streak, 1);

  const todayRes = await jsonReq<CompleteRunResponse>(
    app,
    '/complete-run',
    'POST',
    {
      dayKey: today,
      outcomes: [makeOutcome(1, true, 6)],
    } satisfies CompleteRunRequest
  );
  assert.equal(todayRes.data.streak, 2);

  // 7. Unauthenticated user skips streak persistence
  const anon = createApiMocks({ username: 'Thief' });
  const anonRes = await jsonReq<CompleteRunResponse>(
    anon.app,
    '/complete-run',
    'POST',
    {
      dayKey: today,
      outcomes: [makeOutcome(1, true, 6)],
    } satisfies CompleteRunRequest
  );
  assert.equal(anonRes.data.streak, 0);
  const streakKeys = Array.from(anon.redis.store.keys()).filter(
    (k) => k.startsWith('vaultline:streak:') || k.startsWith('vaultline:lastday:')
  );
  assert.equal(streakKeys.length, 0);
});

void test('POST /share-route validates glyph, length, URLs, and threads reply under single pinned comment', async () => {
  const { app, redis, comments } = createApiMocks({
    postId: 't3_case28',
    userId: 'u_share',
    username: 'cipher',
  });

  const invalidPayloads = [
    { glyph: 'BAD PREFIX [S] | F1:6/6', note: 'clean' },
    { glyph: `VAULTLINE #${'0'.repeat(75)}`, note: 'too long glyph' },
    { glyph: 'VAULTLINE #028 [S] | F1:6/6', note: 'a'.repeat(81) },
    { glyph: 'VAULTLINE #028 [S] | F1:6/6', note: 'visit https://evil.test' },
    { glyph: 'VAULTLINE #028 [S] | F1:6/6', note: 'check www.spam.example' },
  ];

  for (const payload of invalidPayloads) {
    const res = await jsonReq<ShareRouteResponse>(
      app,
      '/share-route',
      'POST',
      payload
    );
    assert.equal(res.status, 400);
    assert.equal(res.data.ok, false);
  }
  assert.equal(comments.length, 0);

  // First valid share creates & distinguishes pinned root, then posts USER reply
  const first = await jsonReq<ShareRouteResponse>(app, '/share-route', 'POST', {
    glyph: 'VAULTLINE #028 [S] | F1:6/6 · F2:8/8',
    note: 'Clean ventless run!',
  });
  assert.equal(first.status, 200);
  assert.equal(first.data.ok, true);
  assert.equal(comments.length, 2);
  assert.equal(comments[0]!.parentId, 't3_case28');
  assert.equal(comments[0]!.distinguished, true);
  assert.equal(comments[1]!.parentId, comments[0]!.id);
  assert.equal(comments[1]!.runAs, 'USER');
  assert.equal(
    redis.store.get('vaultline:pinned:t3_case28'),
    comments[0]!.id
  );

  // Second valid share reuses existing pinned comment without creating a new root
  const second = await jsonReq<ShareRouteResponse>(app, '/share-route', 'POST', {
    glyph: 'VAULTLINE #028 [A] | F1:7/6',
    note: '',
  });
  assert.equal(second.status, 200);
  assert.equal(second.data.ok, true);
  assert.equal(comments.length, 3);
  assert.equal(comments[2]!.parentId, comments[0]!.id);
});

void test('GET /init tomorrowDayKey matches POST /plant-trap plantSlots even when postDayKey differs from UTC today', async () => {
  const stalePostDayKey = '2026-11-15';
  const expectedTomorrow = nextUtcDayKey(getUtcDayKey());
  assert.notEqual(stalePostDayKey, getUtcDayKey());

  const { app } = createApiMocks({
    postId: 't3_oldpost',
    userId: 'u_planter',
    username: 'architect',
    initialRedis: {
      'vaultline:post:t3_oldpost:dayKey': stalePostDayKey,
    },
  });

  const initRes = await jsonReq<InitResponse>(app, '/init', 'GET');
  assert.equal(initRes.status, 200);
  assert.equal(initRes.data.heist.dayKey, stalePostDayKey);
  assert.equal(initRes.data.tomorrowDayKey, expectedTomorrow);
  assert.equal(initRes.data.plantedTomorrow, false);

  // Invalid floorIndex 1 rejected with 400
  const badFloor = await jsonReq<PlantTrapResponse>(app, '/plant-trap', 'POST', {
    floorIndex: 1 as unknown as 2,
    slot: { x: 0, y: 0 },
    piece: 'laser_even',
  });
  assert.equal(badFloor.status, 400);
  assert.equal(badFloor.data.ok, false);

  // Pick a legal slot from generateDailyHeist(init.tomorrowDayKey).floors[1]
  const tomorrowHeist = generateDailyHeist(initRes.data.tomorrowDayKey);
  const f2 = tomorrowHeist.floors[1];
  let chosenSlot: { x: number; y: number } | null = null;
  let chosenPiece: 'laser_even' | 'laser_odd' | 'sentry_spin' = 'laser_even';

  for (const slot of f2.plantSlots) {
    for (const piece of ['laser_even', 'laser_odd', 'sentry_spin'] as const) {
      if (
        validatePlantedTrapOnFloor(f2, slot, piece, tomorrowHeist.modifier.id)
          .valid
      ) {
        chosenSlot = slot;
        chosenPiece = piece;
        break;
      }
    }
    if (chosenSlot) break;
  }
  assert.ok(chosenSlot, 'Expected at least one legal plantSlot on tomorrow Floor 2');

  const plantRes = await jsonReq<PlantTrapResponse>(app, '/plant-trap', 'POST', {
    floorIndex: 2,
    slot: chosenSlot,
    piece: chosenPiece,
  } satisfies PlantTrapRequest);
  assert.equal(plantRes.status, 200);
  assert.equal(plantRes.data.ok, true);
  assert.ok(plantRes.data.par !== undefined);

  const afterInit = await jsonReq<InitResponse>(app, '/init', 'GET');
  assert.equal(afterInit.data.plantedTomorrow, true);
});

void test('POST /create-vault and POST /raid-result persist validated community vaults and attempt/clear counts', async () => {
  const { app, redis } = createApiMocks({
    userId: 'u_maker',
    username: 'builder',
  });

  const motif = MOTIFS.find((m) => m.id === 'f2_vent_bypass')!;
  const raw = buildFloorFromMotif(motif, 2);
  const validFloor: FloorConfig = {
    ...raw,
    par: 10,
    minMovesWithBonus: null,
    distinctRoutes: 2,
    houseGhost: [],
  };

  // Non-preset title rejected
  const badTitle = await jsonReq<CreateVaultResponse>(
    app,
    '/create-vault',
    'POST',
    {
      titlePreset: 'Arbitrary Custom Title',
      floor: validFloor,
    } satisfies CreateVaultRequest
  );
  assert.equal(badTitle.data.ok, false);

  // Valid preset title + floor accepted
  const created = await jsonReq<CreateVaultResponse>(
    app,
    '/create-vault',
    'POST',
    {
      titlePreset: PRESET_VAULT_TITLES[0],
      floor: validFloor,
    } satisfies CreateVaultRequest
  );
  assert.equal(created.data.ok, true);
  assert.ok(created.data.vault);
  const vaultId = created.data.vault.id;

  // Record 1 caught attempt and 1 cleared attempt
  await jsonReq(app, '/raid-result', 'POST', { vaultId, cleared: false });
  await jsonReq(app, '/raid-result', 'POST', { vaultId, cleared: true });

  const stored = JSON.parse(
    redis.store.get('vaultline:raid:custom')!
  ) as RaidVault[];
  const found = stored.find((v) => v.id === vaultId)!;
  assert.equal(found.attempts, 3);
  assert.equal(found.clears, 2);
});

void test('POST /create-vault strips/overwrites injected floor.hint, plantSlots, and extra properties', async () => {
  const { app, redis } = createApiMocks({
    userId: 'u_maker_sec',
    username: 'auditor',
  });

  const motif = MOTIFS.find((m) => m.id === 'f2_vent_bypass')!;
  const raw = buildFloorFromMotif(motif, 2);
  const poisonedFloor = {
    ...raw,
    title: 'Spoofed Title',
    hint: 'Click https://phishing.example/claim-prize',
    plantSlots: [{ x: 1, y: 1 }],
    extraEvilProp: 'injected-payload',
    par: 10,
    minMovesWithBonus: null,
    distinctRoutes: 2,
    houseGhost: [],
  } as unknown as FloorConfig;

  const res = await jsonReq<CreateVaultResponse>(app, '/create-vault', 'POST', {
    titlePreset: PRESET_VAULT_TITLES[1]!,
    floor: poisonedFloor,
  } satisfies CreateVaultRequest);

  assert.equal(res.status, 200);
  assert.equal(res.data.ok, true);
  assert.ok(res.data.vault);
  assert.equal(res.data.vault.floor.hint, 'Community-authored vault.');
  assert.equal(res.data.vault.floor.title, PRESET_VAULT_TITLES[1]);
  assert.deepEqual(res.data.vault.floor.plantSlots, []);
  assert.equal('extraEvilProp' in res.data.vault.floor, false);

  const stored = JSON.parse(
    redis.store.get('vaultline:raid:custom')!
  ) as RaidVault[];
  const persisted = stored.find((v) => v.id === res.data.vault!.id)!;
  assert.equal(persisted.floor.hint, 'Community-authored vault.');
  assert.deepEqual(persisted.floor.plantSlots, []);
  assert.equal('extraEvilProp' in persisted.floor, false);
});

void test('API routes reject malformed JSON, null bodies, and invalid /complete-run payloads with 400', async () => {
  const { app } = createApiMocks({
    userId: 'u_fuzz',
    username: 'fuzzer',
  });

  // Malformed JSON and null bodies never 500 across POST endpoints
  for (const path of [
    '/complete-run',
    '/plant-trap',
    '/raid-result',
    '/create-vault',
    '/share-route',
  ]) {
    const malformed = await rawReq(app, path, '{bad');
    assert.equal(malformed.status, 400, `Expected 400 for malformed JSON on ${path}`);
    assert.equal(malformed.data.ok, false);

    const nullBody = await jsonReq<{ ok: boolean }>(app, path, 'POST', null);
    assert.equal(nullBody.status, 400, `Expected 400 for null body on ${path}`);
    assert.equal(nullBody.data.ok, false);
  }

  const today = getUtcDayKey();
  const futureDay = nextUtcDayKey(today);
  const validOutcome = {
    floorIndex: 1,
    cleared: true,
    moves: 6,
    par: 6,
    gotBonus: false,
    heatAdded: 0,
    usedVent: false,
    caughtAt: null,
  };

  const badCompleteRunPayloads: Array<{ name: string; body: unknown }> = [
    {
      name: 'future dayKey',
      body: { dayKey: futureDay, outcomes: [validOutcome] },
    },
    {
      name: '[null] outcomes',
      body: { dayKey: today, outcomes: [null] },
    },
    {
      name: 'missing caughtAt (undefined)',
      body: {
        dayKey: today,
        outcomes: [
          {
            floorIndex: 1,
            cleared: true,
            moves: 6,
            par: 6,
            gotBonus: false,
            heatAdded: 0,
            usedVent: false,
          },
        ],
      },
    },
    {
      name: 'negative moves',
      body: {
        dayKey: today,
        outcomes: [{ ...validOutcome, moves: -1 }],
      },
    },
    {
      name: 'negative heatAdded',
      body: {
        dayKey: today,
        outcomes: [{ ...validOutcome, heatAdded: -1 }],
      },
    },
    {
      name: 'out-of-bounds caughtAt (x >= 6)',
      body: {
        dayKey: today,
        outcomes: [{ ...validOutcome, cleared: false, caughtAt: { x: 6, y: 0 } }],
      },
    },
    {
      name: 'out-of-bounds caughtAt (y < 0)',
      body: {
        dayKey: today,
        outcomes: [{ ...validOutcome, cleared: false, caughtAt: { x: 0, y: -1 } }],
      },
    },
  ];

  for (const tc of badCompleteRunPayloads) {
    const res = await jsonReq<{ ok: boolean }>(
      app,
      '/complete-run',
      'POST',
      tc.body
    );
    assert.equal(res.status, 400, `Expected 400 for /complete-run case: ${tc.name}`);
    assert.equal(res.data.ok, false);
  }
});

void test('POST /plant-trap rejects null slot, invalid piece, and mismatched UTC rollover targetDayKey with 400', async () => {
  const { app } = createApiMocks({
    userId: 'u_planter_err',
    username: 'planter',
  });

  const staleTargetDayKey = getUtcDayKey(); // today instead of tomorrowDayKey
  const cases: Array<{ name: string; body: unknown }> = [
    {
      name: 'slot: null',
      body: { floorIndex: 2, slot: null, piece: 'laser_even' },
    },
    {
      name: "piece: 'evil_piece'",
      body: { floorIndex: 2, slot: { x: 1, y: 1 }, piece: 'evil_piece' },
    },
    {
      name: 'mismatched UTC rollover targetDayKey',
      body: {
        floorIndex: 2,
        slot: { x: 1, y: 1 },
        piece: 'laser_even',
        targetDayKey: staleTargetDayKey,
      },
    },
  ];

  for (const tc of cases) {
    const res = await jsonReq<PlantTrapResponse>(
      app,
      '/plant-trap',
      'POST',
      tc.body
    );
    assert.equal(res.status, 400, `Expected 400 for /plant-trap case: ${tc.name}`);
    assert.equal(res.data.ok, false);
  }
});

void test('POST /raid-result rejects empty vaultId or non-boolean cleared with 400', async () => {
  const { app } = createApiMocks({
    userId: 'u_raider',
    username: 'raider',
  });

  const cases: Array<{ name: string; body: unknown }> = [
    { name: 'empty vaultId', body: { vaultId: '', cleared: true } },
    { name: 'non-boolean cleared (string)', body: { vaultId: 'vault_1', cleared: 'true' } },
    { name: 'non-boolean cleared (number)', body: { vaultId: 'vault_1', cleared: 1 } },
    { name: 'non-boolean cleared (null)', body: { vaultId: 'vault_1', cleared: null } },
  ];

  for (const tc of cases) {
    const res = await jsonReq<{ ok: boolean }>(
      app,
      '/raid-result',
      'POST',
      tc.body
    );
    assert.equal(res.status, 400, `Expected 400 for /raid-result case: ${tc.name}`);
    assert.equal(res.data.ok, false);
  }
});

void test('GET /init returns zeroed real counts on fresh day with no invented stats', async () => {
  const { app } = createApiMocks({
    postId: 't3_fresh',
    userId: 'u_fresh',
    username: 'newthief',
  });
  const res = await jsonReq<InitResponse>(app, '/init', 'GET');
  assert.equal(res.status, 200);
  assert.equal(res.data.stats.totalRuns, 0);
  assert.equal(res.data.stats.totalClears, 0);
  assert.equal(res.data.stats.floor1Clears, 0);
  assert.equal(res.data.stats.ventUsers, 0);
  assert.equal(res.data.stats.bonusCollectors, 0);
  assert.equal(res.data.stats.avgMoves, 0);
  assert.equal(res.data.stats.topHotspot, null);
  assert.equal(res.data.stats.topHotspotPct, 0);
  assert.equal(res.data.deadliestYesterdayTrap, null);
  assert.equal(res.data.yourTrapReport, null);
  assert.equal(res.data.rank, 'Rookie');
  assert.deepEqual(res.data.hintsSeen, { cone: false, laser: false, vent: false });
});

void test('beatPct stays null below 5 real runs and computes dynamically from real score rankings once >= 5', async () => {
  const today = getUtcDayKey();
  const { app } = createApiMocks({
    postId: 't3_pct',
    userId: 'u_pct',
    username: 'ranker',
  });

  const makeClear = (moves: number, gotBonus: boolean): FloorOutcome[] => [
    {
      floorIndex: 1,
      cleared: true,
      moves,
      par: 6,
      gotBonus,
      heatAdded: 0,
      usedVent: false,
      waitedTurns: 0,
      caughtAt: null,
      route: [],
    },
  ];

  // Runs 1-4: beatPct must remain null
  for (let i = 0; i < 4; i++) {
    const r = await jsonReq<CompleteRunResponse>(app, '/complete-run', 'POST', {
      dayKey: today,
      outcomes: makeClear(10 + i * 2, false),
    } satisfies CompleteRunRequest);
    assert.equal(r.data.beatPct, null);
  }

  // Run 5 with highest score (bonus=true, moves=6): beats 4 of 4 prior runs => 100%
  const fifth = await jsonReq<CompleteRunResponse>(app, '/complete-run', 'POST', {
    dayKey: today,
    outcomes: makeClear(6, true),
  } satisfies CompleteRunRequest);
  assert.equal(fifth.data.stats.totalRuns, 5);
  assert.equal(fifth.data.beatPct, 100);
});

void test('GET /init surfaces real deadliestYesterdayTrap and yourTrapReport payoff', async () => {
  const today = getUtcDayKey();
  const yesterday = prevUtcDayKey(today);
  const prevTraps: PlantedTrap[] = [
    {
      id: 't_prev_1',
      dayKey: yesterday,
      floorIndex: 2,
      slot: { x: 2, y: 2 },
      piece: 'laser_even',
      author: 'archon',
      catches: 4,
      attempts: 7,
    },
    {
      id: 't_prev_2',
      dayKey: yesterday,
      floorIndex: 3,
      slot: { x: 3, y: 3 },
      piece: 'sentry_spin',
      author: 'other_user',
      catches: 1,
      attempts: 5,
    },
  ];

  const { app } = createApiMocks({
    postId: 't3_trap_payoff',
    userId: 'u_archon',
    username: 'archon',
    initialRedis: {
      [`vaultline:traps:${yesterday}`]: JSON.stringify(prevTraps),
    },
  });

  const res = await jsonReq<InitResponse>(app, '/init', 'GET');
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.deadliestYesterdayTrap, {
    floorIndex: 2,
    author: 'archon',
    catches: 4,
    attempts: 7,
  });
  assert.deepEqual(res.data.yourTrapReport, {
    floorIndex: 2,
    author: 'archon',
    catches: 4,
    attempts: 7,
  });
});

void test('POST /hint-seen persists hintsSeen in Redis and daily objectives / rank ladder behave accurately', async () => {
  const { app } = createApiMocks({
    postId: 't3_hints',
    userId: 'u_hints',
    username: 'hintuser',
  });

  const h1 = await jsonReq<HintSeenResponse>(app, '/hint-seen', 'POST', {
    hint: 'cone',
  });
  assert.equal(h1.status, 200);
  assert.deepEqual(h1.data.hintsSeen, { cone: true, laser: false, vent: false });

  const initRes = await jsonReq<InitResponse>(app, '/init', 'GET');
  assert.deepEqual(initRes.data.hintsSeen, { cone: true, laser: false, vent: false });

  assert.equal(getRankForClears(0), 'Rookie');
  assert.equal(getRankForClears(3), 'Lockpick');
  assert.equal(getRankForClears(7), 'Cat Burglar');
  assert.equal(getRankForClears(15), 'Phantom');

  const objs = evaluateDailyObjectives([
    {
      floorIndex: 1,
      cleared: true,
      moves: 6,
      par: 6,
      gotBonus: true,
      heatAdded: 1,
      usedVent: true,
      waitedTurns: 0,
      caughtAt: null,
      route: [],
    },
  ]);
  assert.equal(objs.every((o) => o.achieved), true);
});

void test('createPost generates day-specific titles, post flair, and pinned comment for Dec 9-16', async () => {
  const redis = createMemoryRedis();
  const createdPosts: Array<{ id: string; title: string }> = [];
  const flairs: Array<{ postId: string; text: string }> = [];

  for (let day = 9; day <= 16; day++) {
    const dayKey = `2026-12-${String(day).padStart(2, '0')}`;
    const post = await createPost(dayKey, {
      subredditName: 'vaultline_test',
      async submitCustomPost({ title }) {
        const id = `t3_dec${day}` as const;
        createdPosts.push({ id, title });
        return { id };
      },
      async setPostFlair({ postId, text }) {
        flairs.push({ postId, text: text ?? '' });
      },
      async submitComment() {
        return {
          id: `t1_pin_${day}`,
          async distinguish() {},
        };
      },
      redisSet: (k, v) => redis.set(k, v),
    });
    assert.equal(post.id, `t3_dec${day}`);
    assert.equal(redis.store.get(`vaultline:post:t3_dec${day}:dayKey`), dayKey);
    assert.equal(redis.store.get(`vaultline:posted:${dayKey}`), `t3_dec${day}`);
  }

  assert.equal(createdPosts.length, 8);
  assert.equal(flairs.length, 8);
  const uniqueTitles = new Set(createdPosts.map((p) => p.title));
  assert.equal(uniqueTitles.size, 8);
});

void test('POST /complete-run banks profile XP, reward breakdown, and gates daily leaderboard on escaped runs', async () => {
  const today = getUtcDayKey();
  const { app, redis } = createApiMocks({
    userId: 'u_progress',
    username: 'pro_thief',
  });

  // Caught on Floor 2 after clearing Floor 1 must NOT enter daily leaderboard
  const caughtRes = await jsonReq<CompleteRunResponse>(
    app,
    '/complete-run',
    'POST',
    {
      dayKey: today,
      outcomes: [
        {
          floorIndex: 1,
          cleared: true,
          moves: 8,
          par: 8,
          gotBonus: false,
          heatAdded: 0,
          usedVent: false,
          caughtAt: null,
          route: [],
        },
        {
          floorIndex: 2,
          cleared: false,
          moves: 4,
          par: 8,
          gotBonus: false,
          heatAdded: 0,
          usedVent: false,
          caughtAt: { x: 2, y: 2 },
          route: [],
        },
      ],
    } satisfies CompleteRunRequest
  );
  assert.equal(caughtRes.status, 200);
  assert.equal(caughtRes.data.escaped, false);
  assert.equal(caughtRes.data.leaderboard?.length ?? 0, 0);

  // Full 3-floor escape banks XP and claims #1 on daily leaderboard
  const outcomes: FloorOutcome[] = [1, 2, 3].map((floorIndex) => ({
    floorIndex: floorIndex as 1 | 2 | 3,
    cleared: true,
    moves: 8 + floorIndex,
    par: 8 + floorIndex,
    gotBonus: floorIndex === 1,
    heatAdded: 0,
    usedVent: false,
    caughtAt: null,
    route: [],
  }));

  const first = await jsonReq<CompleteRunResponse>(app, '/complete-run', 'POST', {
    dayKey: today,
    outcomes,
  } satisfies CompleteRunRequest);
  assert.equal(first.status, 200);
  assert.ok(first.data.reward);
  assert.ok(first.data.reward.xpEarned > 0);
  assert.ok(first.data.profile);
  assert.equal(first.data.profile.totalRuns, 2);
  assert.equal(first.data.leaderboard?.length, 1);
  assert.equal(first.data.leaderboard?.[0]!.isCurrentUser, true);
  assert.equal(first.data.leaderboard?.[0]!.username, 'pro_thief');

  const stored = JSON.parse(
    redis.store.get('vaultline:profile:u_progress')!
  ) as { xp: number; totalRuns: number };
  assert.equal(stored.xp, first.data.profile.xp);
  assert.equal(stored.totalRuns, 2);

  // Exact same score replay does not farm XP
  const replay = await jsonReq<CompleteRunResponse>(
    app,
    '/complete-run',
    'POST',
    {
      dayKey: today,
      outcomes,
    } satisfies CompleteRunRequest
  );
  assert.equal(replay.data.reward?.xpEarned, 0);
  assert.equal(replay.data.profile?.xp, first.data.profile.xp);
  assert.equal(replay.data.leaderboard?.length, 1);
});

void test('POST /raid-result rejects unknown vaults without awarding progress', async () => {
  const { app, redis } = createApiMocks({
    userId: 'u_raider_unknown',
    username: 'raider_unknown',
  });
  const res = await jsonReq<{ ok: boolean }>(app, '/raid-result', 'POST', {
    vaultId: 'vault_does_not_exist',
    cleared: true,
  });
  assert.equal(res.status, 400);
  assert.equal(res.data.ok, false);
  assert.equal(
    redis.store.has('vaultline:profile:u_raider_unknown'),
    false
  );
});
