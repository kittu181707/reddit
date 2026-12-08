import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import {
  ATTEMPT_DURATION_MS,
  VAULT_LIMITS,
  allowedTitle,
  asFloor,
  competitionAt,
  emptyProfile,
  gridPoint,
  isRecord,
  parseLayout,
  validDay,
  validateSolution,
  vaultStats,
  type ChallengeAttempt,
  type CommunityInit,
  type CommunityProfile,
  type CommunityUser,
  type PublicVault,
  type VaultDraft,
} from '../../shared/community';
import { createInitialPlayState, stepFloor } from '../../shared/engine';
import {
  atomic,
  CommunityError,
  readStored,
  storeKeys as k,
  type CommunityRedis,
  type StoredAttempt,
  type StoredVault,
} from '../communityStore';

export type CommunityDeps = {
  redis: CommunityRedis;
  context: { userId?: string; postId?: string; subredditName?: string };
  getUser: () => Promise<CommunityUser | null>;
  now: () => number;
};
const defaults: CommunityDeps = {
  context,
  redis,
  now: Date.now,
  getUser: async () => {
    if (!context.userId) return null;
    const username = await reddit.getCurrentUsername();
    if (!username) return null;
    // Avatars are optional. The Web CSP may not permit external image hosts.
    return { id: context.userId, username, avatarUrl: null };
  },
};
function publicAttempt(attempt: StoredAttempt): ChallengeAttempt {
  return {
    id: attempt.id,
    vaultId: attempt.vaultId,
    competitionId: attempt.competitionId,
    startedAt: attempt.startedAt,
    completedAt: attempt.completedAt,
    deadline: attempt.deadline,
    status: attempt.status,
    revision: attempt.revision,
    state: attempt.state,
  };
}
function readProfile(counts: Record<string, string>): CommunityProfile {
  const out = emptyProfile();
  for (const field of Object.keys(out)) {
    if (
      field === 'vaultsCreated' ||
      field === 'published' ||
      field === 'successfulHeists' ||
      field === 'failedChallenges' ||
      field === 'uniqueVaultsChallenged'
    )
      out[field] = Math.max(0, Number(counts[field]) || 0);
  }
  return out;
}
function vaultId(day: string, userId: string) {
  return `v_${day}_${userId}`;
}
function checkId(id: string) {
  if (!/^v_\d{4}-\d{2}-\d{2}_[a-zA-Z0-9_]{1,80}$/.test(id))
    throw new CommunityError('Invalid vault identifier.');
  return id;
}

export function createCommunityRouter(deps: CommunityDeps = defaults) {
  const router = new Hono();
  router.notFound((c) =>
    c.json({ ok: false, message: 'Unknown community endpoint.' }, 404)
  );
  router.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });
  router.onError((error, c) => {
    if (error instanceof CommunityError)
      return c.json({ ok: false, message: error.message }, error.status);
    console.error('Community API:', error);
    return c.json(
      {
        ok: false,
        message:
          'The vault service could not save this action. Reconnect to resume your saved run.',
      },
      503
    );
  });
  async function user(required = true) {
    const result = deps.context.userId ? await deps.getUser() : null;
    if (required && (!result || result.id !== deps.context.userId))
      throw new CommunityError(
        'Sign in to Reddit to publish or challenge a vault.',
        401
      );
    return result?.id === deps.context.userId ? result : null;
  }
  async function body(c: { req: { json(): Promise<unknown> } }) {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      throw new CommunityError('Invalid JSON payload.');
    }
    if (!isRecord(raw) || JSON.stringify(raw).length > 48000)
      throw new CommunityError('Invalid or oversized vault request.');
    return raw;
  }
  async function loadVault(id: string) {
    const vault = await readStored<StoredVault>(
      deps.redis,
      k.vault(checkId(id))
    );
    if (!vault) throw new CommunityError('This vault was not found.', 404);
    return vault;
  }
  async function settle(attemptKey: string) {
    const record = await readStored<StoredAttempt>(deps.redis, attemptKey);
    if (
      !record ||
      record.status !== 'in_progress' ||
      deps.now() < record.deadline
    )
      return;
    await atomic(deps.redis, [attemptKey], async () => {
      const attempt = await readStored<StoredAttempt>(deps.redis, attemptKey);
      if (
        !attempt ||
        attempt.status !== 'in_progress' ||
        deps.now() < attempt.deadline
      )
        return { result: null };
      const updated: StoredAttempt = {
        ...attempt,
        status: 'abandoned',
        completedAt: attempt.deadline,
        revision: attempt.revision + 1,
      };
      return {
        result: null,
        writes: [[attemptKey, updated]],
        increments: [
          [k.stats(attempt.vaultId), 'abandoned', 1],
          [k.profile(attempt.userId), 'failedChallenges', 1],
        ],
        removals: [
          [k.deadlines, attemptKey],
          [`vl2:pending:${attempt.vaultId}`, attemptKey],
        ],
      };
    });
  }
  async function settleDue(vault?: string) {
    const entries = await deps.redis.zRange(
      vault ? `vl2:pending:${vault}` : k.deadlines,
      0,
      deps.now(),
      { by: 'score', limit: { offset: 0, count: 50 } }
    );
    // Bounded sequential transactions stay below Devvit's concurrency limit.
    for (const entry of entries) await settle(entry.member);
  }
  async function dto(
    vault: StoredVault,
    viewer: CommunityUser | null
  ): Promise<PublicVault> {
    await settleDue(vault.id);
    const attemptKey = viewer ? k.attempt(vault.id, viewer.id) : null;
    if (attemptKey) await settle(attemptKey);
    const [counts, attempt] = await Promise.all([
      deps.redis.hGetAll(k.stats(vault.id)),
      attemptKey ? readStored<StoredAttempt>(deps.redis, attemptKey) : null,
    ]);
    const cycle = competitionAt(deps.now(), vault.competitionId);
    // Explicit allowlist: never spread a stored vault (it contains the solution).
    return {
      id: vault.id,
      title: vault.title,
      creator: vault.creator,
      competitionId: vault.competitionId,
      publishedAt: vault.publishedAt,
      status: cycle.status === 'open' ? 'published' : cycle.status,
      layout: vault.layout,
      stats: vaultStats(counts),
      isOwn: viewer?.id === vault.creator.id,
      attempt: attempt ? publicAttempt(attempt) : null,
      reveal:
        cycle.status === 'open'
          ? null
          : { actions: vault.solution, route: vault.solutionRoute },
    };
  }
  router.get('/init', async (c) => {
    const viewer = await user(false);
    const now = deps.now();
    const competition = competitionAt(now);
    await settleDue();
    const [counts, draft, publishedToday] = await Promise.all([
      viewer ? deps.redis.hGetAll(k.profile(viewer.id)) : {},
      viewer
        ? readStored<VaultDraft>(deps.redis, k.draft(competition.id, viewer.id))
        : null,
      viewer
        ? readStored<string>(deps.redis, k.published(competition.id, viewer.id))
        : null,
    ]);
    const postId = deps.context.postId ?? null;
    return c.json<CommunityInit>({
      type: 'community-init',
      serverNow: now,
      competition,
      user: viewer,
      postId,
      discussionUrl:
        postId && /^t3_[a-zA-Z0-9]+$/.test(postId)
          ? `https://www.reddit.com/comments/${postId.slice(3)}/`
          : null,
      profile: readProfile(counts),
      draft,
      publishedToday,
    });
  });
  router.get('/vaults', async (c) => {
    const viewer = await user(false);
    const day = c.req.query('day') ?? competitionAt(deps.now()).id;
    if (!validDay(day) || day > competitionAt(deps.now()).id)
      throw new CommunityError('Choose today or a previous UTC date.');
    const sort = c.req.query('sort') ?? 'newest';
    if (
      !['newest', 'challenged', 'unbeaten', 'attempted', 'escaped'].includes(
        sort
      )
    )
      throw new CommunityError('Unknown vault filter.');
    const offset = Math.max(
      0,
      Math.min(100000, Number(c.req.query('offset')) || 0)
    );
    const indexKey =
      sort === 'attempted' || sort === 'escaped'
        ? viewer
          ? k.viewerFeed(day, viewer.id, sort)
          : null
        : k.feed(day, sort);
    const entries = indexKey
      ? await deps.redis.zRange(indexKey, offset, offset + 23, {
          by: 'rank',
          reverse: true,
        })
      : [];
    const records = entries.length
      ? await deps.redis.mGet(entries.map((e) => k.vault(e.member)))
      : [];
    const vaults: PublicVault[] = [];
    for (const raw of records)
      if (raw) {
        const stored: StoredVault = JSON.parse(raw);
        vaults.push(await dto(stored, viewer));
      }
    return c.json({
      vaults,
      nextOffset: entries.length === 24 ? offset + 24 : null,
      competition: competitionAt(deps.now(), day),
      serverNow: deps.now(),
    });
  });
  router.get('/vaults/:id', async (c) =>
    c.json({
      vault: await dto(await loadVault(c.req.param('id')), await user(false)),
      serverNow: deps.now(),
    })
  );
  router.post('/draft', async (c) => {
    const viewer = await user();
    if (!viewer) throw new CommunityError('Sign in.', 401);
    const raw = await body(c);
    const cycle = competitionAt(deps.now());
    if (raw.competitionId !== cycle.id)
      throw new CommunityError(
        'The UTC day changed. Refresh before saving.',
        409
      );
    const title = allowedTitle(raw.title);
    const parsed = parseLayout(raw.layout);
    if (!title || !parsed.ok)
      throw new CommunityError(
        parsed.ok ? 'Choose a preset vault title.' : parsed.message
      );
    const key = k.draft(cycle.id, viewer.id),
      publishedKey = k.published(cycle.id, viewer.id);
    const draft: VaultDraft = {
      title,
      layout: parsed.layout,
      competitionId: cycle.id,
      updatedAt: deps.now(),
    };
    await atomic(deps.redis, [key, publishedKey], async () => {
      if (await deps.redis.get(publishedKey))
        throw new CommunityError(
          'Your published vault is frozen for this cycle.',
          409
        );
      if (competitionAt(deps.now()).id !== cycle.id)
        throw new CommunityError('The UTC day changed. Refresh to save.', 409);
      const first = !(await deps.redis.get(key));
      return {
        result: null,
        writes: [
          [key, draft],
          [k.user(viewer.id), viewer],
        ],
        increments: first ? [[k.profile(viewer.id), 'vaultsCreated', 1]] : [],
      };
    });
    return c.json({ ok: true, draft, message: 'Draft saved privately.' });
  });
  router.post('/vaults', async (c) => {
    const viewer = await user();
    if (!viewer) throw new CommunityError('Sign in.', 401);
    const raw = await body(c);
    const cycle = competitionAt(deps.now());
    if (raw.competitionId !== cycle.id)
      throw new CommunityError(
        'The UTC day changed. Save and prove a vault for the new day.',
        409
      );
    const title = allowedTitle(raw.title);
    const parsed = parseLayout(raw.layout);
    if (!title || !parsed.ok)
      throw new CommunityError(
        parsed.ok ? 'Choose a preset vault title.' : parsed.message
      );
    const proof = validateSolution(parsed.layout, raw.solution);
    if (!proof.ok) throw new CommunityError(proof.message);
    const id = vaultId(cycle.id, viewer.id);
    const publishKey = k.published(cycle.id, viewer.id);
    const draftKey = k.draft(cycle.id, viewer.id);
    const vault: StoredVault = {
      id,
      title,
      layout: parsed.layout,
      creator: viewer,
      competitionId: cycle.id,
      publishedAt: deps.now(),
      validation: 'verified',
      solution: proof.actions,
      solutionRoute: proof.state.route,
      postId: deps.context.postId ?? null,
    };
    await atomic(deps.redis, [publishKey, draftKey], async () => {
      if (await deps.redis.get(publishKey))
        throw new CommunityError(
          'You already published a vault today. It is immutable until the next cycle.',
          409
        );
      if (competitionAt(deps.now()).id !== cycle.id)
        throw new CommunityError(
          'The competition just ended. Refresh for the next cycle.',
          409
        );
      const first = !(await deps.redis.get(draftKey));
      return {
        result: null,
        writes: [
          [publishKey, id],
          [k.vault(id), vault],
          [k.user(viewer.id), viewer],
        ],
        increments: [
          [k.profile(viewer.id), 'published', 1],
          ...(first
            ? [
                [k.profile(viewer.id), 'vaultsCreated', 1] satisfies [
                  string,
                  string,
                  number,
                ],
              ]
            : []),
        ],
        indexes: [
          [k.feed(cycle.id), id, vault.publishedAt],
          [k.feed(cycle.id, 'challenged'), id, 0],
          [k.feed(cycle.id, 'unbeaten'), id, vault.publishedAt],
          [k.mine(viewer.id), id, vault.publishedAt],
          [k.cycles, cycle.id, cycle.startsAt],
        ],
        scores: [[k.leaders('published'), viewer.id, 1]],
      };
    });
    return c.json(
      {
        ok: true,
        vault: await dto(vault, viewer),
        message:
          'Vault published. Your solution stays private until 00:00 UTC.',
      },
      201
    );
  });
  router.post('/vaults/:id/start', async (c) => {
    const viewer = await user();
    if (!viewer) throw new CommunityError('Sign in.', 401);
    const vault = await loadVault(c.req.param('id'));
    if (vault.creator.id === viewer.id)
      throw new CommunityError(
        'You cannot challenge your own vault. Use creator playtest.',
        403
      );
    const cycle = competitionAt(deps.now(), vault.competitionId);
    if (cycle.status !== 'open')
      throw new CommunityError(
        'This cycle has ended. View its reveal in the archive.',
        410
      );
    const key = k.attempt(vault.id, viewer.id);
    await settle(key);
    const attempt = await atomic(deps.redis, [key], async () => {
      const existing = await readStored<StoredAttempt>(deps.redis, key);
      if (existing) return { result: existing };
      const now = deps.now();
      if (now >= cycle.endsAt)
        throw new CommunityError('This cycle has ended.', 410);
      const record: StoredAttempt = {
        id: `${vault.id}:${viewer.id}`,
        vaultId: vault.id,
        userId: viewer.id,
        competitionId: cycle.id,
        startedAt: now,
        completedAt: null,
        deadline: Math.min(now + ATTEMPT_DURATION_MS, cycle.endsAt),
        status: 'in_progress',
        revision: 0,
        state: createInitialPlayState(asFloor(vault.layout)),
        lastCommand: null,
      };
      return {
        result: record,
        writes: [
          [key, record],
          [k.user(viewer.id), viewer],
        ],
        increments: [
          [k.stats(vault.id), 'challengers', 1],
          [k.profile(viewer.id), 'uniqueVaultsChallenged', 1],
        ],
        indexes: [
          [k.deadlines, key, record.deadline],
          [`vl2:pending:${vault.id}`, key, record.deadline],
          [k.viewerFeed(cycle.id, viewer.id, 'attempted'), vault.id, now],
        ],
        scores: [[k.feed(cycle.id, 'challenged'), vault.id, 1]],
      };
    });
    return c.json({
      ok: true,
      attempt: publicAttempt(attempt),
      vault: await dto(vault, viewer),
      serverNow: deps.now(),
    });
  });
  router.post('/vaults/:id/action', async (c) => {
    const viewer = await user();
    if (!viewer) throw new CommunityError('Sign in.', 401);
    const vault = await loadVault(c.req.param('id'));
    const raw = await body(c);
    if (
      typeof raw.commandId !== 'string' ||
      !/^[a-zA-Z0-9_-]{8,80}$/.test(raw.commandId) ||
      typeof raw.revision !== 'number' ||
      !Number.isInteger(raw.revision) ||
      raw.revision < 0 ||
      (!gridPoint(raw.target) && raw.target !== 'abandon')
    )
      throw new CommunityError(
        'Action needs a valid target, revision and command identifier.'
      );
    const commandId = raw.commandId,
      revision = raw.revision,
      target = raw.target;
    const key = k.attempt(vault.id, viewer.id);
    await settle(key);
    const updated = await atomic(deps.redis, [key], async () => {
      const record = await readStored<StoredAttempt>(deps.redis, key);
      if (!record)
        throw new CommunityError('Begin your official attempt first.', 409);
      if (record.lastCommand?.id === commandId) {
        const last = record.lastCommand;
        if (
          last.revision !== revision ||
          JSON.stringify(last.target) !== JSON.stringify(target)
        )
          throw new CommunityError(
            'Command identifier already used for another action.',
            409
          );
        return { result: record };
      }
      if (record.status !== 'in_progress')
        throw new CommunityError(
          'Your official attempt is already consumed.',
          409
        );
      if (revision !== record.revision)
        throw new CommunityError(
          'Your run changed in another tab. Resume the saved state.',
          409
        );
      const now = deps.now();
      const expired = now >= record.deadline;
      const result =
        target === 'abandon' || expired
          ? null
          : stepFloor(asFloor(vault.layout), record.state, target);
      if (result && result.nextState.turn !== record.state.turn + 1)
        throw new CommunityError(
          'Move one adjacent tile, or wait on your current tile.'
        );
      const state = result?.nextState ?? record.state;
      const status =
        expired ||
        target === 'abandon' ||
        (state.turn >= VAULT_LIMITS.actions && state.status === 'playing')
          ? 'abandoned'
          : state.status === 'cleared'
            ? 'escaped'
            : state.status === 'caught'
              ? 'caught'
              : 'in_progress';
      const attempt: StoredAttempt = {
        ...record,
        state,
        status,
        completedAt:
          status === 'in_progress' ? null : expired ? record.deadline : now,
        revision: record.revision + 1,
        lastCommand: { id: commandId, revision, target },
      };
      const terminal = status !== 'in_progress';
      const removals: Array<[string, string]> = terminal
        ? [
            [k.deadlines, key],
            [`vl2:pending:${vault.id}`, key],
          ]
        : [];
      if (status === 'escaped')
        removals.push([k.feed(vault.competitionId, 'unbeaten'), vault.id]);
      return {
        result: attempt,
        writes: [[key, attempt]],
        increments: terminal
          ? [
              [k.stats(vault.id), status, 1],
              [
                k.profile(viewer.id),
                status === 'escaped' ? 'successfulHeists' : 'failedChallenges',
                1,
              ],
            ]
          : [],
        indexes:
          status === 'escaped'
            ? [
                [
                  k.viewerFeed(vault.competitionId, viewer.id, 'escaped'),
                  vault.id,
                  now,
                ],
              ]
            : [],
        removals,
        scores:
          status === 'escaped' ? [[k.leaders('heists'), viewer.id, 1]] : [],
      };
    });
    return c.json({
      ok: true,
      attempt: publicAttempt(updated),
      serverNow: deps.now(),
    });
  });
  router.get('/profile', async (c) => {
    const viewer = await user(false);
    if (!viewer)
      return c.json({
        user: null,
        stats: emptyProfile(),
        vaults: [],
        nextOffset: null,
      });
    await settleDue();
    const offset = Math.max(0, Number(c.req.query('offset')) || 0);
    const entries = await deps.redis.zRange(
      k.mine(viewer.id),
      offset,
      offset + 19,
      { by: 'rank', reverse: true }
    );
    const vaults: PublicVault[] = [];
    for (const entry of entries)
      vaults.push(await dto(await loadVault(entry.member), viewer));
    return c.json({
      user: viewer,
      stats: readProfile(await deps.redis.hGetAll(k.profile(viewer.id))),
      vaults,
      nextOffset: entries.length === 20 ? offset + 20 : null,
    });
  });
  router.get('/archive', async (c) => {
    const cycles = await deps.redis.zRange(k.cycles, 0, 59, {
      by: 'rank',
      reverse: true,
    });
    return c.json({
      competitions: cycles
        .filter((x) => x.member < competitionAt(deps.now()).id)
        .map((x) => competitionAt(deps.now(), x.member)),
      serverNow: deps.now(),
    });
  });
  router.get('/leaders', async (c) => {
    const viewer = await user(false);
    const entries = await deps.redis.zRange(
      k.leaders(
        c.req.query('category') === 'published' ? 'published' : 'heists'
      ),
      0,
      9,
      { by: 'rank', reverse: true }
    );
    const leaders = [];
    for (const entry of entries) {
      const person = await readStored<CommunityUser>(
        deps.redis,
        k.user(entry.member)
      );
      if (person) {
        const stats = readProfile(
          await deps.redis.hGetAll(k.profile(person.id))
        );
        leaders.push({
          username: person.username,
          successfulHeists: stats.successfulHeists,
          published: stats.published,
          isYou: viewer?.id === person.id,
        });
      }
    }
    return c.json({ leaders });
  });
  router.post('/maintenance', async (c) => {
    return c.json({ ok: false, message: 'Maintenance is internal.' }, 403);
  });
  return { router, settleDue };
}
const community = createCommunityRouter();
export const api = community.router;
export const settleExpiredAttempts = community.settleDue;
