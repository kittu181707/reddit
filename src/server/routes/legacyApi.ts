import { type Context, Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type {
  CompleteRunResponse,
  CreateVaultResponse,
  HintSeenResponse,
  InitResponse,
  PlantTrapResponse,
  RaidResultResponse,
  ShareRouteResponse,
  SubscribeResponse,
} from '../../shared/api';
import {
  applyProgressEvent,
  buildLeaderboard,
  buildPublicProfile,
  defaultPlayerProfile,
  parseLeaderboardRecords,
  parsePlayerProfile,
  upsertLeaderboard,
  type LeaderboardRecord,
  type PlayerProfile,
  type ProgressEvent,
  type ProgressUpdate,
} from '../../shared/gamification';
import {
  buildHouseRaidVaults,
  generateDailyHeist,
  getUtcDayKey,
  isValidTrapPiece,
  nextUtcDayKey,
  prevUtcDayKey,
  validateCustomVault,
  validatePlantedTrapOnFloor,
} from '../../shared/daily';
import { computeHeistScore, getRankForClears } from '../../shared/engine';
import { PRESET_VAULT_TITLES } from '../../shared/motifs';
import type {
  DayStats,
  FloorConfig,
  FloorOutcome,
  Grade,
  HintKind,
  HintsSeen,
  PlantedTrap,
  Point,
  RaidVault,
  TrapReport,
} from '../../shared/types';

export type ApiContext = {
  postId?: string;
  userId?: string;
  subredditName?: string;
};

export type ApiRedis = {
  get: (key: string) => Promise<string | undefined | null>;
  set: (key: string, value: string) => Promise<unknown>;
};

export type ApiReddit = {
  getCurrentUsername: () => Promise<string | undefined>;
  submitComment: (options: {
    id: `t1_${string}` | `t3_${string}`;
    text: string;
    runAs?: 'APP' | 'USER';
  }) => Promise<{
    id: string;
    distinguish: (sticky?: boolean) => Promise<void>;
  }>;
  subscribeToCurrentSubreddit: () => Promise<void>;
};

export type ApiDeps = {
  context: ApiContext;
  reddit: ApiReddit;
  redis: ApiRedis;
};

const defaultApiDeps: ApiDeps = {
  context,
  reddit,
  redis,
};

function emptyStats(dayKey: string): DayStats {
  return {
    dayKey,
    totalRuns: 0,
    totalClears: 0,
    floor1Clears: 0,
    ventUsers: 0,
    bonusCollectors: 0,
    avgMoves: 0,
    topHotspot: null,
    topHotspotPct: 0,
  };
}

const DEFAULT_HINTS_SEEN: HintsSeen = {
  cone: false,
  laser: false,
  vent: false,
};

function isHintKind(val: unknown): val is HintKind {
  return val === 'cone' || val === 'laser' || val === 'vent';
}

function parseHintsSeen(raw: string | undefined | null): HintsSeen {
  if (!raw) return { ...DEFAULT_HINTS_SEEN };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return { ...DEFAULT_HINTS_SEEN };
    return {
      cone: parsed.cone === true,
      laser: parsed.laser === true,
      vent: parsed.vent === true,
    };
  } catch {
    return { ...DEFAULT_HINTS_SEEN };
  }
}

function parseScoreList(raw: string | undefined | null): number[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0
    );
  } catch {
    return [];
  }
}

function findDeadliestTrap(traps: PlantedTrap[]): TrapReport | null {
  let best: PlantedTrap | null = null;
  for (const t of traps) {
    if (t.attempts <= 0 || t.catches <= 0) continue;
    if (
      !best ||
      t.catches > best.catches ||
      (t.catches === best.catches &&
        t.catches / t.attempts > best.catches / best.attempts)
    ) {
      best = t;
    }
  }
  if (!best) return null;
  return {
    floorIndex: best.floorIndex,
    author: best.author,
    catches: best.catches,
    attempts: best.attempts,
  };
}

function findAuthorTrapReport(
  traps: PlantedTrap[],
  username: string
): TrapReport | null {
  if (!username || username === 'Thief') return null;
  const mine = traps.find((t) => t.author === username && t.attempts > 0);
  if (!mine) return null;
  return {
    floorIndex: mine.floorIndex,
    author: mine.author,
    catches: mine.catches,
    attempts: mine.attempts,
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

async function readJsonObject(
  c: Context
): Promise<Record<string, unknown> | null> {
  try {
    const raw: unknown = await c.req.json();
    if (!isPlainObject(raw)) {
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

function isGridInt(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 0 && val < 6;
}

function isValidPastOrTodayDayKey(val: unknown): val is string {
  if (typeof val !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    return false;
  }
  const dt = new Date(`${val}T00:00:00.000Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== val) {
    return false;
  }
  return val <= getUtcDayKey();
}

function parseFloorOutcome(raw: unknown): FloorOutcome | null {
  if (!isPlainObject(raw)) return null;
  const {
    floorIndex,
    cleared,
    moves,
    par,
    gotBonus,
    heatAdded,
    usedVent,
    waitedTurns,
    caughtAt,
  } = raw;

  if (floorIndex !== 1 && floorIndex !== 2 && floorIndex !== 3) return null;
  if (
    typeof cleared !== 'boolean' ||
    typeof gotBonus !== 'boolean' ||
    typeof usedVent !== 'boolean'
  ) {
    return null;
  }
  if (
    waitedTurns !== undefined &&
    (typeof waitedTurns !== 'number' ||
      !Number.isInteger(waitedTurns) ||
      waitedTurns < 0 ||
      waitedTurns > 200)
  ) {
    return null;
  }
  if (
    typeof moves !== 'number' ||
    !Number.isInteger(moves) ||
    moves < 0 ||
    moves > 200
  ) {
    return null;
  }
  if (
    typeof par !== 'number' ||
    !Number.isInteger(par) ||
    par < 1 ||
    par > 50
  ) {
    return null;
  }
  if (
    typeof heatAdded !== 'number' ||
    !Number.isInteger(heatAdded) ||
    heatAdded < 0 ||
    heatAdded > 20
  ) {
    return null;
  }

  let parsedCaughtAt: Point | null;
  if (caughtAt === null) {
    parsedCaughtAt = null;
  } else if (
    isPlainObject(caughtAt) &&
    isGridInt(caughtAt.x) &&
    isGridInt(caughtAt.y)
  ) {
    parsedCaughtAt = { x: caughtAt.x, y: caughtAt.y };
  } else {
    return null;
  }

  return {
    floorIndex,
    cleared,
    moves,
    par,
    gotBonus,
    heatAdded,
    usedVent,
    ...(waitedTurns !== undefined ? { waitedTurns } : {}),
    caughtAt: parsedCaughtAt,
    route: [],
  };
}

function isDayStats(val: unknown): val is DayStats {
  if (!val || typeof val !== 'object') return false;
  return (
    'dayKey' in val &&
    'totalRuns' in val &&
    'totalClears' in val &&
    'floor1Clears' in val
  );
}

function isPlantedTrap(val: unknown): val is PlantedTrap {
  if (!val || typeof val !== 'object') return false;
  return 'id' in val && 'floorIndex' in val && 'slot' in val && 'piece' in val;
}

function isRaidVault(val: unknown): val is RaidVault {
  if (!val || typeof val !== 'object') return false;
  return 'id' in val && 'titlePreset' in val && 'floor' in val;
}

function isCommentId(val: string): val is `t1_${string}` {
  return val.startsWith('t1_');
}

function isPostId(val: string): val is `t3_${string}` {
  return val.startsWith('t3_');
}

function parseHotspotMap(raw: string | undefined | null): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        result[k] = v;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function computeTopHotspot(hotspots: Record<string, number>): {
  topHotspot: Point | null;
  topHotspotPct: number;
} {
  let total = 0;
  let bestKey: string | null = null;
  let bestCount = 0;

  for (const [key, count] of Object.entries(hotspots)) {
    total += count;
    if (count > bestCount) {
      bestCount = count;
      bestKey = key;
    }
  }

  if (!bestKey || total <= 0) {
    return { topHotspot: null, topHotspotPct: 0 };
  }

  const parts = bestKey.split(',').map((n) => parseInt(n, 10));
  if (parts.length !== 2 || parts.some((n) => Number.isNaN(n))) {
    return { topHotspot: null, topHotspotPct: 0 };
  }

  return {
    topHotspot: { x: parts[0]!, y: parts[1]! },
    topHotspotPct: Math.min(100, Math.round((bestCount / total) * 100)),
  };
}

export function createApiRouter(deps: ApiDeps = defaultApiDeps): Hono {
  const router = new Hono();

  async function resolveUser(): Promise<{
    username: string;
    userKey: string | null;
  }> {
    const usernameRaw = await deps.reddit
      .getCurrentUsername()
      .catch(() => undefined);
    const cleanName =
      typeof usernameRaw === 'string' && usernameRaw.trim().length > 0
        ? usernameRaw.trim()
        : undefined;
    const username = cleanName ?? 'Thief';
    const userKey =
      deps.context.userId ??
      (cleanName && cleanName !== 'Thief' ? cleanName : null);
    return { username, userKey };
  }

  async function loadStats(dayKey: string): Promise<DayStats> {
    const raw = await deps.redis.get(`vaultline:stats:${dayKey}`);
    if (!raw) return emptyStats(dayKey);
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isDayStats(parsed)) return parsed;
    } catch {
      // fallback to empty stats
    }
    return emptyStats(dayKey);
  }

  async function loadPlantedTraps(dayKey: string): Promise<PlantedTrap[]> {
    const raw = await deps.redis.get(`vaultline:traps:${dayKey}`);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter(isPlantedTrap);
    } catch {
      // ignore malformed
    }
    return [];
  }

  async function loadCustomRaidVaults(): Promise<RaidVault[]> {
    const raw = await deps.redis.get('vaultline:raid:custom');
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter(isRaidVault);
    } catch {
      // ignore malformed
    }
    return [];
  }

  async function loadRaidQueue(): Promise<RaidVault[]> {
    const [custom, house] = await Promise.all([
      loadCustomRaidVaults(),
      Promise.resolve(buildHouseRaidVaults()),
    ]);
    return [...custom, ...house].slice(0, 3);
  }

  async function resolvePostDayKey(): Promise<string> {
    const { postId } = deps.context;
    if (!postId) return getUtcDayKey();
    try {
      const raw = await deps.redis.get(`vaultline:post:${postId}:dayKey`);
      if (raw) return raw;
    } catch {
      // fall through to live UTC day
    }
    return getUtcDayKey();
  }

  async function loadProfile(
    userKey: string | null,
    dayKey: string
  ): Promise<PlayerProfile> {
    if (!userKey) return defaultPlayerProfile(dayKey);
    try {
      const raw = await deps.redis.get(`vaultline:profile:${userKey}`);
      return parsePlayerProfile(raw, dayKey);
    } catch {
      return defaultPlayerProfile(dayKey);
    }
  }

  async function saveProfile(
    userKey: string | null,
    profile: PlayerProfile
  ): Promise<void> {
    if (!userKey) return;
    try {
      await deps.redis.set(
        `vaultline:profile:${userKey}`,
        JSON.stringify(profile)
      );
    } catch (err) {
      console.warn('Profile save failed:', err);
    }
  }

  async function loadStreak(userKey: string | null): Promise<number> {
    if (!userKey) return 0;
    try {
      const raw = await deps.redis.get(`vaultline:streak:${userKey}`);
      return parseInt(raw ?? '0', 10) || 0;
    } catch {
      return 0;
    }
  }

  async function loadLeaderboardRecords(
    dayKey: string
  ): Promise<LeaderboardRecord[]> {
    try {
      const raw = await deps.redis.get(`vaultline:leaderboard:${dayKey}`);
      return parseLeaderboardRecords(raw);
    } catch {
      return [];
    }
  }

  async function recordProgress(params: {
    userKey: string | null;
    dayKey: string;
    streak: number;
    event: ProgressEvent;
  }): Promise<ProgressUpdate> {
    const profile = await loadProfile(params.userKey, params.dayKey);
    const { profile: nextProfile, reward } = applyProgressEvent(
      profile,
      params.event
    );
    await saveProfile(params.userKey, nextProfile);
    return {
      profile: buildPublicProfile(nextProfile, params.streak),
      reward,
    };
  }

  async function recordLeaderboard(params: {
    userKey: string | null;
    username: string;
    dayKey: string;
    score: number;
    grade: Grade;
    moves: number;
  }) {
    const records = await loadLeaderboardRecords(params.dayKey);
    const record: LeaderboardRecord = {
      username: params.username,
      userKey: params.userKey ?? 'local',
      score: params.score,
      grade: params.grade,
      moves: params.moves,
      dayKey: params.dayKey,
    };
    const nextRecords = upsertLeaderboard(records, record, 20);
    if (params.userKey) {
      try {
        await deps.redis.set(
          `vaultline:leaderboard:${params.dayKey}`,
          JSON.stringify(nextRecords)
        );
      } catch (err) {
        console.warn('Leaderboard save failed:', err);
      }
    }
    return buildLeaderboard(nextRecords, params.userKey);
  }

  router.get('/init', async (c) => {
    const { postId } = deps.context;
    if (!postId) {
      return c.json({ status: 'error', message: 'postId missing' }, 400);
    }

    const [{ username, userKey }, postDayKey] = await Promise.all([
      resolveUser(),
      deps.redis.get(`vaultline:post:${postId}:dayKey`),
    ]);

    const dayKey = postDayKey ?? getUtcDayKey();
    const yesterdayKey = prevUtcDayKey(dayKey);
    const tomorrowKey = nextUtcDayKey(getUtcDayKey());

    const [
      traps,
      prevTraps,
      stats,
      raidQueue,
      streakRaw,
      clearsRaw,
      hintsRaw,
      plantedTomorrowRaw,
      profile,
      leaderboardRecords,
    ] = await Promise.all([
      loadPlantedTraps(dayKey),
      loadPlantedTraps(yesterdayKey),
      loadStats(dayKey),
      loadRaidQueue(),
      userKey
        ? deps.redis.get(`vaultline:streak:${userKey}`)
        : Promise.resolve(null),
      userKey
        ? deps.redis.get(`vaultline:clears:${userKey}`)
        : Promise.resolve(null),
      userKey
        ? deps.redis.get(`vaultline:hints:${userKey}`)
        : Promise.resolve(null),
      userKey
        ? deps.redis.get(`vaultline:planted:${tomorrowKey}:${userKey}`)
        : Promise.resolve(null),
      loadProfile(userKey, dayKey),
      loadLeaderboardRecords(dayKey),
    ]);

    const heist = generateDailyHeist(dayKey, traps);
    const streak = streakRaw ? parseInt(streakRaw, 10) || 0 : 0;
    const cumulativeClears = clearsRaw ? parseInt(clearsRaw, 10) || 0 : 0;
    const rank = getRankForClears(cumulativeClears);
    const hintsSeen = parseHintsSeen(hintsRaw);
    const yourTrapReport =
      findAuthorTrapReport(traps, username) ??
      findAuthorTrapReport(prevTraps, username);
    const deadliestYesterdayTrap = findDeadliestTrap(prevTraps);
    const leaderboard = buildLeaderboard(leaderboardRecords, userKey);

    return c.json<InitResponse>({
      type: 'init',
      postId,
      username,
      tomorrowDayKey: tomorrowKey,
      heist,
      stats,
      raidQueue,
      streak,
      cumulativeClears,
      rank,
      hintsSeen,
      plantedTomorrow: Boolean(plantedTomorrowRaw),
      yourTrapReport,
      deadliestYesterdayTrap,
      profile: buildPublicProfile(profile, streak),
      leaderboard,
    });
  });

  router.post('/complete-run', async (c) => {
    const body = await readJsonObject(c);
    if (!body) {
      return c.json({ ok: false, message: 'Invalid JSON payload.' }, 400);
    }
    if (!isValidPastOrTodayDayKey(body.dayKey)) {
      return c.json({ ok: false, message: 'Invalid or future dayKey.' }, 400);
    }
    if (
      !Array.isArray(body.outcomes) ||
      body.outcomes.length < 1 ||
      body.outcomes.length > 3
    ) {
      return c.json({ ok: false, message: 'Invalid outcomes array.' }, 400);
    }
    const outcomes: FloorOutcome[] = [];
    for (const rawOutcome of body.outcomes) {
      const parsed = parseFloorOutcome(rawOutcome);
      if (!parsed) {
        return c.json({ ok: false, message: 'Invalid outcome entry.' }, 400);
      }
      outcomes.push(parsed);
    }

    const { username, userKey } = await resolveUser();
    const dayKey = body.dayKey;

    const [stats, traps] = await Promise.all([
      loadStats(dayKey),
      loadPlantedTraps(dayKey),
    ]);
    const heist = generateDailyHeist(dayKey, traps);

    const clearedCount = outcomes.filter((o) => o.cleared).length;
    const escaped =
      outcomes.length > 0 && outcomes[outcomes.length - 1]!.cleared;
    const anyVent = outcomes.some((o) => o.usedVent);
    const anyBonus = outcomes.some((o) => o.gotBonus);
    const f1Cleared = outcomes.some((o) => o.floorIndex === 1 && o.cleared);

    const prevTotalMoves = stats.avgMoves * stats.totalClears;
    const { grade, score, totalMoves } = computeHeistScore(
      outcomes,
      heist.modifier.id
    );

    const nextRuns = stats.totalRuns + 1;
    const nextClears = stats.totalClears + (clearedCount > 0 ? 1 : 0);

    // Update crowd hotspot map in Redis
    const caughtPoints = outcomes
      .map((o) => o.caughtAt)
      .filter((pt): pt is Point => pt !== null);

    let topHotspot: Point | null = stats.topHotspot;
    let topHotspotPct = stats.topHotspotPct;

    if (caughtPoints.length > 0) {
      const hotspotsKey = `vaultline:hotspots:${dayKey}`;
      const hotspots = parseHotspotMap(await deps.redis.get(hotspotsKey));
      for (const pt of caughtPoints) {
        const key = `${pt.x},${pt.y}`;
        hotspots[key] = (hotspots[key] ?? 0) + 1;
      }
      await deps.redis.set(hotspotsKey, JSON.stringify(hotspots));
      const computed = computeTopHotspot(hotspots);
      if (computed.topHotspot) {
        topHotspot = computed.topHotspot;
        topHotspotPct = computed.topHotspotPct;
      }
    }

    // Update planted trap telemetry on Floors 2 & 3
    if (traps.length > 0) {
      let trapsUpdated = false;
      for (const o of outcomes) {
        if (o.floorIndex !== 2 && o.floorIndex !== 3) continue;
        for (const trap of traps) {
          if (trap.floorIndex === o.floorIndex) {
            trap.attempts += 1;
            if (!o.cleared && o.caughtAt !== null) {
              trap.catches += 1;
            }
            trapsUpdated = true;
          }
        }
      }
      if (trapsUpdated) {
        await deps.redis.set(`vaultline:traps:${dayKey}`, JSON.stringify(traps));
      }
    }

    const nextStats: DayStats = {
      dayKey,
      totalRuns: nextRuns,
      totalClears: nextClears,
      floor1Clears: stats.floor1Clears + (f1Cleared ? 1 : 0),
      ventUsers: stats.ventUsers + (anyVent ? 1 : 0),
      bonusCollectors: stats.bonusCollectors + (anyBonus ? 1 : 0),
      avgMoves:
        clearedCount > 0
          ? Math.round((prevTotalMoves + totalMoves) / Math.max(1, nextClears))
          : stats.avgMoves,
      topHotspot,
      topHotspotPct,
    };

    const scoresKey = `vaultline:scores:${dayKey}`;
    const existingScores = parseScoreList(await deps.redis.get(scoresKey));
    const beatPct: number | null =
      nextRuns >= 5 && existingScores.length >= 4 && clearedCount > 0
        ? Math.round(
            (existingScores.filter((s) => s < score).length /
              existingScores.length) *
              100
          )
        : null;
    const updatedScores = [...existingScores, score].slice(-500);

    await Promise.all([
      deps.redis.set(`vaultline:stats:${dayKey}`, JSON.stringify(nextStats)),
      deps.redis.set(scoresKey, JSON.stringify(updatedScores)),
    ]);

    let streak = 0;
    let cumulativeClears = 0;
    if (userKey) {
      const [streakRaw, lastDayKey, clearsRaw, clearedTodayRaw] =
        await Promise.all([
          deps.redis.get(`vaultline:streak:${userKey}`),
          deps.redis.get(`vaultline:lastday:${userKey}`),
          deps.redis.get(`vaultline:clears:${userKey}`),
          deps.redis.get(`vaultline:clearedDay:${dayKey}:${userKey}`),
        ]);
      streak = parseInt(streakRaw ?? '0', 10) || 0;
      cumulativeClears = parseInt(clearsRaw ?? '0', 10) || 0;
      if (clearedCount > 0) {
        const writes: Promise<unknown>[] = [];
        const expectedPrev = prevUtcDayKey(dayKey);
        if (lastDayKey === expectedPrev) {
          streak += 1;
          writes.push(
            deps.redis.set(`vaultline:streak:${userKey}`, String(streak)),
            deps.redis.set(`vaultline:lastday:${userKey}`, dayKey)
          );
        } else if (!lastDayKey || dayKey > lastDayKey) {
          streak = 1;
          writes.push(
            deps.redis.set(`vaultline:streak:${userKey}`, String(streak)),
            deps.redis.set(`vaultline:lastday:${userKey}`, dayKey)
          );
        }
        if (!clearedTodayRaw) {
          cumulativeClears += 1;
          writes.push(
            deps.redis.set(
              `vaultline:clears:${userKey}`,
              String(cumulativeClears)
            ),
            deps.redis.set(`vaultline:clearedDay:${dayKey}:${userKey}`, '1')
          );
        }
        if (writes.length > 0) {
          await Promise.all(writes);
        }
      }
    }

    const rank = getRankForClears(cumulativeClears);

    const progress = await recordProgress({
      userKey,
      dayKey,
      streak,
      event: {
        type: 'run',
        dayKey,
        outcomes,
        grade,
        streak,
        score,
        moves: totalMoves,
      },
    });

    const leaderboard = escaped
      ? await recordLeaderboard({
          userKey,
          username,
          dayKey,
          score,
          grade,
          moves: totalMoves,
        })
      : buildLeaderboard(await loadLeaderboardRecords(dayKey), userKey);

    return c.json<CompleteRunResponse>({
      type: 'complete-run',
      stats: nextStats,
      grade,
      score,
      beatPct,
      streak,
      cumulativeClears,
      rank,
      escaped,
      profile: progress.profile,
      reward: progress.reward,
      leaderboard,
    });
  });

  router.post('/hint-seen', async (c) => {
    const body = await readJsonObject(c);
    if (!body || !isHintKind(body.hint)) {
      return c.json<HintSeenResponse>(
        { ok: false, hintsSeen: { ...DEFAULT_HINTS_SEEN } },
        400
      );
    }
    const { userKey } = await resolveUser();
    const hintsKey = userKey ? `vaultline:hints:${userKey}` : null;
    const current = hintsKey
      ? parseHintsSeen(await deps.redis.get(hintsKey))
      : { ...DEFAULT_HINTS_SEEN };
    const updated: HintsSeen = { ...current, [body.hint]: true };
    if (hintsKey) {
      await deps.redis.set(hintsKey, JSON.stringify(updated));
    }
    return c.json<HintSeenResponse>({ ok: true, hintsSeen: updated });
  });

  router.post('/plant-trap', async (c) => {
    const body = await readJsonObject(c);
    if (!body) {
      return c.json<PlantTrapResponse>(
        { ok: false, message: 'Invalid JSON payload.' },
        400
      );
    }
    if (body.floorIndex !== 2 && body.floorIndex !== 3) {
      return c.json<PlantTrapResponse>(
        { ok: false, message: 'Invalid floor selection.' },
        400
      );
    }
    if (!isValidTrapPiece(body.piece)) {
      return c.json<PlantTrapResponse>(
        { ok: false, message: 'Invalid trap piece.' },
        400
      );
    }
    if (
      !isPlainObject(body.slot) ||
      !isGridInt(body.slot.x) ||
      !isGridInt(body.slot.y)
    ) {
      return c.json<PlantTrapResponse>(
        { ok: false, message: 'Invalid blueprint slot.' },
        400
      );
    }
    if (
      body.targetDayKey !== undefined &&
      typeof body.targetDayKey !== 'string'
    ) {
      return c.json<PlantTrapResponse>(
        { ok: false, message: 'Invalid targetDayKey.' },
        400
      );
    }

    const floorIndex = body.floorIndex;
    const piece = body.piece;
    const slot: Point = { x: body.slot.x, y: body.slot.y };

    const { username, userKey } = await resolveUser();
    const postDayKey = await resolvePostDayKey();
    const tomorrowKey = nextUtcDayKey(getUtcDayKey());

    if (
      typeof body.targetDayKey === 'string' &&
      body.targetDayKey !== tomorrowKey
    ) {
      return c.json<PlantTrapResponse>(
        {
          ok: false,
          message:
            "Daily blueprint rolled over at UTC midnight; reload for tomorrow's blueprint.",
        },
        400
      );
    }

    const tomorrowHeist = generateDailyHeist(tomorrowKey);
    const targetFloor = tomorrowHeist.floors[floorIndex - 1];
    if (!targetFloor) {
      return c.json<PlantTrapResponse>(
        { ok: false, message: 'Invalid floor selection.' },
        400
      );
    }

    const check = validatePlantedTrapOnFloor(
      targetFloor,
      slot,
      piece,
      tomorrowHeist.modifier.id
    );
    if (!check.valid) {
      return c.json<PlantTrapResponse>({
        ok: false,
        message: check.reason ?? 'Trap invalid.',
      });
    }

    const existing = await loadPlantedTraps(tomorrowKey);
    const filtered = existing.filter((t) => t.floorIndex !== floorIndex);
    const newTrap: PlantedTrap = {
      id: `trap_${Date.now()}`,
      dayKey: tomorrowKey,
      floorIndex,
      slot,
      piece,
      author: username,
      catches: 0,
      attempts: 0,
    };
    const updated = [newTrap, ...filtered].slice(0, 6);

    const writes: Promise<unknown>[] = [
      deps.redis.set(`vaultline:traps:${tomorrowKey}`, JSON.stringify(updated)),
    ];
    if (userKey) {
      writes.push(
        deps.redis.set(`vaultline:planted:${tomorrowKey}:${userKey}`, '1')
      );
    }
    await Promise.all(writes);

    const progress = await recordProgress({
      userKey,
      dayKey: postDayKey,
      streak: await loadStreak(userKey),
      event: { type: 'plant_trap', dayKey: postDayKey },
    });

    return c.json<PlantTrapResponse>({
      ok: true,
      message: `Trap armed for tomorrow's Floor ${floorIndex} (verified par ${check.par}).`,
      ...(check.par !== undefined ? { par: check.par } : {}),
      progress,
    });
  });

  router.post('/raid-result', async (c) => {
    const body = await readJsonObject(c);
    if (!body) {
      return c.json({ ok: false, message: 'Invalid JSON payload.' }, 400);
    }
    if (
      typeof body.vaultId !== 'string' ||
      body.vaultId.length === 0 ||
      body.vaultId.length > 64 ||
      typeof body.cleared !== 'boolean'
    ) {
      return c.json({ ok: false, message: 'Invalid raid result payload.' }, 400);
    }
    const vaultId = body.vaultId;
    const cleared = body.cleared;
    const { userKey } = await resolveUser();
    const dayKey = await resolvePostDayKey();

    const list = await loadCustomRaidVaults();
    const idx = list.findIndex((v) => v.id === vaultId);
    if (idx >= 0 && list[idx]) {
      list[idx]!.attempts += 1;
      if (cleared) list[idx]!.clears += 1;
      await deps.redis.set('vaultline:raid:custom', JSON.stringify(list));
    } else if (!buildHouseRaidVaults().some((v) => v.id === vaultId)) {
      return c.json<RaidResultResponse>(
        { ok: false, message: 'Unknown raid vault.' },
        400
      );
    }

    const progress = await recordProgress({
      userKey,
      dayKey,
      streak: await loadStreak(userKey),
      event: { type: 'raid_vault', dayKey, cleared },
    });

    return c.json<RaidResultResponse>({ ok: true, progress });
  });

  router.post('/create-vault', async (c) => {
    const body = await readJsonObject(c);
    if (!body) {
      return c.json<CreateVaultResponse>(
        { ok: false, message: 'Invalid JSON payload.' },
        400
      );
    }
    const { username, userKey } = await resolveUser();

    const allowedTitle =
      typeof body.titlePreset === 'string'
        ? PRESET_VAULT_TITLES.find((t) => t === body.titlePreset)
        : undefined;
    if (!allowedTitle) {
      return c.json<CreateVaultResponse>(
        {
          ok: false,
          message: 'Choose one of the preset vault titles.',
        },
        400
      );
    }

    if (!isPlainObject(body.floor)) {
      return c.json<CreateVaultResponse>(
        {
          ok: false,
          message: 'Invalid vault payload.',
        },
        400
      );
    }

    const rawFloor = body.floor as unknown as FloorConfig;
    const check = validateCustomVault(rawFloor);
    if (!check.valid || !check.solved) {
      return c.json<CreateVaultResponse>(
        {
          ok: false,
          message: check.reason ?? 'Vault failed solvability check.',
        },
        400
      );
    }

    const verifiedFloor: FloorConfig = {
      size: 6,
      motifId: 'custom',
      floorIndex: 2,
      title: allowedTitle,
      hint: 'Community-authored vault.',
      start: { x: rawFloor.start.x, y: rawFloor.start.y },
      exit: { x: rawFloor.exit.x, y: rawFloor.exit.y },
      loot: { x: rawFloor.loot.x, y: rawFloor.loot.y },
      bonus: rawFloor.bonus
        ? { x: rawFloor.bonus.x, y: rawFloor.bonus.y }
        : null,
      walls: rawFloor.walls.map((w) => ({ x: w.x, y: w.y })),
      vents: rawFloor.vents.map((v) => ({
        a: { x: v.a.x, y: v.a.y },
        b: { x: v.b.x, y: v.b.y },
      })),
      lasers: rawFloor.lasers.map((l) => ({
        x: l.x,
        y: l.y,
        period: l.period,
        onSteps: [...l.onSteps],
      })),
      guards: rawFloor.guards.map((g, idx) => ({
        id: `g_${idx + 1}`,
        range: g.range,
        frames: g.frames.map((f) => ({ x: f.x, y: f.y, dir: f.dir })),
      })),
      par: check.solved.minMoves ?? 10,
      minMovesWithBonus: check.solved.minMovesWithBonus,
      distinctRoutes: check.solved.distinctRoutes,
      plantSlots: [],
      houseGhost: check.solved.bestRoute.map((p) => ({ x: p.x, y: p.y })),
    };

    const vault: RaidVault = {
      id: `vault_${Date.now()}`,
      titlePreset: allowedTitle,
      author: username,
      isHouse: false,
      floor: verifiedFloor,
      clears: 1,
      attempts: 1,
    };

    const existing = await loadCustomRaidVaults();
    const next = [vault, ...existing].slice(0, 12);
    await deps.redis.set('vaultline:raid:custom', JSON.stringify(next));

    const dayKey = await resolvePostDayKey();
    const progress = await recordProgress({
      userKey,
      dayKey,
      streak: await loadStreak(userKey),
      event: { type: 'publish_vault', dayKey },
    });

    return c.json<CreateVaultResponse>({
      ok: true,
      message: `Vault "${allowedTitle}" verified (Par ${verifiedFloor.par}) and added to Raid Queue!`,
      vault,
      progress,
    });
  });

  router.post('/subscribe', async (c) => {
    try {
      await deps.reddit.subscribeToCurrentSubreddit();
      return c.json<SubscribeResponse>(
        {
          ok: true,
          subscribed: true,
          message: 'Subscribed to this community for daily Vaultline cases!',
        },
        200
      );
    } catch (err) {
      console.warn('Subscribe failed:', err);
      return c.json<SubscribeResponse>(
        {
          ok: false,
          subscribed: false,
          message: 'Could not subscribe automatically. Use the community Join button above.',
        },
        200
      );
    }
  });

  router.post('/share-route', async (c) => {
    const { postId } = deps.context;
    if (!postId) {
      return c.json<ShareRouteResponse>({
        ok: false,
        message: 'Missing post context.',
      });
    }

    const body = await readJsonObject(c);
    if (!body) {
      return c.json<ShareRouteResponse>(
        { ok: false, message: 'Invalid JSON payload.' },
        400
      );
    }
    const glyph = typeof body.glyph === 'string' ? body.glyph.trim() : '';
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    const urlPattern = /https?:\/\/|www\./i;

    if (
      !glyph.startsWith('VAULTLINE #') ||
      glyph.length > 80 ||
      note.length > 80 ||
      urlPattern.test(glyph) ||
      urlPattern.test(note)
    ) {
      return c.json<ShareRouteResponse>(
        {
          ok: false,
          message: 'Invalid share payload.',
        },
        400
      );
    }

    const text = note ? `${glyph}\n\n${note}` : glyph;

    try {
      let pinnedId = await deps.redis.get(`vaultline:pinned:${postId}`);
      if (!pinnedId || !isCommentId(pinnedId)) {
        const targetPostId = isPostId(postId)
          ? postId
          : (`t3_${postId}` as `t3_${string}`);
        const root = await deps.reddit.submitComment({
          id: targetPostId,
          text: '**Vaultline Daily Debrief** — Reply here with your route glyph and strategy!',
        });
        pinnedId = root.id;
        await deps.redis.set(`vaultline:pinned:${postId}`, pinnedId);
        try {
          await root.distinguish(true);
        } catch {
          // ignore if non-mod
        }
      }

      if (isCommentId(pinnedId)) {
        await deps.reddit.submitComment({
          id: pinnedId,
          text,
          runAs: 'USER',
        });
      }

      return c.json<ShareRouteResponse>({
        ok: true,
        message: 'Route shared to the pinned debrief thread!',
      });
    } catch (err) {
      console.warn('Share route comment failed:', err);
      return c.json<ShareRouteResponse>({
        ok: false,
        message:
          'Could not post comment directly; glyph copied for manual paste.',
      });
    }
  });

  return router;
}

// Retained for regression tests only. This router is not mounted in production.
