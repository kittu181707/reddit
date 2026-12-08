import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import { crewVault, type CrewVault } from '../../shared/crew';
import {
  createInitialPlayState,
  samePoint,
  stepFloor,
  type PlayState,
} from '../../shared/engine';
import {
  asFloor,
  gridPoint,
  isRecord,
  normalizeVaultTitle,
  parseLayout,
  validDay,
  validateSolution,
  VAULT_LIMITS,
  VAULT_TITLE_HELP,
  vaultContents,
  withoutPressurePlates,
  type VaultLayout,
} from '../../shared/layout';
import {
  RACE_RULES,
  attemptDeadline,
  formatShareLine,
  layoutHash,
  raceRankKey,
  shortestFromState,
  trainingVault,
  validateVaultForPublish,
  type Difficulty,
  type RaceVault,
} from '../../shared/race';
import type {
  AttemptView,
  BeginAttemptResponse,
  CommentResultResponse,
  BuilderView,
  DailyVaultView,
  FinishAttemptResponse,
  HintResponse,
  InitResponse,
  LeaderRow,
  LeaderboardView,
  MoveAttemptResponse,
  ProfileView,
  PublicUser,
  PublishVaultResponse,
  RaidCard,
  RaidsResponse,
  ReportVaultResponse,
  SplashResponse,
  VaultOfDay,
} from '../../shared/raceApi';
import { vaultForDay } from '../../shared/schedule';
import type { Point } from '../../shared/types';
import { isT3, postKeys } from '../core/post';
import {
  CommunityError,
  atomic,
  emptyProfile,
  readStored,
  rankTitleForXp,
  storeKeys as k,
  type CommunityRedis,
  type StoredAttempt,
  type StoredModLog,
  type StoredProfile,
  type StoredRaceEntry,
  type StoredRaidVault,
} from '../communityStore';

export type RaceDeps = {
  redis: CommunityRedis;
  context: { userId?: string; postId?: string; subredditName?: string };
  getUser: () => Promise<PublicUser | null>;
  submitResultComment: (options: {
    id: `t3_${string}`;
    text: string;
    runAs: 'USER';
  }) => Promise<{ id: string }>;
  now: () => number;
};

const defaults: RaceDeps = {
  context,
  redis,
  now: Date.now,
  submitResultComment: (options) => reddit.submitComment(options),
  getUser: async () => {
    if (!context.userId) return null;
    const stored = await readStored<PublicUser>(redis, k.user(context.userId));
    if (stored) return stored;
    const username = await reddit.getCurrentUsername();
    if (!username) return null;
    return { id: context.userId, username };
  },
};

function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}
function dayStart(day: string): number {
  return Date.parse(`${day}T00:00:00.000Z`);
}
function publicAttempt(attempt: StoredAttempt): AttemptView {
  return {
    id: attempt.id,
    mode: attempt.mode,
    vaultId: attempt.vaultId,
    startedAt: attempt.startedAt,
    finishedAt: attempt.finishedAt,
    expiresAt: attemptDeadline(
      attempt.mode,
      attempt.startedAt,
      attempt.expiresAt
    ),
    firstStep: attempt.trainingFirstStep,
    status: attempt.status,
    state: attempt.state,
    actions: attempt.actions,
  };
}
function emptyEntry(day: string, user: PublicUser): StoredRaceEntry {
  return {
    dayKey: day,
    userId: user.id,
    username: user.username,
    totalMs: 0,
    penaltyMs: 0,
    attempts: 0,
    caught: 0,
    hints: 0,
    clearedAt: null,
    clearMoves: null,
    openAttemptId: null,
  };
}
function entryView(entry: StoredRaceEntry, open: AttemptView | null) {
  return {
    totalMs: entry.totalMs,
    penaltyMs: entry.penaltyMs,
    attempts: entry.attempts,
    caught: entry.caught,
    hints: entry.hints,
    clearedAt: entry.clearedAt,
    clearMoves: entry.clearMoves,
    clearAttemptId: entry.clearAttemptId ?? null,
    openAttempt: open,
  };
}
function dailyView(vault: RaceVault): DailyVaultView {
  return {
    dayKey: vault.dayKey,
    caseNumber: vault.caseNumber,
    title: vault.title,
    difficulty: vault.metrics.difficulty ?? 'Hard',
    par: vault.metrics.par ?? 0,
    layout: withoutPressurePlates(vault.layout),
  };
}
function trainingView(): DailyVaultView {
  const training = trainingVault().race;
  return {
    dayKey: 'training',
    caseNumber: 0,
    title: 'Practice Vault',
    difficulty: training.metrics.difficulty ?? 'Easy',
    par: training.metrics.par ?? 0,
    layout: training.layout,
  };
}
function emptyProfileView(): ProfileView {
  return emptyProfile();
}
function profileView(profile: StoredProfile): ProfileView {
  return {
    xp: profile.xp,
    streak: profile.streak,
    bestMs: profile.bestMs,
    clearedDays: profile.clearedDays,
    rankTitle: rankTitleForXp(profile.xp),
    trainingDone: profile.trainingDone,
    published: profile.published,
    raidsCleared: profile.raidsCleared,
  };
}
function directionLabel(from: Point, to: Point): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return 'wait here';
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'east' : 'west';
  return dy > 0 ? 'south' : 'north';
}
function attemptFloor(attempt: StoredAttempt) {
  return asFloor(attempt.vaultLayout, attempt.layoutTitle);
}
function replay(attempt: StoredAttempt): PlayState {
  const floor = attemptFloor(attempt);
  let state = createInitialPlayState(floor);
  for (const action of attempt.actions) {
    if (state.status !== 'playing')
      throw new CommunityError(
        'Saved route contains moves after the attempt ended.'
      );
    const { nextState } = stepFloor(floor, state, action);
    if (nextState.turn !== state.turn + 1)
      throw new CommunityError('Saved route is not a legal vault route.');
    state = nextState;
  }
  // Keep catches recorded before adjacent dog catches and pressure plates were retired.
  const { caughtBy } = attempt.state;
  if (
    attempt.status === 'caught' &&
    (caughtBy === 'dog' || caughtBy === 'plate') &&
    state.status === 'playing'
  )
    return { ...state, status: 'caught', caughtBy };
  return state;
}
function resultOf(attempt: StoredAttempt) {
  if (attempt.status === 'cleared' || attempt.status === 'caught')
    return attempt.status;
  return 'abandoned';
}

function payoffLine(
  stats: { plays: number | null; clears: number | null },
  crown: VaultOfDay | null
) {
  if (crown) return `Vault of the Day: ${crown.title} by ${crown.author}`;
  if ((stats.clears ?? 0) > 0)
    return `${stats.clears} cracked · ${stats.plays} racers today`;
  return 'The first verified escape opens the leaderboard.';
}

function discussionUrl(postId: string | null | undefined) {
  return isT3(postId)
    ? `https://www.reddit.com/comments/${postId.slice(3)}/`
    : null;
}

function elapsedOf(attempt: StoredAttempt): number {
  if (attempt.mode === 'training' || attempt.finishedAt === null) return 0;
  return Math.max(0, attempt.finishedAt - attempt.startedAt);
}

function rankKey(entry: StoredRaceEntry) {
  return raceRankKey({
    ...entry,
    clearedAt: entry.clearedAt ?? 0,
    moves: entry.clearMoves ?? 0,
  });
}

function leaderRow(
  entry: StoredRaceEntry,
  rank: number,
  viewer: PublicUser | null
): LeaderRow {
  return {
    rank,
    userId: entry.userId,
    username: entry.username,
    totalMs: entry.totalMs,
    penaltyMs: entry.penaltyMs,
    attempts: entry.attempts,
    moves: entry.clearMoves ?? 0,
    clearedAt: entry.clearedAt ?? 0,
    isYou: viewer?.id === entry.userId,
  };
}
function crewRecord(vault: CrewVault): StoredRaidVault {
  return {
    ...vault,
    dayKey: 'crew',
    publishedAt: dayStart('2026-12-08'),
    isCrew: true,
    hidden: false,
  };
}

function publishedView(
  vault: StoredRaidVault,
  now: number,
  plays: number,
  clears: number
) {
  const expiresAt = vault.publishedAt + RACE_RULES.VAULT_LIFETIME_MS;
  return {
    id: vault.id,
    title: vault.title,
    author: vault.author,
    publishedAt: vault.publishedAt,
    difficulty: vault.difficulty,
    par: vault.par,
    expiresAt: vault.isCrew
      ? 0
      : vault.publishedAt + RACE_RULES.VAULT_LIFETIME_MS,
    plays,
    clears,
    isCrew: vault.isCrew,
    archived: !vault.isCrew && now >= expiresAt,
    hidden: vault.hidden,
  };
}

export function createRaceRouter(deps: RaceDeps = defaults) {
  const router = new Hono();

  router.notFound((c) =>
    c.json({ ok: false, message: 'Unknown vault endpoint.' }, 404)
  );
  router.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });
  router.onError((error, c) => {
    if (error instanceof CommunityError)
      return c.json({ ok: false, message: error.message }, error.status);
    console.error('Vault API:', error);
    return c.json(
      {
        ok: false,
        message:
          'The vault service could not save this action. Reconnect to resume your saved run.',
      },
      503
    );
  });

  async function limit(userId: string, action: string, perMinute: number) {
    const key = k.rate(userId, action, Math.floor(deps.now() / 60_000));
    const count = await deps.redis.incrBy(key, 1);
    if (count === 1) await deps.redis.expire(key, 120);
    if (count > perMinute)
      throw new CommunityError('Slow down for a moment.', 429);
  }

  async function user(required = true): Promise<PublicUser | null> {
    const found = deps.context.userId ? await deps.getUser() : null;
    if (required && (!found || found.id !== deps.context.userId))
      throw new CommunityError('Sign in to Reddit to enter today’s race.', 401);
    return found?.id === deps.context.userId ? found : null;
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

  async function profileOf(viewer: PublicUser): Promise<StoredProfile> {
    const stored = await readStored<StoredProfile>(
      deps.redis,
      k.profile(viewer.id)
    );
    return stored ?? emptyProfile();
  }

  async function saveUser(viewer: PublicUser) {
    await deps.redis.set(k.user(viewer.id), JSON.stringify(viewer));
  }

  async function entryOf(
    day: string,
    viewer: PublicUser
  ): Promise<StoredRaceEntry> {
    return (
      (await readStored<StoredRaceEntry>(
        deps.redis,
        k.dayEntry(day, viewer.id)
      )) ?? emptyEntry(day, viewer)
    );
  }

  async function dayVault(day: string) {
    const key = k.dayVault(day);
    const stored = await readStored<RaceVault>(deps.redis, key);
    if (stored) return stored;
    const generated = vaultForDay(day);
    return atomic<RaceVault>(deps.redis, [key], async () => {
      const existing = await readStored<RaceVault>(deps.redis, key);
      return existing
        ? { result: existing }
        : { result: generated, writes: [[key, generated]] };
    });
  }

  async function attemptById(
    id: string,
    viewer: PublicUser
  ): Promise<StoredAttempt> {
    if (!/^a_[a-zA-Z0-9-]{8,80}$/.test(id))
      throw new CommunityError('Invalid attempt identifier.');
    const attempt = await readStored<StoredAttempt>(deps.redis, k.attempt(id));
    if (!attempt) throw new CommunityError('That attempt was not found.', 404);
    if (attempt.userId !== viewer.id)
      throw new CommunityError('That attempt belongs to another thief.', 403);
    return attempt;
  }

  async function rankOf(key: string, member: string): Promise<number | null> {
    const rank = await deps.redis.zRank(key, member);
    return typeof rank === 'number' ? rank : null;
  }

  async function scoreOf(key: string, member: string): Promise<number | null> {
    const score = await deps.redis.zScore(key, member);
    return typeof score === 'number' ? score : null;
  }

  async function leaderboardFor(
    day: string,
    viewer: PublicUser | null
  ): Promise<LeaderboardView> {
    const stats = await deps.redis.hGetAll(k.dayStats(day));
    const plays = Number(stats.plays ?? 0);
    const clears = Number(stats.clears ?? 0);
    const crowdVisible = clears > 0;
    const scores = k.dayScores(day);
    const rows: LeaderRow[] = [];
    if (crowdVisible) {
      const top = await deps.redis.zRange(scores, 0, 9, { by: 'rank' });
      if (top.length) {
        const entries = await deps.redis.mGet(
          top.map(({ member }) =>
            k.dayEntry(day, member.split(':').slice(3).join(':'))
          )
        );
        for (const [index, raw] of entries.entries()) {
          if (!raw) continue;
          const entry: StoredRaceEntry = JSON.parse(raw);
          rows.push(leaderRow(entry, index + 1, viewer));
        }
      }
    }
    let you = rows.find((row) => row.isYou) ?? null;
    if (!you && viewer) {
      const entry = await entryOf(day, viewer);
      if (entry.clearedAt !== null) {
        const rank = await rankOf(scores, rankKey(entry).member);
        if (rank !== null) you = leaderRow(entry, rank + 1, viewer);
      }
    }
    return {
      dayKey: day,
      rows,
      you,
      plays: crowdVisible ? plays : null,
      clears: crowdVisible ? clears : null,
      crowdVisible,
    };
  }

  async function settle(attempt: StoredAttempt, now: number) {
    const attemptKey = k.attempt(attempt.id);
    const player = { id: attempt.userId, username: attempt.username };
    const entryKey = k.dayEntry(attempt.dayKey, player.id);
    const profileKey = k.profile(player.id);
    const keys = [attemptKey, profileKey];
    if (attempt.mode === 'race') keys.push(entryKey);

    return atomic<{ attempt: StoredAttempt; entry: StoredRaceEntry | null }>(
      deps.redis,
      keys,
      async () => {
        const latest = await attemptById(attempt.id, player);
        const entry =
          latest.mode === 'race' ? await entryOf(latest.dayKey, player) : null;
        if (latest.settled) return { result: { attempt: latest, entry } };
        const state = replay(latest);
        const deadline = attemptDeadline(
          latest.mode,
          latest.startedAt,
          latest.expiresAt
        );
        const finishedAt = Math.min(latest.finishedAt ?? now, deadline ?? now);
        const status = state.status === 'playing' ? 'abandoned' : state.status;
        const settled: StoredAttempt = {
          ...latest,
          state,
          status,
          finishedAt,
          settled: true,
        };
        const elapsed = elapsedOf(settled);
        const writes: Array<[string, unknown]> = [[attemptKey, settled]];
        const increments: Array<[string, string, number]> = [];
        const indexes: Array<[string, string, number]> = [];
        const removals: Array<[string, string]> =
          deadline === null ? [] : [[k.attemptExpiry, latest.id]];

        if (
          entry &&
          entry.openAttemptId === latest.id &&
          entry.clearedAt === null
        ) {
          entry.totalMs += elapsed;
          entry.attempts += 1;
          entry.openAttemptId = null;
          if (status === 'caught') {
            entry.caught += 1;
            entry.penaltyMs += RACE_RULES.CAUGHT_PENALTY_MS;
          }
          if (status === 'cleared') {
            entry.clearedAt = finishedAt;
            entry.clearMoves = state.turn;
            entry.clearAttemptId = latest.id;
            const { score, member } = rankKey(entry);
            increments.push([k.dayStats(entry.dayKey), 'clears', 1]);
            indexes.push([k.dayScores(entry.dayKey), member, score]);
            const profile = await profileOf(player);
            const extendsStreak =
              profile.lastClearDay &&
              dayStart(entry.dayKey) - dayStart(profile.lastClearDay) ===
                86_400_000;
            const latestDay =
              !profile.lastClearDay || entry.dayKey > profile.lastClearDay;
            writes.push([
              profileKey,
              {
                ...profile,
                xp: profile.xp + 100,
                clearedDays: profile.clearedDays + 1,
                bestMs: Math.min(profile.bestMs ?? score, score),
                streak: latestDay
                  ? extendsStreak
                    ? profile.streak + 1
                    : 1
                  : profile.streak,
                lastClearDay: latestDay ? entry.dayKey : profile.lastClearDay,
              },
            ]);
          }
          writes.push([entryKey, entry]);
        } else if (latest.mode === 'training' && status === 'cleared') {
          const profile = await profileOf(player);
          if (!profile.trainingDone)
            writes.push([
              profileKey,
              { ...profile, trainingDone: true, xp: profile.xp + 25 },
            ]);
        } else if (latest.mode === 'raid' && status === 'cleared') {
          const scores = k.raidScores(latest.vaultId);
          const previous = await scoreOf(scores, player.id);
          if (previous === null) {
            const stats =
              latest.dayKey === 'crew'
                ? k.raidCrewStats(latest.vaultId)
                : k.raidStats(latest.vaultId);
            const profile = await profileOf(player);
            increments.push([stats, 'clears', 1]);
            writes.push([
              profileKey,
              {
                ...profile,
                raidsCleared: profile.raidsCleared + 1,
                xp: profile.xp + 20,
              },
            ]);
          }
          if (previous === null || elapsed < previous)
            indexes.push([scores, player.id, elapsed]);
        }
        return {
          result: { attempt: settled, entry },
          writes,
          increments,
          indexes,
          removals,
        };
      }
    );
  }

  async function settleExpiredAttempts() {
    const now = deps.now();
    const entries = await deps.redis.zRange(k.attemptExpiry, 0, now, {
      by: 'score',
      limit: { offset: 0, count: 100 },
    });
    for (const { member } of entries) {
      const attempt = await readStored<StoredAttempt>(
        deps.redis,
        k.attempt(member)
      );
      if (attempt && !attempt.settled) await settle(attempt, now);
      else
        await atomic(deps.redis, [k.attempt(member)], async () => ({
          result: null,
          removals: [[k.attemptExpiry, member]],
        }));
    }
  }

  async function openAttempt(id: string | null, viewer: PublicUser) {
    if (!id) return null;
    const attempt = await readStored<StoredAttempt>(deps.redis, k.attempt(id));
    return attempt?.userId === viewer.id && !attempt.settled ? attempt : null;
  }

  function newAttempt(
    mode: StoredAttempt['mode'],
    viewer: PublicUser,
    dayKey: string,
    vaultId: string,
    vault: Pick<DailyVaultView, 'layout' | 'title' | 'difficulty'>,
    trainingFirstStep: Point | null = null,
    expiresAt?: number
  ): StoredAttempt {
    const layout = withoutPressurePlates(vault.layout);
    return {
      id: `a_${randomUUID()}`,
      mode,
      dayKey,
      vaultId,
      userId: viewer.id,
      username: viewer.username,
      startedAt: deps.now(),
      expiresAt,
      status: 'active',
      state: createInitialPlayState(asFloor(layout)),
      actions: [],
      vaultLayout: layout,
      layoutTitle: vault.title,
      difficulty: vault.difficulty,
      trainingFirstStep,
      settled: false,
      finishedAt: null,
    };
  }

  function expiryIndex(
    attempt: StoredAttempt
  ): Array<[string, string, number]> {
    const deadline = attemptDeadline(
      attempt.mode,
      attempt.startedAt,
      attempt.expiresAt
    );
    return deadline === null ? [] : [[k.attemptExpiry, attempt.id, deadline]];
  }

  async function resume(attempt: StoredAttempt) {
    const deadline = attemptDeadline(
      attempt.mode,
      attempt.startedAt,
      attempt.expiresAt
    );
    return attempt.status === 'active' &&
      deadline !== null &&
      deps.now() >= deadline
      ? (await settle(attempt, deps.now())).attempt
      : attempt;
  }

  async function raidCard(
    vault: StoredRaidVault,
    viewer: PublicUser | null,
    now: number
  ): Promise<RaidCard | null> {
    if (vault.hidden && vault.author.id !== viewer?.id) return null;
    if (
      (await deps.redis.get(k.raidHidden(vault.id))) &&
      vault.author.id !== viewer?.id
    )
      return null;
    if (
      !vault.isCrew &&
      now >= vault.publishedAt + RACE_RULES.VAULT_LIFETIME_MS
    )
      return null;
    const statsKey = vault.isCrew
      ? k.raidCrewStats(vault.id)
      : k.raidStats(vault.id);
    const stats = await deps.redis.hGetAll(statsKey);
    const entries = await deps.redis.zRange(k.raidScores(vault.id), 0, 2, {
      by: 'rank',
    });
    const top3: RaidCard['top3'] = [];
    for (const [index, entry] of entries.entries()) {
      const person = await readStored<PublicUser>(
        deps.redis,
        k.user(entry.member)
      );
      if (person)
        top3.push({
          rank: index + 1,
          username: person.username,
          timeMs: entry.score,
        });
    }
    const played = viewer
      ? (await scoreOf(k.raidPlayed(viewer.id), vault.id)) !== null
      : false;
    const attempt =
      played && viewer
        ? await openAttempt(
            await readStored<string>(
              deps.redis,
              k.raidOpen(vault.id, viewer.id)
            ),
            viewer
          )
        : null;
    return {
      id: vault.id,
      title: vault.title,
      author: vault.author,
      isCrew: vault.isCrew,
      difficulty: vault.difficulty,
      par: vault.par,
      publishedAt: vault.publishedAt,
      expiresAt: vault.isCrew
        ? 0
        : vault.publishedAt + RACE_RULES.VAULT_LIFETIME_MS,
      plays: Math.max(0, Number(stats.plays) || 0),
      clears: Math.max(0, Number(stats.clears) || 0),
      top3,
      isOwn: viewer?.id === vault.author.id,
      played,
      canResume:
        attempt?.status === 'active' &&
        (publicAttempt(attempt).expiresAt ?? 0) > now,
      contents: vaultContents(vault.layout),
    };
  }

  async function* activeRaidVaults(now: number, index: string) {
    const count = 50;
    for (let offset = 0; ; offset += count) {
      const entries = await deps.redis.zRange(
        index,
        now,
        now - RACE_RULES.VAULT_LIFETIME_MS + 1,
        { by: 'score', reverse: true, limit: { offset, count } }
      );
      if (entries.length === 0) return;
      const records = await deps.redis.mGet(
        entries.map((entry) => k.raidVault(entry.member))
      );
      for (const raw of records) {
        if (raw) {
          const vault: StoredRaidVault = JSON.parse(raw);
          yield vault;
        }
      }
      if (entries.length < count) return;
    }
  }

  async function raidCards(
    viewer: PublicUser | null,
    now: number,
    count: number,
    username?: string
  ): Promise<RaidCard[]> {
    const creator =
      username &&
      (await readStored<string>(deps.redis, k.raidCreator(username)));
    // Published vaults created before the username index are still searchable.
    const index = creator ? k.ownerVaults(creator) : k.raidIndex;
    const played =
      !username && viewer
        ? new Set(
            (
              await deps.redis.zRange(
                k.raidPlayed(viewer.id),
                now - RACE_RULES.VAULT_LIFETIME_MS,
                now,
                { by: 'score' }
              )
            ).map(({ member }) => member)
          )
        : null;
    const featured: RaidCard[] = [];
    const fresh: RaidCard[] = [];
    const difficulties = new Set<Difficulty>();
    for await (const vault of activeRaidVaults(now, index)) {
      if (
        vault.isCrew ||
        vault.hidden ||
        vault.author.id === viewer?.id ||
        played?.has(vault.id) ||
        (username && vault.author.username.toLowerCase() !== username)
      )
        continue;
      const feature =
        username !== undefined || !difficulties.has(vault.difficulty);
      if (!feature && fresh.length >= count) continue;
      const card = await raidCard(vault, viewer, now);
      if (!card || (!username && card.played)) continue;
      if (feature) {
        featured.push(card);
        difficulties.add(card.difficulty);
        if (featured.length === count) break;
      } else {
        fresh.push(card);
      }
    }
    return [...featured, ...fresh].slice(0, count);
  }

  async function readRaidVault(id: string): Promise<StoredRaidVault | null> {
    if (id.startsWith('crew_')) {
      const crew = crewVault(id);
      return crew ? crewRecord(crew) : null;
    }
    return readStored<StoredRaidVault>(deps.redis, k.raidVault(id));
  }

  async function recentRaid(viewer: PublicUser | null, now: number) {
    if (!viewer) return null;
    const recent = await deps.redis.zRange(k.raidPlayed(viewer.id), 0, 9, {
      by: 'rank',
      reverse: true,
    });
    for (const { member } of recent) {
      if (member.startsWith('crew_')) continue;
      const vault = await readRaidVault(member);
      const card =
        vault && !vault.isCrew ? await raidCard(vault, viewer, now) : null;
      if (card) return card;
    }
    return null;
  }

  async function raidVaultById(
    id: string,
    now: number
  ): Promise<StoredRaidVault> {
    if (!/^[a-zA-Z0-9_-]{3,80}$/.test(id))
      throw new CommunityError('Invalid raid vault identifier.');
    if (await deps.redis.get(k.raidHidden(id)))
      throw new CommunityError('This vault is hidden.', 410);
    const vault = await readRaidVault(id);
    if (!vault) throw new CommunityError('This raid vault was not found.', 404);
    if (vault.hidden) throw new CommunityError('This vault is hidden.', 410);
    if (
      !vault.isCrew &&
      now >= vault.publishedAt + RACE_RULES.VAULT_LIFETIME_MS
    )
      throw new CommunityError('This raid vault has been archived.', 410);
    return vault;
  }

  async function vaultOfTheDay(now: number) {
    const key = k.crownScores(utcDay(now));
    const leaders = await deps.redis.zRange(
      key,
      Number.MAX_SAFE_INTEGER,
      RACE_RULES.MIN_PLAYS_FOR_CROWN,
      { by: 'score', reverse: true }
    );
    for (const { member, score } of leaders) {
      const vault = await readRaidVault(member);
      if (vault && !vault.hidden)
        return {
          title: vault.title,
          author: vault.author.username,
          plays: score,
        };
    }
    return null;
  }

  async function builderFor(
    viewer: PublicUser | null,
    day: string,
    now: number
  ): Promise<BuilderView> {
    if (!viewer)
      return {
        unlocked: false,
        canPublishToday: false,
        draft: null,
        published: null,
        earlierVaults: [],
      };
    const [publishedId, prior] = await Promise.all([
      readStored<string>(deps.redis, k.dayBuilt(day, viewer.id)),
      deps.redis.zRange(k.ownerVaults(viewer.id), 0, 9, {
        by: 'rank',
        reverse: true,
      }),
    ]);
    const playerVault = async (id: string) => {
      const vault = await readRaidVault(id);
      if (!vault) return null;
      const stats = await deps.redis.hGetAll(k.raidStats(id));
      return publishedView(
        vault,
        now,
        Number(stats.plays ?? 0),
        Number(stats.clears ?? 0)
      );
    };
    const earlier = await Promise.all(
      prior
        .filter(({ member }) => member !== publishedId)
        .map(({ member }) => playerVault(member))
    );
    const draft = await readStored<{
      title: string;
      layout: VaultLayout;
      updatedAt: number;
    }>(deps.redis, k.draft(day, viewer.id));
    return {
      unlocked: true,
      canPublishToday: !publishedId,
      draft: draft
        ? {
            title: draft.title,
            layout: withoutPressurePlates(draft.layout),
            updatedAt: draft.updatedAt,
          }
        : null,
      published: publishedId ? await playerVault(publishedId) : null,
      earlierVaults: earlier.filter((vault) => vault !== null),
    };
  }

  async function initResponse(
    viewer: PublicUser | null,
    now: number
  ): Promise<InitResponse> {
    const day = utcDay(now);
    const vault = await dayVault(day);
    const entry = viewer ? await entryOf(day, viewer) : null;
    let open: AttemptView | null = null;
    if (viewer && entry?.openAttemptId) {
      const attempt = await readStored<StoredAttempt>(
        deps.redis,
        k.attempt(entry.openAttemptId)
      );
      if (attempt && attempt.userId === viewer.id && !attempt.settled)
        open = publicAttempt(attempt);
    }
    const profile = viewer ? await profileOf(viewer) : emptyProfile();
    const leaderboard = await leaderboardFor(day, viewer);
    const [cards, crown, recent, builder, postId] = await Promise.all([
      raidCards(viewer, now, 3),
      vaultOfTheDay(now),
      recentRaid(viewer, now),
      builderFor(viewer, day, now),
      deps.redis.get(postKeys.daily(day)),
    ]);
    return {
      type: 'vaultline-init',
      serverNow: now,
      dayKey: day,
      vault: dailyView(vault),
      user: viewer,
      entry: entry ? entryView(entry, open) : null,
      leaderboard,
      builder,
      trainingDone: profile.trainingDone,
      profile: profileView(profile),
      raids: cards,
      recentRaid: recent,
      vaultOfTheDay: crown,
      payoff: payoffLine(leaderboard, crown),
      discussionUrl: discussionUrl(postId),
    };
  }

  router.get('/init', async (c) => {
    const viewer = await user(false);
    if (viewer) await saveUser(viewer);
    return c.json(await initResponse(viewer, deps.now()));
  });

  router.get('/splash', async (c) => {
    const now = deps.now();
    const day = utcDay(now);
    const [vault, stats, crown] = await Promise.all([
      dayVault(day),
      deps.redis.hGetAll(k.dayStats(day)),
      vaultOfTheDay(now),
    ]);
    return c.json<SplashResponse>({
      serverNow: now,
      vault: dailyView(vault),
      payoff: payoffLine(
        { plays: Number(stats.plays ?? 0), clears: Number(stats.clears ?? 0) },
        crown
      ),
    });
  });

  router.get('/leaderboard', async (c) => {
    const viewer = await user(false);
    const now = deps.now();
    const today = utcDay(now);
    const day = c.req.query('day') ?? today;
    if (!validDay(day) || day > today)
      throw new CommunityError('Choose today or a previous UTC date.');
    return c.json({
      serverNow: now,
      leaderboard: await leaderboardFor(day, viewer),
    });
  });

  router.get('/raids', async (c) => {
    const viewer = await user(false);
    const now = deps.now();
    const username = c.req
      .query('user')
      ?.trim()
      .replace(/^\/?u\//i, '')
      .toLowerCase();
    if (username !== undefined && !/^[a-z0-9_-]{1,20}$/.test(username))
      throw new CommunityError('Enter a valid Reddit username.');
    const response: RaidsResponse = {
      serverNow: now,
      vaults: await raidCards(viewer, now, username ? 4 : 3, username),
      vaultOfTheDay: await vaultOfTheDay(now),
      recentRaid: await recentRaid(viewer, now),
    };
    return c.json(response);
  });

  router.post('/begin-attempt', async (c) => {
    const viewer = await user();
    if (!viewer) throw new CommunityError('Sign in.', 401);
    await limit(viewer.id, 'begin', 60);
    const raw = await body(c);
    const mode = raw.mode;
    if (mode !== 'race' && mode !== 'training' && mode !== 'raid')
      throw new CommunityError('Choose a race, training or raid attempt.');
    const now = deps.now();
    const day = utcDay(now);
    if (mode === 'race' && raw.dayKey !== undefined && raw.dayKey !== day)
      throw new CommunityError('Only today’s UTC vault can be raced.');
    await saveUser(viewer);

    if (mode === 'race') {
      const vault = await dayVault(day);
      const entryKey = k.dayEntry(day, viewer.id);
      const view = dailyView(vault);
      const attempt = await atomic<StoredAttempt>(
        deps.redis,
        [entryKey],
        async () => {
          const entry = await entryOf(day, viewer);
          if (entry.clearedAt !== null)
            throw new CommunityError(
              'You already cracked today’s vault. Come back at 00:00 UTC.',
              409
            );
          if (entry.attempts >= RACE_RULES.MAX_ATTEMPTS_PER_DAY)
            throw new CommunityError(
              'You have used all 30 attempts for today.',
              409
            );
          const open = await openAttempt(entry.openAttemptId, viewer);
          if (open) return { result: open };
          const created = newAttempt('race', viewer, day, `day_${day}`, view);
          if (utcDay(created.startedAt) !== day)
            throw new CommunityError(
              'The UTC day changed. Open the new vault.',
              409
            );
          entry.openAttemptId = created.id;
          const firstPlay = entry.attempts === 0 && entry.totalMs === 0;
          return {
            result: created,
            writes: [
              [k.attempt(created.id), created],
              [entryKey, entry],
            ],
            increments: firstPlay ? [[k.dayStats(day), 'plays', 1]] : [],
            indexes: expiryIndex(created),
          };
        }
      );
      const resumed = await resume(attempt);
      return c.json<BeginAttemptResponse>({
        serverNow: deps.now(),
        attempt: publicAttempt(resumed),
        vault: { ...view, layout: withoutPressurePlates(resumed.vaultLayout) },
        entry: entryView(await entryOf(day, viewer), null),
      });
    }

    if (mode === 'training') {
      const training = trainingVault();
      const view = trainingView();
      const pointerKey = k.trainingOpen(viewer.id);
      const attempt = await atomic<StoredAttempt>(
        deps.redis,
        [pointerKey, k.profile(viewer.id)],
        async () => {
          if ((await profileOf(viewer)).trainingDone)
            throw new CommunityError('Training is already complete.', 409);
          const existing = await openAttempt(
            await readStored<string>(deps.redis, pointerKey),
            viewer
          );
          if (existing) return { result: existing };
          const created = newAttempt(
            'training',
            viewer,
            'training',
            'training',
            view,
            training.training.firstStep
          );
          return {
            result: created,
            writes: [
              [k.attempt(created.id), created],
              [pointerKey, created.id],
            ],
          };
        }
      );
      return c.json<BeginAttemptResponse>({
        serverNow: deps.now(),
        attempt: publicAttempt(attempt),
        vault: { ...view, layout: withoutPressurePlates(attempt.vaultLayout) },
        entry: null,
      });
    }

    const vaultId = raw.vaultId;
    if (typeof vaultId !== 'string')
      throw new CommunityError('Choose a vault to raid.');
    const raid = await raidVaultById(vaultId, now);
    if (raid.author.id === viewer.id)
      throw new CommunityError('You cannot raid your own vault.', 403);
    const pointerKey = k.raidOpen(vaultId, viewer.id);
    const statsKey = raid.isCrew
      ? k.raidCrewStats(raid.id)
      : k.raidStats(raid.id);
    const attempt = await atomic<StoredAttempt>(
      deps.redis,
      [pointerKey, k.raidHidden(raid.id)],
      async () => {
        if (await deps.redis.get(k.raidHidden(raid.id)))
          throw new CommunityError('This vault is hidden.', 410);
        const existing = await openAttempt(
          await readStored<string>(deps.redis, pointerKey),
          viewer
        );
        if (existing) return { result: existing };
        const expiresAt = raid.isCrew
          ? undefined
          : raid.publishedAt + RACE_RULES.VAULT_LIFETIME_MS;
        const created = newAttempt(
          'raid',
          viewer,
          raid.dayKey,
          raid.id,
          raid,
          null,
          expiresAt
        );
        if (expiresAt !== undefined && created.startedAt >= expiresAt)
          throw new CommunityError('This raid vault has been archived.', 410);
        const seen = await scoreOf(k.raidPlayed(viewer.id), raid.id);
        return {
          result: created,
          writes: [
            [k.attempt(created.id), created],
            [pointerKey, created.id],
          ],
          increments: seen === null ? [[statsKey, 'plays', 1]] : [],
          indexes: [
            [k.raidPlayed(viewer.id), raid.id, now],
            ...expiryIndex(created),
          ],
          scores:
            seen === null &&
            !raid.isCrew &&
            raid.dayKey === utcDay(created.startedAt)
              ? [[k.crownScores(raid.dayKey), raid.id, 1]]
              : [],
        };
      }
    );
    const card = await raidCard(raid, viewer, now);
    const resumed = await resume(attempt);
    return c.json<BeginAttemptResponse>({
      serverNow: deps.now(),
      attempt: publicAttempt(resumed),
      vault: {
        ...(card ?? {
          id: raid.id,
          title: raid.title,
          author: raid.author,
          isCrew: raid.isCrew,
          difficulty: raid.difficulty,
          par: raid.par,
          publishedAt: raid.publishedAt,
          expiresAt: 0,
          plays: 0,
          clears: 0,
          top3: [],
          isOwn: false,
          played: true,
          contents: vaultContents(raid.layout),
        }),
        layout: withoutPressurePlates(resumed.vaultLayout),
      },
      entry: null,
    });
  });

  router.post('/attempt-move', async (c) => {
    const viewer = await user();
    if (!viewer) throw new CommunityError('Sign in.', 401);
    await limit(viewer.id, 'move', 300);
    const raw = await body(c);
    const { attemptId, target, turn } = raw;
    if (
      typeof attemptId !== 'string' ||
      !gridPoint(target) ||
      typeof turn !== 'number' ||
      !Number.isInteger(turn) ||
      turn < 0
    )
      throw new CommunityError(
        'A move needs an attempt, its current turn and a board tile.'
      );
    const attemptKey = k.attempt(attemptId);
    const updated = await atomic<{
      attempt: StoredAttempt;
      event: MoveAttemptResponse['event'];
    }>(deps.redis, [attemptKey], async () => {
      const attempt = await attemptById(attemptId, viewer);
      const previous = attempt.actions[turn];
      if (
        turn + 1 === attempt.state.turn &&
        previous &&
        samePoint(previous, target)
      )
        return { result: { attempt, event: null } };
      if (attempt.settled || attempt.status !== 'active')
        throw new CommunityError('This attempt has already ended.', 409);
      if (turn !== attempt.state.turn)
        throw new CommunityError(
          'The saved run has moved. Resume to sync the board.',
          409
        );
      const now = deps.now();
      const deadline = attemptDeadline(
        attempt.mode,
        attempt.startedAt,
        attempt.expiresAt
      );
      if (deadline !== null && now >= deadline)
        throw new CommunityError('This attempt reached its time limit.', 409);
      if (
        turn === 0 &&
        attempt.trainingFirstStep &&
        !samePoint(target, attempt.trainingFirstStep)
      )
        throw new CommunityError('Start with the highlighted training step.');
      const { nextState, event } = stepFloor(
        attemptFloor(attempt),
        attempt.state,
        target
      );
      if (nextState.turn !== turn + 1)
        throw new CommunityError(
          'Move one adjacent tile, or wait on your tile.'
        );
      const status =
        nextState.status !== 'playing'
          ? nextState.status
          : nextState.turn >= VAULT_LIMITS.actions
            ? 'abandoned'
            : 'active';
      const next: StoredAttempt = {
        ...attempt,
        state: nextState,
        status,
        actions: [...attempt.actions, { x: target.x, y: target.y }],
        finishedAt: status === 'active' ? null : now,
      };
      return { result: { attempt: next, event }, writes: [[attemptKey, next]] };
    });
    return c.json<MoveAttemptResponse>({
      serverNow: deps.now(),
      attempt: publicAttempt(updated.attempt),
      event: updated.event,
    });
  });

  router.post('/finish-attempt', async (c) => {
    const viewer = await user();
    if (!viewer) throw new CommunityError('Sign in.', 401);
    await limit(viewer.id, 'finish', 60);
    const raw = await body(c);
    if (typeof raw.attemptId !== 'string')
      throw new CommunityError('Finish needs an attempt identifier.');
    const stored = await attemptById(raw.attemptId, viewer);
    const settled = await settle(stored, deps.now());
    const { attempt } = settled;
    const entry = settled.entry;
    const result = resultOf(attempt);
    const leaderboard = await leaderboardFor(
      entry?.dayKey ?? utcDay(deps.now()),
      viewer
    );
    const rank =
      result === 'cleared' && entry ? (leaderboard.you?.rank ?? null) : null;
    const elapsed = elapsedOf(attempt);
    const raid =
      attempt.mode === 'raid' ? await readRaidVault(attempt.vaultId) : null;
    const shareLine =
      attempt.mode === 'training'
        ? ''
        : result === 'cleared'
          ? formatShareLine(
              (entry?.totalMs ?? elapsed) + (entry?.penaltyMs ?? 0),
              entry?.attempts ?? 1
            )
          : result === 'caught'
            ? `Caught after ${attempt.state.turn} moves${entry ? ' · +10s' : ''}`
            : `Attempt ended after ${attempt.state.turn} moves`;
    const caught =
      attempt.state.caughtBy === 'dog'
        ? 'The police dog caught you.'
        : attempt.state.caughtBy === 'hole'
          ? 'You fell into a hole.'
          : attempt.state.caughtBy === 'mine'
            ? 'You entered an armed landmine tile.'
            : 'Security caught you.';
    const message =
      result === 'cleared'
        ? attempt.mode === 'training'
          ? 'Training clear.'
          : attempt.mode === 'raid'
            ? 'Vault cracked. Your time is on the board.'
            : 'Vault cracked. Your verified time is locked in.'
        : entry
          ? result === 'caught'
            ? `${caught} This attempt and the 10-second penalty count toward your total.`
            : 'Attempt ended. This attempt counts toward your total.'
          : result === 'caught'
            ? `${caught} Try a different route.`
            : 'Attempt ended.';
    return c.json<FinishAttemptResponse>({
      serverNow: deps.now(),
      result,
      attempt: publicAttempt(attempt),
      elapsedMs: elapsed,
      entry: entry ? entryView(entry, null) : null,
      leaderboard,
      rank,
      shareLine,
      message,
      raid: raid ? await raidCard(raid, viewer, deps.now()) : null,
      discussionUrl: entry
        ? discussionUrl(await deps.redis.get(postKeys.daily(entry.dayKey)))
        : null,
    });
  });

  router.post('/hint', async (c) => {
    const viewer = await user();
    if (!viewer) throw new CommunityError('Sign in.', 401);
    await limit(viewer.id, 'hint', 30);
    const raw = await body(c);
    if (typeof raw.attemptId !== 'string')
      throw new CommunityError('Hints need an attempt identifier.');
    const attempt = await attemptById(raw.attemptId, viewer);
    if (attempt.settled || attempt.status !== 'active')
      throw new CommunityError('This attempt has already ended.', 409);
    if (attempt.mode === 'raid') {
      const response: HintResponse = {
        hint: 'Raid hints are disabled. Trust the board.',
        hintsUsed: 0,
        penaltyMs: 0,
      };
      return c.json(response);
    }
    if (attempt.mode === 'training') {
      const response: HintResponse = {
        hint: attempt.state.hasLoot
          ? 'The exit is the green doorway. Reach it to finish training.'
          : 'The diamond glows cyan. Collect it before heading to the exit.',
        hintsUsed: 0,
        penaltyMs: 0,
      };
      return c.json(response);
    }
    const day = attempt.dayKey;
    const entryKey = k.dayEntry(day, viewer.id);
    const result = await atomic<{
      entry: StoredRaceEntry;
      hint: string | null;
    }>(deps.redis, [entryKey, k.attempt(attempt.id)], async () => {
      const entry = await entryOf(day, viewer);
      const current = await attemptById(attempt.id, viewer);
      const deadline = attemptDeadline(
        current.mode,
        current.startedAt,
        current.expiresAt
      );
      if (
        entry.openAttemptId !== current.id ||
        current.status !== 'active' ||
        (deadline !== null && deps.now() >= deadline)
      )
        throw new CommunityError('Only an active run can request a hint.', 409);
      if (entry.hints >= RACE_RULES.MAX_HINTS_PER_DAY)
        return { result: { entry, hint: null } };
      const next: StoredRaceEntry = {
        ...entry,
        hints: entry.hints + 1,
        penaltyMs: entry.penaltyMs + RACE_RULES.HINT_PENALTY_MS,
      };
      const route = shortestFromState(attemptFloor(current), current.state, 80);
      const hint = route
        ? samePoint(current.state.pos, route.firstStep)
          ? 'Wait here for one turn. +20s added.'
          : `The fastest remaining route starts by stepping ${directionLabel(current.state.pos, route.firstStep)}. +20s added.`
        : 'No safe route remains from this tile. Finish and retry. +20s added.';
      return { result: { entry: next, hint }, writes: [[entryKey, next]] };
    });
    return c.json<HintResponse>({
      hint: result.hint,
      hintsUsed: result.entry.hints,
      penaltyMs: result.entry.penaltyMs,
    });
  });

  router.post('/draft', async (c) => {
    const viewer = await user();
    if (!viewer) throw new CommunityError('Sign in.', 401);
    await limit(viewer.id, 'draft', 60);
    const raw = await body(c);
    const day = utcDay(deps.now());
    if (raw.dayKey !== day)
      throw new CommunityError('The UTC day changed. Refresh to save.', 409);
    const title = normalizeVaultTitle(raw.title);
    const parsed = parseLayout(raw.layout);
    if (!title || !parsed.ok)
      throw new CommunityError(parsed.ok ? VAULT_TITLE_HELP : parsed.message);
    const draft = { title, layout: parsed.layout, updatedAt: deps.now() };
    const builtKey = k.dayBuilt(day, viewer.id);
    await atomic(deps.redis, [builtKey], async () => {
      if (await deps.redis.get(builtKey))
        throw new CommunityError(
          'Your vault is already published for today.',
          409
        );
      return { result: null, writes: [[k.draft(day, viewer.id), draft]] };
    });
    return c.json({ ok: true, draft, message: 'Draft saved privately.' });
  });

  router.post('/vaults', async (c) => {
    const viewer = await user();
    if (!viewer) throw new CommunityError('Sign in.', 401);
    await limit(viewer.id, 'publish', 20);
    const raw = await body(c);
    const day = utcDay(deps.now());
    if (raw.dayKey !== undefined && raw.dayKey !== day)
      throw new CommunityError(
        'The UTC day changed. Open today’s builder to publish.',
        409
      );
    const title = normalizeVaultTitle(raw.title);
    const parsed = parseLayout(raw.layout);
    if (!title || !parsed.ok)
      throw new CommunityError(parsed.ok ? VAULT_TITLE_HELP : parsed.message);
    const proof = validateSolution(parsed.layout, raw.solution);
    if (!proof.ok) throw new CommunityError(proof.message);
    const bounds = validateVaultForPublish(parsed.layout);
    if (!bounds.ok || !bounds.metrics.difficulty)
      throw new CommunityError(bounds.message);
    const hash = layoutHash(parsed.layout);
    const id = `v_${day}_${viewer.id}`;
    const builtKey = k.dayBuilt(day, viewer.id);
    const hashKey = k.dayHash(day, hash);
    const vault: StoredRaidVault = {
      id,
      title,
      layout: parsed.layout,
      author: viewer,
      publishedAt: deps.now(),
      dayKey: day,
      difficulty: bounds.metrics.difficulty,
      par: bounds.metrics.par ?? proof.state.turn,
      metrics: {
        optimalSolutions: bounds.metrics.optimalSolutions,
        nearOptimalSolutions: bounds.metrics.nearOptimalSolutions,
        decoyBranches: bounds.metrics.decoyBranches,
      },
      solution: proof.actions,
      solutionRoute: proof.state.route,
      isCrew: false,
      hidden: false,
    };
    await atomic(
      deps.redis,
      [builtKey, hashKey, k.profile(viewer.id)],
      async () => {
        if (await deps.redis.get(builtKey))
          throw new CommunityError('You already published a vault today.', 409);
        if (await deps.redis.get(hashKey))
          throw new CommunityError(
            'That vault shape was already published today. Change the layout and prove a new route.',
            409
          );
        const profile =
          (await readStored<StoredProfile>(deps.redis, k.profile(viewer.id))) ??
          emptyProfile();
        return {
          result: null,
          writes: [
            [builtKey, id],
            [hashKey, viewer.id],
            [k.raidVault(id), vault],
            [k.raidCreator(viewer.username), viewer.id],
            [
              k.profile(viewer.id),
              {
                ...profile,
                published: profile.published + 1,
                xp: profile.xp + 50,
              },
            ],
          ],
          indexes: [
            [k.raidIndex, id, vault.publishedAt],
            [k.ownerVaults(viewer.id), id, vault.publishedAt],
          ],
        };
      }
    );
    const response: PublishVaultResponse = {
      vault: publishedView(vault, vault.publishedAt, 0, 0),
      message: 'Vault published for 72 hours of raids.',
      metrics: {
        par: vault.par,
        difficulty: vault.difficulty,
        optimalSolutions: vault.metrics.optimalSolutions,
        nearOptimalSolutions: vault.metrics.nearOptimalSolutions,
        decoyBranches: vault.metrics.decoyBranches,
      },
    };
    return c.json(response, 201);
  });

  router.post('/raids/:id/report', async (c) => {
    const viewer = await user();
    if (!viewer) throw new CommunityError('Sign in.', 401);
    await limit(viewer.id, 'report', 10);
    const raw = await body(c);
    const reasons = ['unsafe', 'unfair', 'broken'];
    if (typeof raw.reason !== 'string' || !reasons.includes(raw.reason))
      throw new CommunityError('Choose a report reason.');
    const reason = raw.reason;
    const id = c.req.param('id');
    if (!/^[a-zA-Z0-9_-]{3,80}$/.test(id))
      throw new CommunityError('Invalid raid vault identifier.');
    const vault = await readRaidVault(id);
    if (!vault) throw new CommunityError('This raid vault was not found.', 404);
    if (vault.author.id === viewer.id)
      throw new CommunityError('You cannot report your own vault.', 403);
    if ((await scoreOf(k.raidPlayed(viewer.id), id)) === null)
      throw new CommunityError('Play the vault before reporting it.', 403);
    const reportsKey = k.raidReports(id);
    const hiddenKey = k.raidHidden(id);
    const result = await atomic(
      deps.redis,
      [reportsKey, hiddenKey],
      async () => {
        const reports = await deps.redis.hGetAll(reportsKey);
        if (reports[viewer.id])
          throw new CommunityError('You already reported this vault.', 409);
        const count = Object.keys(reports).length + 1;
        const hidden = count >= RACE_RULES.REPORT_HIDE_THRESHOLD;
        const log: StoredModLog = {
          at: deps.now(),
          action: hidden ? 'hide' : 'report',
          vaultId: id,
          userId: viewer.id,
          reason,
        };
        const writes: Array<[string, unknown]> = [];
        if (hidden) {
          writes.push([hiddenKey, { at: deps.now(), reports: count }]);
          if (!vault.isCrew)
            writes.push([k.raidVault(id), { ...vault, hidden: true }]);
        }
        return {
          result: { hidden, count },
          increments: [[reportsKey, viewer.id, 1]],
          writes,
          indexes: [[k.modlog, JSON.stringify(log), deps.now()]],
        };
      }
    );
    return c.json<ReportVaultResponse>({
      ok: true,
      hidden: result.hidden,
      message: result.hidden
        ? 'Report recorded. This vault is now hidden pending moderation.'
        : 'Report recorded for moderator review.',
    });
  });

  router.post('/comment-result', async (c) => {
    const viewer = await user();
    if (!viewer) throw new CommunityError('Sign in.', 401);
    await limit(viewer.id, 'comment', 6);
    const raw = await body(c);
    if (typeof raw.attemptId !== 'string')
      throw new CommunityError('Comment needs an attempt identifier.');
    const attempt = await attemptById(raw.attemptId, viewer);
    if (attempt.mode !== 'race')
      throw new CommunityError('Only daily clears go on the race thread.', 409);
    if (attempt.status !== 'cleared' || !attempt.settled)
      throw new CommunityError('Clear the vault before posting a result.', 409);
    const postId = await deps.redis.get(postKeys.daily(attempt.dayKey));
    if (
      !isT3(postId) ||
      (await deps.redis.get(postKeys.dayOf(postId))) !== attempt.dayKey
    )
      throw new CommunityError(
        'There is no race thread for this result. You can copy it instead.',
        409
      );
    const entry = await entryOf(attempt.dayKey, viewer);
    if (entry.clearedAt === null || entry.clearedAt !== attempt.finishedAt)
      throw new CommunityError('This is not your ranked clear.', 409);
    const text = formatShareLine(
      entry.totalMs + entry.penaltyMs,
      entry.attempts
    );
    const key = k.resultComment(attempt.id);
    const existing = await atomic(deps.redis, [key], async () => {
      const saved = await readStored<string>(deps.redis, key);
      return saved
        ? { result: saved }
        : { result: null, writes: [[key, 'pending']] };
    });
    if (existing === 'pending')
      throw new CommunityError('Your comment is already being posted.', 409);
    if (!existing) {
      let comment: { id: string };
      try {
        comment = await deps.submitResultComment({
          id: postId,
          text,
          runAs: 'USER',
        });
      } catch {
        await deps.redis.del(key);
        throw new CommunityError(
          'Reddit did not accept the comment. You can copy the result.',
          503
        );
      }
      await deps.redis.set(key, JSON.stringify(comment.id));
    }
    return c.json<CommentResultResponse>({
      ok: true,
      message: 'Comment posted. Your run is on the thread.',
    });
  });

  router.get('/profile', async (c) => {
    const viewer = await user(false);
    if (!viewer) {
      return c.json({
        user: null,
        profile: emptyProfileView(),
        entry: null,
      });
    }
    const day = utcDay(deps.now());
    const profile = await profileOf(viewer);
    const entry = await entryOf(day, viewer);
    return c.json({
      user: viewer,
      profile: profileView(profile),
      entry: entryView(entry, null),
    });
  });

  router.post('/maintenance', async (c) =>
    c.json({ ok: false, message: 'Maintenance is internal.' }, 403)
  );

  return { router, settleExpiredAttempts };
}

const race = createRaceRouter();
export const api = race.router;

export const settleExpiredAttempts = race.settleExpiredAttempts;
