import type { PlayState } from '../shared/engine';
import { createInitialPlayState, stepFloor } from '../shared/engine';
import {
  allowedTitle,
  asFloor,
  parseLayout,
  validateSolution,
  type VaultLayout,
} from '../shared/layout';
import {
  RACE_RULES,
  attemptDeadline,
  formatRaceTime,
  generateDailyVault,
  trainingVault,
  validateVaultForPublish,
  type RaceVault,
} from '../shared/race';
import type {
  AttemptView,
  BeginAttemptResponse,
  BuilderView,
  DailyVaultView,
  FinishAttemptResponse,
  InitResponse,
  LeaderboardView,
  MoveAttemptResponse,
  ProfileView,
  PublishVaultResponse,
  RaidCard,
  RaidVaultView,
  ReportVaultResponse,
} from '../shared/raceApi';
import type { Point } from '../shared/types';

const STORAGE_KEY = 'vaultline-static-demo-v2';
const DEMO_USER = { id: 'demo_player', username: 'demo_player' };
const CREW_AUTHOR = { id: 'crew_vaultline', username: 'VaultlineCrew' };

type DemoEntry = {
  dayKey: string;
  totalMs: number;
  penaltyMs: number;
  attempts: number;
  caught: number;
  hints: number;
  clearedAt: number | null;
  clearMoves: number | null;
  openAttemptId: string | null;
};

type DemoAttempt = {
  id: string;
  mode: 'race' | 'training' | 'raid';
  vaultId: string;
  dayKey: string;
  startedAt: number;
  status: 'active' | 'cleared' | 'caught' | 'abandoned';
  state: PlayState;
  actions: Point[];
  vaultLayout: VaultLayout;
  layoutTitle: string;
  firstStep: Point | null;
  settled: boolean;
};

type DemoVault = {
  id: string;
  title: string;
  layout: VaultLayout;
  author: { id: string; username: string };
  publishedAt: number;
  dayKey: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Brutal';
  par: number;
  solution: Point[];
  isCrew: boolean;
  hidden: boolean;
  plays: number;
  clears: number;
  times: Record<string, number>;
};

type DemoStore = {
  version: 2;
  entries: Record<string, DemoEntry>;
  attempts: Record<string, DemoAttempt>;
  profile: {
    xp: number;
    streak: number;
    clearedDays: number;
    trainingDone: boolean;
    published: number;
    raidsCleared: number;
    lastClearDay: string | null;
    bestMs: number | null;
  };
  drafts: Record<
    string,
    { title: string; layout: VaultLayout; updatedAt: number }
  >;
  published: Record<string, string>;
  vaults: Record<string, DemoVault>;
  played: Record<string, number>;
  reports: Record<string, string[]>;
};

type ApiResult = { status: number; body: unknown };

class DemoError extends Error {
  public status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

let installed = false;
let demoStore: DemoStore | null = null;
const dailyCache = new Map<string, RaceVault>();

function utcDay(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

function freshStore(): DemoStore {
  return {
    version: 2,
    entries: {},
    attempts: {},
    profile: {
      xp: 0,
      streak: 0,
      clearedDays: 0,
      trainingDone: false,
      published: 0,
      raidsCleared: 0,
      lastClearDay: null,
      bestMs: null,
    },
    drafts: {},
    published: {},
    vaults: {},
    played: {},
    reports: {},
  };
}

function isDemoStore(value: unknown): value is DemoStore {
  return (
    value !== null &&
    typeof value === 'object' &&
    'version' in value &&
    value.version === 2 &&
    'entries' in value &&
    'attempts' in value &&
    'profile' in value &&
    'drafts' in value &&
    'published' in value &&
    'vaults' in value &&
    'played' in value &&
    'reports' in value
  );
}

function loadStore(): DemoStore {
  if (demoStore) return demoStore;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isDemoStore(parsed)) {
        demoStore = parsed;
        return demoStore;
      }
    }
  } catch {
    // Corrupt or blocked storage starts a clean local session.
  }
  demoStore = freshStore();
  return demoStore;
}

function save(store: DemoStore) {
  demoStore = store;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // The demo still works for this page load without storage.
  }
}

function dailyVault(dayKey: string): RaceVault {
  const cached = dailyCache.get(dayKey);
  if (cached) return cached;
  const generated =
    generateDailyVault(dayKey) ??
    generateDailyVault(dayKey, 1) ??
    trainingVault().race;
  dailyCache.set(dayKey, generated);
  return generated;
}

function crewVault(): DemoVault | null {
  const generated = generateDailyVault('2026-11-11', 3);
  if (!generated || !generated.metrics.difficulty) return null;
  return {
    id: 'crew_01',
    title: generated.title,
    layout: generated.layout,
    author: CREW_AUTHOR,
    publishedAt: Date.parse('2026-12-08T00:00:00Z'),
    dayKey: 'crew',
    difficulty: generated.metrics.difficulty,
    par: generated.metrics.par ?? 0,
    solution: generated.metrics.bestInputs,
    isCrew: true,
    hidden: false,
    plays: 0,
    clears: 0,
    times: {},
  };
}

function emptyEntry(dayKey: string): DemoEntry {
  return {
    dayKey,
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

function entryFor(store: DemoStore, dayKey: string): DemoEntry {
  const existing = store.entries[dayKey];
  if (existing) return existing;
  const created = emptyEntry(dayKey);
  store.entries[dayKey] = created;
  return created;
}

function profileView(store: DemoStore): ProfileView {
  const xp = store.profile.xp;
  return {
    xp,
    streak: store.profile.streak,
    bestMs: store.profile.bestMs,
    clearedDays: store.profile.clearedDays,
    rankTitle:
      xp >= 2500
        ? 'Phantom'
        : xp >= 1000
          ? 'Cat Burglar'
          : xp >= 300
            ? 'Lockpick'
            : 'Rookie',
    trainingDone: store.profile.trainingDone,
    published: store.profile.published,
    raidsCleared: store.profile.raidsCleared,
  };
}

function attemptView(attempt: DemoAttempt): AttemptView {
  return {
    id: attempt.id,
    mode: attempt.mode,
    vaultId: attempt.vaultId,
    startedAt: attempt.startedAt,
    expiresAt: attemptDeadline(attempt.mode, attempt.startedAt),
    firstStep: attempt.firstStep,
    status: attempt.status,
    state: attempt.state,
    actions: attempt.actions,
  };
}

function dailyView(dayKey: string): DailyVaultView {
  const vault = dailyVault(dayKey);
  return {
    dayKey,
    caseNumber: vault.caseNumber,
    title: vault.title,
    difficulty: vault.metrics.difficulty ?? 'Hard',
    par: vault.metrics.par ?? 0,
    layout: vault.layout,
  };
}

function trainingView(): DailyVaultView {
  const training = trainingVault();
  return {
    dayKey: 'training',
    caseNumber: 0,
    title: 'Practice Vault',
    difficulty: training.race.metrics.difficulty ?? 'Easy',
    par: training.race.metrics.par ?? 0,
    layout: training.race.layout,
  };
}

function leaderboard(store: DemoStore, dayKey: string): LeaderboardView {
  const entry = entryFor(store, dayKey);
  const cleared = entry.clearedAt !== null;
  const row =
    cleared && entry.clearedAt !== null
      ? {
          rank: 1,
          userId: DEMO_USER.id,
          username: DEMO_USER.username,
          totalMs: entry.totalMs,
          penaltyMs: entry.penaltyMs,
          attempts: entry.attempts,
          moves: entry.clearMoves ?? 0,
          clearedAt: entry.clearedAt,
          isYou: true,
        }
      : null;
  return {
    dayKey,
    rows: [],
    you: row,
    plays: null,
    clears: null,
    crowdVisible: false,
  };
}

function raidCard(vault: DemoVault, played: boolean): RaidCard {
  const times = Object.entries(vault.times).sort((a, b) => a[1] - b[1]);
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
    plays: vault.plays,
    clears: vault.clears,
    top3: times.slice(0, 3).map(([username, timeMs], index) => ({
      rank: index + 1,
      username,
      timeMs,
    })),
    isOwn: vault.author.id === DEMO_USER.id,
    played,
  };
}

function builderView(store: DemoStore, dayKey: string): BuilderView {
  const publishedId = store.published[dayKey];
  const published = publishedId ? store.vaults[publishedId] : null;
  return {
    unlocked: store.profile.trainingDone || store.profile.clearedDays > 0,
    canPublishToday:
      (store.profile.trainingDone || store.profile.clearedDays > 0) &&
      !published,
    draft: store.drafts[dayKey] ?? null,
    published: published
      ? {
          id: published.id,
          title: published.title,
          author: published.author,
          publishedAt: published.publishedAt,
          difficulty: published.difficulty,
          par: published.par,
          expiresAt: published.isCrew
            ? 0
            : published.publishedAt + RACE_RULES.VAULT_LIFETIME_MS,
          plays: published.plays,
          clears: published.clears,
          isCrew: published.isCrew,
        }
      : null,
  };
}

function initResponse(store: DemoStore): InitResponse {
  const dayKey = utcDay();
  const entry = entryFor(store, dayKey);
  const open = entry.openAttemptId ? store.attempts[entry.openAttemptId] : null;
  const crew = crewVault();
  return {
    type: 'vaultline-init',
    serverNow: Date.now(),
    dayKey,
    vault: dailyView(dayKey),
    user: DEMO_USER,
    entry: {
      totalMs: entry.totalMs,
      penaltyMs: entry.penaltyMs,
      attempts: entry.attempts,
      caught: entry.caught,
      hints: entry.hints,
      clearedAt: entry.clearedAt,
      clearMoves: entry.clearMoves,
      openAttempt: open && !open.settled ? attemptView(open) : null,
    },
    leaderboard: leaderboard(store, dayKey),
    builder: builderView(store, dayKey),
    trainingDone: store.profile.trainingDone,
    profile: profileView(store),
    raids: crew ? [raidCard(crew, Boolean(store.played[crew.id]))] : [],
    vaultOfTheDay: null,
    payoff:
      entry.clearedAt !== null
        ? 'Your run is verified for today. The board resets at 00:00 UTC.'
        : 'No verified cracks yet. Be the first.',
    discussionUrl: null,
  };
}

function begin(
  store: DemoStore,
  mode: string,
  vaultId?: string
): BeginAttemptResponse {
  const dayKey = utcDay();
  if (mode === 'race') {
    const entry = entryFor(store, dayKey);
    if (entry.clearedAt !== null)
      throw new DemoError('You already cracked today’s vault.', 409);
    if (entry.attempts >= RACE_RULES.MAX_ATTEMPTS_PER_DAY)
      throw new DemoError('You have used all 30 attempts for today.', 409);
    if (entry.openAttemptId) {
      const open = store.attempts[entry.openAttemptId];
      if (open && !open.settled) {
        return {
          serverNow: Date.now(),
          attempt: attemptView(open),
          vault: dailyView(dayKey),
          entry: initResponse(store).entry,
        };
      }
    }
    const vault = dailyVault(dayKey);
    const attempt: DemoAttempt = {
      id: `a_demo_${Date.now()}`,
      mode: 'race',
      vaultId: `day_${dayKey}`,
      dayKey,
      startedAt: Date.now(),
      status: 'active',
      state: createInitialPlayState(asFloor(vault.layout)),
      actions: [],
      vaultLayout: vault.layout,
      layoutTitle: vault.title,
      firstStep: null,
      settled: false,
    };
    store.attempts[attempt.id] = attempt;
    entry.openAttemptId = attempt.id;
    save(store);
    return {
      serverNow: Date.now(),
      attempt: attemptView(attempt),
      vault: dailyView(dayKey),
      entry: initResponse(store).entry,
    };
  }
  if (mode === 'training') {
    if (store.profile.trainingDone)
      throw new DemoError('Training is already complete.', 409);
    const training = trainingVault();
    const attempt: DemoAttempt = {
      id: `a_demo_${Date.now()}`,
      mode: 'training',
      vaultId: 'training',
      dayKey: 'training',
      startedAt: Date.now(),
      status: 'active',
      state: createInitialPlayState(asFloor(training.race.layout)),
      actions: [],
      vaultLayout: training.race.layout,
      layoutTitle: 'Practice Vault',
      firstStep: training.training.firstStep,
      settled: false,
    };
    store.attempts[attempt.id] = attempt;
    save(store);
    return {
      serverNow: Date.now(),
      attempt: attemptView(attempt),
      vault: trainingView(),
      entry: null,
    };
  }
  if (mode === 'raid') {
    const crew = crewVault();
    const target =
      crew && crew.id === vaultId ? crew : store.vaults[vaultId ?? ''];
    if (!target) throw new DemoError('This raid vault was not found.', 404);
    if (target.author.id === DEMO_USER.id)
      throw new DemoError('You cannot raid your own vault.', 403);
    const attempt: DemoAttempt = {
      id: `a_demo_${Date.now()}`,
      mode: 'raid',
      vaultId: target.id,
      dayKey: target.dayKey,
      startedAt: Date.now(),
      status: 'active',
      state: createInitialPlayState(asFloor(target.layout)),
      actions: [],
      vaultLayout: target.layout,
      layoutTitle: target.title,
      firstStep: null,
      settled: false,
    };
    store.attempts[attempt.id] = attempt;
    store.played[target.id] = (store.played[target.id] ?? 0) + 1;
    target.plays += 1;
    save(store);
    const view: RaidVaultView = {
      ...raidCard(target, Boolean(store.played[target.id])),
      layout: target.layout,
    };
    return {
      serverNow: Date.now(),
      attempt: attemptView(attempt),
      vault: view,
      entry: null,
    };
  }
  throw new DemoError('Choose a race, training or raid attempt.');
}

function move(
  store: DemoStore,
  id: string,
  target: Point
): MoveAttemptResponse {
  const attempt = store.attempts[id];
  if (!attempt) throw new DemoError('That attempt was not found.', 404);
  if (attempt.settled || attempt.status !== 'active')
    throw new DemoError('This attempt has already ended.', 409);
  if (
    attempt.mode === 'training' &&
    attempt.actions.length === 0 &&
    attempt.firstStep &&
    (target.x !== attempt.firstStep.x || target.y !== attempt.firstStep.y)
  )
    throw new DemoError('Start with the highlighted training step.');
  const result = stepFloor(asFloor(attempt.vaultLayout), attempt.state, target);
  if (result.nextState.turn !== attempt.state.turn + 1)
    throw new DemoError('Move one adjacent tile, or wait on your tile.');
  attempt.state = result.nextState;
  attempt.actions = [...attempt.actions, { x: target.x, y: target.y }];
  attempt.status =
    result.nextState.status === 'cleared'
      ? 'cleared'
      : result.nextState.status === 'caught'
        ? 'caught'
        : 'active';
  save(store);
  return {
    serverNow: Date.now(),
    attempt: attemptView(attempt),
    event: result.event,
  };
}

function finish(store: DemoStore, id: string): FinishAttemptResponse {
  const attempt = store.attempts[id];
  if (!attempt) throw new DemoError('That attempt was not found.', 404);
  const now = Date.now();
  const countedMs = attempt.settled
    ? 0
    : Math.max(
        0,
        Math.min(now - attempt.startedAt, RACE_RULES.ATTEMPT_IDLE_CAP_MS)
      );
  const result =
    attempt.state.status === 'cleared'
      ? 'cleared'
      : attempt.state.status === 'caught'
        ? 'caught'
        : 'abandoned';
  if (!attempt.settled) {
    attempt.settled = true;
    attempt.status = result;
    if (attempt.mode === 'race') {
      const dayKey = attempt.dayKey;
      const entry = entryFor(store, dayKey);
      entry.totalMs += countedMs;
      entry.attempts += 1;
      entry.openAttemptId = null;
      if (result === 'caught') {
        entry.caught += 1;
        entry.penaltyMs += RACE_RULES.CAUGHT_PENALTY_MS;
      }
      if (result === 'cleared') {
        entry.clearedAt = now;
        entry.clearMoves = attempt.state.turn;
        const profile = store.profile;
        const previous = profile.lastClearDay
          ? Date.parse(`${profile.lastClearDay}T00:00:00Z`)
          : null;
        const current = Date.parse(`${dayKey}T00:00:00Z`);
        profile.streak =
          previous !== null && current - previous === 86400000
            ? profile.streak + 1
            : 1;
        profile.lastClearDay = dayKey;
        profile.clearedDays += 1;
        profile.xp += 100;
        const best = entry.totalMs + entry.penaltyMs;
        profile.bestMs =
          profile.bestMs === null ? best : Math.min(profile.bestMs, best);
      }
    } else if (attempt.mode === 'training' && result === 'cleared') {
      store.profile.trainingDone = true;
      store.profile.xp += 25;
    } else if (attempt.mode === 'raid' && result === 'cleared') {
      store.profile.raidsCleared += 1;
      store.profile.xp += 20;
      const target =
        attempt.vaultId === 'crew_01'
          ? crewVault()
          : store.vaults[attempt.vaultId];
      if (target) {
        target.clears += 1;
        const previous = target.times[DEMO_USER.username];
        target.times[DEMO_USER.username] =
          previous === undefined ? countedMs : Math.min(previous, countedMs);
        if (attempt.vaultId !== 'crew_01') store.vaults[target.id] = target;
      }
    }
    save(store);
  }
  const dayKey = attempt.mode === 'race' ? attempt.dayKey : utcDay();
  const entry = attempt.mode === 'race' ? entryFor(store, dayKey) : null;
  const lb = leaderboard(store, dayKey);
  const rank = lb.you?.rank ?? null;
  return {
    serverNow: now,
    result,
    attempt: attemptView(attempt),
    elapsedMs: countedMs,
    entry: entry
      ? {
          totalMs: entry.totalMs,
          penaltyMs: entry.penaltyMs,
          attempts: entry.attempts,
          caught: entry.caught,
          hints: entry.hints,
          clearedAt: entry.clearedAt,
          clearMoves: entry.clearMoves,
          openAttempt: null,
        }
      : null,
    leaderboard: lb,
    rank,
    shareLine:
      result === 'cleared' && entry
        ? `Cracked in ${formatRaceTime(
            entry.totalMs + entry.penaltyMs
          )}, ${entry.attempts} ${entry.attempts === 1 ? 'try' : 'tries'}`
        : result === 'cleared'
          ? `Cracked in ${formatRaceTime(countedMs)}, 1 try`
          : 'Attempt ended. The demo saved the result locally.',
    message:
      result === 'cleared'
        ? attempt.mode === 'training'
          ? 'Training clear. The builder is now unlocked.'
          : 'Vault cracked. Your verified time is locked in for today.'
        : 'Attempt ended. Failed attempts still count toward your total.',
  };
}

function handle(method: string, url: URL, body: unknown): ApiResult {
  const store = loadStore();
  const dayKey = utcDay();
  const path = url.pathname;
  if (method === 'GET' && path === '/init')
    return { status: 200, body: initResponse(store) };
  if (method === 'GET' && path === '/leaderboard') {
    const requested = url.searchParams.get('day') ?? dayKey;
    return {
      status: 200,
      body: {
        serverNow: Date.now(),
        leaderboard: leaderboard(store, requested),
      },
    };
  }
  if (method === 'GET' && path === '/raids') {
    const crew = crewVault();
    return {
      status: 200,
      body: {
        serverNow: Date.now(),
        vaults: crew ? [raidCard(crew, Boolean(store.played[crew.id]))] : [],
        vaultOfTheDay: null,
      },
    };
  }
  if (method === 'GET' && path === '/profile')
    return {
      status: 200,
      body: { user: DEMO_USER, profile: profileView(store) },
    };
  if (method === 'POST' && path === '/begin-attempt') {
    const mode =
      body !== null && typeof body === 'object' && 'mode' in body
        ? body.mode
        : null;
    const vaultId =
      body !== null && typeof body === 'object' && 'vaultId' in body
        ? body.vaultId
        : undefined;
    return {
      status: 200,
      body: begin(
        store,
        typeof mode === 'string' ? mode : '',
        typeof vaultId === 'string' ? vaultId : undefined
      ),
    };
  }
  if (method === 'POST' && path === '/attempt-move') {
    if (
      body === null ||
      typeof body !== 'object' ||
      !('attemptId' in body) ||
      typeof body.attemptId !== 'string' ||
      !('target' in body) ||
      body.target === null ||
      typeof body.target !== 'object' ||
      !('x' in body.target) ||
      !('y' in body.target) ||
      typeof body.target.x !== 'number' ||
      typeof body.target.y !== 'number'
    )
      throw new DemoError('A move needs an attempt and a board tile.');
    return {
      status: 200,
      body: move(store, body.attemptId, { x: body.target.x, y: body.target.y }),
    };
  }
  if (method === 'POST' && path === '/finish-attempt') {
    if (
      body === null ||
      typeof body !== 'object' ||
      !('attemptId' in body) ||
      typeof body.attemptId !== 'string'
    )
      throw new DemoError('Finish needs an attempt identifier.');
    return { status: 200, body: finish(store, body.attemptId) };
  }
  if (method === 'POST' && path === '/hint') {
    if (
      body === null ||
      typeof body !== 'object' ||
      !('attemptId' in body) ||
      typeof body.attemptId !== 'string'
    )
      throw new DemoError('Hints need an attempt identifier.');
    const attempt = store.attempts[body.attemptId];
    if (!attempt) throw new DemoError('That attempt was not found.', 404);
    if (attempt.mode !== 'race')
      return {
        status: 200,
        body: {
          hint: 'Training hints: collect the diamond, then reach the green exit.',
          hintsUsed: 0,
          penaltyMs: 0,
        },
      };
    const entry = entryFor(store, attempt.dayKey);
    if (entry.hints >= RACE_RULES.MAX_HINTS_PER_DAY)
      return {
        status: 200,
        body: {
          hint: null,
          hintsUsed: entry.hints,
          penaltyMs: entry.penaltyMs,
        },
      };
    entry.hints += 1;
    entry.penaltyMs += RACE_RULES.HINT_PENALTY_MS;
    save(store);
    return {
      status: 200,
      body: {
        hint: 'A hint costs 20 seconds in the real race. In this demo, follow the glowing adjacent tiles.',
        hintsUsed: entry.hints,
        penaltyMs: entry.penaltyMs,
      },
    };
  }
  if (method === 'POST' && path === '/draft') {
    if (
      body === null ||
      typeof body !== 'object' ||
      !('title' in body) ||
      !('layout' in body)
    )
      throw new DemoError('Draft needs a title and layout.');
    const title = allowedTitle(body.title);
    const parsed = parseLayout(body.layout);
    if (!title || !parsed.ok)
      throw new DemoError(
        parsed.ok ? 'Choose a preset vault title.' : parsed.message
      );
    if (!store.profile.trainingDone && store.profile.clearedDays === 0)
      throw new DemoError(
        'Clear today’s vault or finish training to unlock the builder.',
        403
      );
    if (store.published[dayKey])
      throw new DemoError('Your vault is already published for today.', 409);
    const draft = { title, layout: parsed.layout, updatedAt: Date.now() };
    store.drafts[dayKey] = draft;
    save(store);
    return {
      status: 200,
      body: { ok: true, draft, message: 'Draft saved locally.' },
    };
  }
  if (method === 'POST' && path === '/vaults') {
    if (
      body === null ||
      typeof body !== 'object' ||
      !('title' in body) ||
      !('layout' in body) ||
      !('solution' in body)
    )
      throw new DemoError('Publish needs a title, layout and recorded escape.');
    const title = allowedTitle(body.title);
    const parsed = parseLayout(body.layout);
    if (!title || !parsed.ok)
      throw new DemoError(
        parsed.ok ? 'Choose a preset vault title.' : parsed.message
      );
    if (!store.profile.trainingDone && store.profile.clearedDays === 0)
      throw new DemoError(
        'Clear today’s vault or finish training to unlock the builder.',
        403
      );
    if (store.published[dayKey])
      throw new DemoError('You already published a vault today.', 409);
    const proof = validateSolution(parsed.layout, body.solution);
    if (!proof.ok) throw new DemoError(proof.message);
    const bounds = validateVaultForPublish(parsed.layout);
    if (!bounds.ok || !bounds.metrics.difficulty)
      throw new DemoError(bounds.message);
    const id = `v_demo_${dayKey}`;
    const vault: DemoVault = {
      id,
      title,
      layout: parsed.layout,
      author: DEMO_USER,
      publishedAt: Date.now(),
      dayKey,
      difficulty: bounds.metrics.difficulty,
      par: bounds.metrics.par ?? proof.state.turn,
      solution: proof.actions,
      isCrew: false,
      hidden: false,
      plays: 0,
      clears: 0,
      times: {},
    };
    store.vaults[id] = vault;
    store.published[dayKey] = id;
    store.profile.published += 1;
    store.profile.xp += 50;
    save(store);
    const response: PublishVaultResponse = {
      vault: {
        id,
        title,
        author: DEMO_USER,
        publishedAt: vault.publishedAt,
        difficulty: vault.difficulty,
        par: vault.par,
        expiresAt: vault.publishedAt + RACE_RULES.VAULT_LIFETIME_MS,
        plays: 0,
        clears: 0,
        isCrew: false,
      },
      message: 'Vault published locally for the demo.',
      metrics: {
        par: vault.par,
        difficulty: vault.difficulty,
        optimalSolutions: bounds.metrics.optimalSolutions,
        nearOptimalSolutions: bounds.metrics.nearOptimalSolutions,
        decoyBranches: bounds.metrics.decoyBranches,
      },
    };
    return { status: 201, body: response };
  }
  if (
    method === 'POST' &&
    path.startsWith('/raids/') &&
    path.endsWith('/report')
  ) {
    const id = decodeURIComponent(
      path.slice('/raids/'.length, -'/report'.length)
    );
    if (!store.vaults[id] && id !== 'crew_01')
      throw new DemoError('This raid vault was not found.', 404);
    const reasons =
      body !== null &&
      typeof body === 'object' &&
      'reason' in body &&
      typeof body.reason === 'string'
        ? body.reason
        : '';
    if (!['unsafe', 'unfair', 'broken'].includes(reasons))
      throw new DemoError('Choose a report reason.');
    const reports = store.reports[id] ?? [];
    if (reports.includes(DEMO_USER.id))
      throw new DemoError('You already reported this vault.', 409);
    store.reports[id] = [...reports, DEMO_USER.id];
    save(store);
    const response: ReportVaultResponse = {
      ok: true,
      hidden: false,
      message: 'Report recorded locally. Moderation is disabled in the demo.',
    };
    return { status: 200, body: response };
  }
  if (method === 'POST' && path === '/comment-result')
    return {
      status: 200,
      body: {
        ok: true,
        message:
          'Demo only. Open Vaultline on Reddit to post on the daily thread.',
      },
    };
  if (method === 'POST' && path === '/maintenance')
    return {
      status: 403,
      body: { ok: false, message: 'Maintenance is internal.' },
    };
  return {
    status: 404,
    body: { ok: false, message: 'Unknown vault endpoint.' },
  };
}

function apiRequestUrl(raw: string): URL | null {
  const url = new URL(raw, window.location.href);
  if (url.origin !== window.location.origin) return null;
  const marker = url.pathname.indexOf('/api/');
  if (marker < 0) return null;
  return new URL(url.pathname.slice(marker + 4) + url.search, url.origin);
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

export function isStaticDemo(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get('demo') === '1') return true;
  return (
    import.meta.env.VITE_STATIC_DEMO === 'true' && window.parent === window
  );
}

export function installStaticDemo(): void {
  if (installed || !isStaticDemo()) return;
  installed = true;
  if (new URLSearchParams(window.location.search).get('reset') === '1') {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage failures in restricted browsers.
    }
    demoStore = null;
  }
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const url = apiRequestUrl(rawUrl);
    if (!url) return nativeFetch(input, init);
    const method = (
      init?.method ?? (input instanceof Request ? input.method : 'GET')
    ).toUpperCase();
    let body: unknown;
    const rawBody = init?.body;
    if (typeof rawBody === 'string' && rawBody.length) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        return jsonResponse(400, {
          ok: false,
          message: 'Invalid JSON payload.',
        });
      }
    }
    try {
      const result = handle(method, url, body);
      return jsonResponse(result.status, result.body);
    } catch (error) {
      if (error instanceof DemoError)
        return jsonResponse(error.status, {
          ok: false,
          message: error.message,
        });
      console.error('Static demo API:', error);
      return jsonResponse(503, {
        ok: false,
        message: 'The local demo could not save this action.',
      });
    }
  };
}
