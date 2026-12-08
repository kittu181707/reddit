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
  type CommunityLeaders,
  type CommunityProfile,
  type CommunityUser,
  type PublicVault,
  type VaultDraft,
  type VaultLayout,
} from '../shared/community';
import {
  createInitialPlayState,
  stepFloor,
  type PlayState,
} from '../shared/engine';
import type { Point } from '../shared/types';

const STORAGE_KEY = 'vaultline-static-demo-v1';
const DEMO_USER: CommunityUser = {
  id: 'demo_player',
  username: 'demo_player',
  avatarUrl: null,
};

type DemoCounts = {
  challengers: number;
  escaped: number;
  caught: number;
  abandoned: number;
};
type DemoVault = {
  id: string;
  title: string;
  layout: VaultLayout;
  creator: CommunityUser;
  competitionId: string;
  publishedAt: number;
  solution: Point[];
  solutionRoute: Point[];
  counts: DemoCounts;
};
type DemoCommand = {
  id: string;
  revision: number;
  target: Point | 'abandon';
};
type DemoAttempt = {
  id: string;
  vaultId: string;
  userId: string;
  competitionId: string;
  startedAt: number;
  completedAt: number | null;
  deadline: number;
  status: ChallengeAttempt['status'];
  revision: number;
  state: PlayState;
  lastCommand: DemoCommand | null;
};
type DemoStore = {
  version: 1;
  drafts: Record<string, VaultDraft>;
  published: Record<string, string>;
  vaults: Record<string, DemoVault>;
  attempts: Record<string, DemoAttempt>;
  profile: CommunityProfile;
};
type ApiResult = { status: number; body: unknown };
type SeedBlueprint = {
  slug: string;
  title: string;
  creatorId: string;
  username: string;
  kind: 'open' | 'laser' | 'patrol';
  counts: DemoCounts;
};

const seedBlueprints: SeedBlueprint[] = [
  {
    slug: 'safehouse',
    title: 'Midnight Safehouse',
    creatorId: 'seed_nightowl',
    username: 'nightowl',
    kind: 'open',
    counts: { challengers: 4, escaped: 0, caught: 4, abandoned: 0 },
  },
  {
    slug: 'brass',
    title: 'The Brass Annex',
    creatorId: 'seed_brassfox',
    username: 'brassfox',
    kind: 'patrol',
    counts: { challengers: 8, escaped: 3, caught: 4, abandoned: 1 },
  },
  {
    slug: 'corridor',
    title: 'Silent Corridor',
    creatorId: 'seed_mirage',
    username: 'mirage',
    kind: 'laser',
    counts: { challengers: 6, escaped: 2, caught: 3, abandoned: 1 },
  },
];
const demoLeaders = [
  { username: 'nightowl', successfulHeists: 14, published: 5 },
  { username: 'brassfox', successfulHeists: 9, published: 8 },
  { username: 'mirage', successfulHeists: 7, published: 4 },
  { username: 'velvet', successfulHeists: 5, published: 3 },
  { username: 'copper', successfulHeists: 3, published: 2 },
];

class DemoError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'DemoError';
    this.status = status;
  }
}

const isString = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const isInteger = (value: unknown): value is number =>
  isNumber(value) && Number.isInteger(value);
const isUser = (value: unknown): value is CommunityUser =>
  isRecord(value) &&
  isString(value.id) &&
  isString(value.username) &&
  (value.avatarUrl === null || isString(value.avatarUrl));

function blankStore(): DemoStore {
  return {
    version: 1,
    drafts: {},
    published: {},
    vaults: {},
    attempts: {},
    profile: emptyProfile(),
  };
}

function readPoints(value: unknown): Point[] | null {
  if (!Array.isArray(value)) return null;
  const points: Point[] = [];
  for (const item of value) {
    if (!gridPoint(item)) return null;
    points.push({ x: item.x, y: item.y });
  }
  return points;
}

function readCounts(value: unknown): DemoCounts | null {
  if (!isRecord(value)) return null;
  const counts: DemoCounts = {
    challengers: 0,
    escaped: 0,
    caught: 0,
    abandoned: 0,
  };
  for (const key of [
    'challengers',
    'escaped',
    'caught',
    'abandoned',
  ] as const) {
    const count = value[key];
    if (!isNumber(count) || count < 0) return null;
    counts[key] = Math.floor(count);
  }
  return counts;
}

function readProfile(value: unknown): CommunityProfile {
  const profile = emptyProfile();
  if (!isRecord(value)) return profile;
  for (const key of [
    'vaultsCreated',
    'published',
    'successfulHeists',
    'failedChallenges',
    'uniqueVaultsChallenged',
  ] as const) {
    const count = value[key];
    profile[key] = isNumber(count) && count >= 0 ? Math.floor(count) : 0;
  }
  return profile;
}

function readPlayState(value: unknown): PlayState | null {
  if (
    !isRecord(value) ||
    !gridPoint(value.pos) ||
    !isInteger(value.turn) ||
    typeof value.hasLoot !== 'boolean' ||
    typeof value.hasBonus !== 'boolean' ||
    !isNumber(value.heat) ||
    typeof value.usedVent !== 'boolean' ||
    !isInteger(value.waitedTurns)
  )
    return null;
  const route = readPoints(value.route);
  const inputs = readPoints(value.inputs);
  if (
    !route ||
    !inputs ||
    (value.status !== 'playing' &&
      value.status !== 'caught' &&
      value.status !== 'cleared') ||
    (value.caughtBy !== null &&
      value.caughtBy !== 'guard' &&
      value.caughtBy !== 'laser')
  )
    return null;
  return {
    pos: { x: value.pos.x, y: value.pos.y },
    turn: value.turn,
    hasLoot: value.hasLoot,
    hasBonus: value.hasBonus,
    heat: value.heat,
    usedVent: value.usedVent,
    waitedTurns: value.waitedTurns,
    route,
    inputs,
    status: value.status,
    caughtBy: value.caughtBy,
  };
}

function readDraft(value: unknown): VaultDraft | null {
  if (
    !isRecord(value) ||
    !isString(value.competitionId) ||
    !isNumber(value.updatedAt)
  )
    return null;
  const title = allowedTitle(value.title);
  const parsed = parseLayout(value.layout);
  if (!title || !parsed.ok) return null;
  return {
    title,
    layout: parsed.layout,
    competitionId: value.competitionId,
    updatedAt: value.updatedAt,
  };
}

function readVault(value: unknown): DemoVault | null {
  if (
    !isRecord(value) ||
    !isString(value.id) ||
    !isString(value.competitionId) ||
    !isNumber(value.publishedAt) ||
    !isUser(value.creator)
  )
    return null;
  const title = allowedTitle(value.title);
  const parsed = parseLayout(value.layout);
  const solution = readPoints(value.solution);
  const solutionRoute = readPoints(value.solutionRoute);
  const counts = readCounts(value.counts);
  if (!title || !parsed.ok || !solution || !solutionRoute || !counts)
    return null;
  return {
    id: value.id,
    title,
    layout: parsed.layout,
    creator: value.creator,
    competitionId: value.competitionId,
    publishedAt: value.publishedAt,
    solution,
    solutionRoute,
    counts,
  };
}

function readAttempt(value: unknown): DemoAttempt | null {
  if (
    !isRecord(value) ||
    !isString(value.id) ||
    !isString(value.vaultId) ||
    !isString(value.userId) ||
    !isString(value.competitionId) ||
    !isNumber(value.startedAt) ||
    !isNumber(value.deadline) ||
    !isInteger(value.revision) ||
    (value.completedAt !== null && !isNumber(value.completedAt)) ||
    (value.status !== 'in_progress' &&
      value.status !== 'escaped' &&
      value.status !== 'caught' &&
      value.status !== 'abandoned')
  )
    return null;
  const state = readPlayState(value.state);
  if (!state) return null;
  let lastCommand: DemoCommand | null = null;
  const rawCommand = value.lastCommand;
  if (
    isRecord(rawCommand) &&
    isString(rawCommand.id) &&
    isInteger(rawCommand.revision)
  ) {
    if (rawCommand.target === 'abandon')
      lastCommand = {
        id: rawCommand.id,
        revision: rawCommand.revision,
        target: 'abandon',
      };
    else if (gridPoint(rawCommand.target))
      lastCommand = {
        id: rawCommand.id,
        revision: rawCommand.revision,
        target: { x: rawCommand.target.x, y: rawCommand.target.y },
      };
  }
  return {
    id: value.id,
    vaultId: value.vaultId,
    userId: value.userId,
    competitionId: value.competitionId,
    startedAt: value.startedAt,
    completedAt: value.completedAt,
    deadline: value.deadline,
    status: value.status,
    revision: value.revision,
    state,
    lastCommand,
  };
}

function readStore(value: unknown): DemoStore | null {
  if (!isRecord(value) || value.version !== 1) return null;
  const store = blankStore();
  store.profile = readProfile(value.profile);
  if (isRecord(value.published))
    for (const [day, id] of Object.entries(value.published))
      if (validDay(day) && isString(id)) store.published[day] = id;
  if (isRecord(value.drafts))
    for (const [day, draft] of Object.entries(value.drafts)) {
      if (!validDay(day)) continue;
      const parsed = readDraft(draft);
      if (parsed) store.drafts[day] = parsed;
    }
  if (isRecord(value.vaults))
    for (const [id, vault] of Object.entries(value.vaults)) {
      const parsed = readVault(vault);
      if (parsed && parsed.id === id) store.vaults[id] = parsed;
    }
  if (isRecord(value.attempts))
    for (const [key, attempt] of Object.entries(value.attempts)) {
      const parsed = readAttempt(attempt);
      if (parsed) store.attempts[key] = parsed;
    }
  return store;
}

let demoStore: DemoStore | null = null;
let installed = false;

function loadStore(): DemoStore {
  if (demoStore) return demoStore;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      demoStore = readStore(parsed);
    }
  } catch {
    demoStore = null;
  }
  demoStore ??= blankStore();
  return demoStore;
}

function saveStore(next: DemoStore) {
  demoStore = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // The demo still works for this tab when storage is unavailable.
  }
}

function layoutFor(kind: SeedBlueprint['kind']): VaultLayout {
  const base: VaultLayout = {
    size: 8,
    start: { x: 0, y: 7 },
    loot: { x: 4, y: 3 },
    exit: { x: 7, y: 0 },
    bonus: null,
    walls: [],
    vents: [],
    lasers: [],
    guards: [],
  };
  if (kind === 'open') return { ...base, walls: [{ x: 2, y: 5 }] };
  if (kind === 'laser')
    return {
      ...base,
      walls: [
        { x: 2, y: 5 },
        { x: 5, y: 2 },
      ],
      vents: [{ a: { x: 1, y: 5 }, b: { x: 6, y: 1 } }],
      lasers: [{ x: 3, y: 4, period: 3, onSteps: [0, 1] }],
    };
  return {
    ...base,
    walls: [{ x: 2, y: 5 }],
    guards: [
      {
        id: 'guard_1',
        range: 2,
        frames: [
          { x: 5, y: 5, dir: 'N' },
          { x: 5, y: 5, dir: 'E' },
          { x: 5, y: 5, dir: 'S' },
          { x: 5, y: 5, dir: 'W' },
        ],
      },
    ],
  };
}

function stateKey(state: PlayState) {
  return `${state.turn}:${state.pos.x}:${state.pos.y}:${state.hasLoot ? 1 : 0}`;
}

type SearchNode = {
  key: string;
  state: PlayState;
  prev: string | null;
  action: Point | null;
};

function findSolution(
  layout: VaultLayout
): { actions: Point[]; route: Point[] } | null {
  const floor = asFloor(layout);
  const initial = createInitialPlayState(floor);
  const start: SearchNode = {
    key: stateKey(initial),
    state: initial,
    prev: null,
    action: null,
  };
  const nodes = new Map<string, SearchNode>([[start.key, start]]);
  const queue: SearchNode[] = [start];
  while (queue.length) {
    const node = queue.shift();
    if (!node) break;
    if (node.state.turn >= VAULT_LIMITS.actions) continue;
    const targets: Point[] = [
      { ...node.state.pos },
      { x: node.state.pos.x + 1, y: node.state.pos.y },
      { x: node.state.pos.x - 1, y: node.state.pos.y },
      { x: node.state.pos.x, y: node.state.pos.y + 1 },
      { x: node.state.pos.x, y: node.state.pos.y - 1 },
    ];
    for (const target of targets) {
      const result = stepFloor(floor, node.state, target);
      if (result.nextState.turn !== node.state.turn + 1) continue;
      if (result.nextState.status === 'caught') continue;
      const key = stateKey(result.nextState);
      if (nodes.has(key)) continue;
      const next: SearchNode = {
        key,
        state: result.nextState,
        prev: node.key,
        action: { ...target },
      };
      nodes.set(key, next);
      queue.push(next);
      if (result.nextState.status === 'cleared') {
        const actions: Point[] = [];
        let cursor: SearchNode | undefined = next;
        while (cursor && cursor.prev) {
          if (cursor.action) actions.push(cursor.action);
          cursor = nodes.get(cursor.prev);
        }
        actions.reverse();
        const proof = validateSolution(layout, actions);
        return proof.ok
          ? { actions: proof.actions, route: proof.state.route }
          : null;
      }
    }
  }
  return null;
}

function blueprintsFor(offset: number): SeedBlueprint[] {
  if (offset === 0) return seedBlueprints;
  if (offset === 1)
    return seedBlueprints.filter((blueprint) => blueprint.slug !== 'safehouse');
  return seedBlueprints.filter((blueprint) => blueprint.slug !== 'corridor');
}

function ensureSeeds(now: number, store: DemoStore) {
  let changed = false;
  for (let offset = 0; offset <= 2; offset++) {
    const day = new Date(now - offset * 86400000)
      .toISOString()
      .slice(0, 10);
    const cycle = competitionAt(now, day);
    for (const blueprint of blueprintsFor(offset)) {
      const id = `v_${day}_seed_${blueprint.slug}`;
      if (store.vaults[id]) continue;
      const parsed = parseLayout(layoutFor(blueprint.kind));
      if (!parsed.ok) continue;
      const proof = findSolution(parsed.layout);
      if (!proof) continue;
      store.vaults[id] = {
        id,
        title: blueprint.title,
        layout: parsed.layout,
        creator: {
          id: blueprint.creatorId,
          username: blueprint.username,
          avatarUrl: null,
        },
        competitionId: day,
        publishedAt: Math.min(
          now - 60000,
          cycle.startsAt + (8 + offset) * 3600000
        ),
        solution: proof.actions,
        solutionRoute: proof.route,
        counts: { ...blueprint.counts },
      };
      changed = true;
    }
  }
  if (changed) saveStore(store);
}

function settleAttempts(store: DemoStore, now: number) {
  let changed = false;
  for (const attempt of Object.values(store.attempts)) {
    if (attempt.status !== 'in_progress' || now < attempt.deadline) continue;
    attempt.status = 'abandoned';
    attempt.completedAt = attempt.deadline;
    attempt.revision += 1;
    const vault = store.vaults[attempt.vaultId];
    if (vault) vault.counts.abandoned += 1;
    store.profile.failedChallenges += 1;
    changed = true;
  }
  if (changed) saveStore(store);
}

function publicAttempt(attempt: DemoAttempt): ChallengeAttempt {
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

function statsFor(vault: DemoVault) {
  return vaultStats({
    challengers: String(vault.counts.challengers),
    escaped: String(vault.counts.escaped),
    caught: String(vault.counts.caught),
    abandoned: String(vault.counts.abandoned),
  });
}

function toPublic(
  store: DemoStore,
  vault: DemoVault,
  now: number
): PublicVault {
  const cycle = competitionAt(now, vault.competitionId);
  const attempt =
    store.attempts[`${vault.id}:${DEMO_USER.id}`] ?? null;
  return {
    id: vault.id,
    title: vault.title,
    creator: vault.creator,
    competitionId: vault.competitionId,
    publishedAt: vault.publishedAt,
    status: cycle.status === 'open' ? 'published' : cycle.status,
    layout: vault.layout,
    stats: statsFor(vault),
    isOwn: vault.creator.id === DEMO_USER.id,
    attempt: attempt ? publicAttempt(attempt) : null,
    reveal:
      cycle.status === 'open'
        ? null
        : { actions: vault.solution, route: vault.solutionRoute },
  };
}

function requestBody(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new DemoError('Invalid vault request.');
  return value;
}

function requireVault(store: DemoStore, id: string): DemoVault {
  const vault = store.vaults[id];
  if (!vault) throw new DemoError('This vault was not found.', 404);
  return vault;
}

function handle(method: string, url: URL, body: unknown): ApiResult {
  const now = Date.now();
  const store = loadStore();
  ensureSeeds(now, store);
  settleAttempts(store, now);
  const path = url.pathname;

  if (method === 'GET' && path === '/init') {
    const competition = competitionAt(now);
    return {
      status: 200,
      body: {
        type: 'community-init',
        serverNow: now,
        competition,
        user: DEMO_USER,
        postId: null,
        discussionUrl: null,
        profile: store.profile,
        draft: store.drafts[competition.id] ?? null,
        publishedToday: store.published[competition.id] ?? null,
      },
    };
  }

  if (method === 'GET' && path === '/vaults') {
    const day = url.searchParams.get('day') ?? competitionAt(now).id;
    if (!validDay(day) || day > competitionAt(now).id)
      throw new DemoError('Choose today or a previous UTC date.');
    const sort = url.searchParams.get('sort') ?? 'newest';
    if (
      sort !== 'newest' &&
      sort !== 'challenged' &&
      sort !== 'unbeaten' &&
      sort !== 'attempted' &&
      sort !== 'escaped'
    )
      throw new DemoError('Unknown vault filter.');
    const offset = Math.max(
      0,
      Math.min(100000, Number(url.searchParams.get('offset')) || 0)
    );
    const attemptFor = (vault: DemoVault) =>
      store.attempts[`${vault.id}:${DEMO_USER.id}`] ?? null;
    let list = Object.values(store.vaults).filter(
      (vault) => vault.competitionId === day
    );
    if (sort === 'challenged')
      list = list.sort(
        (a, b) =>
          b.counts.challengers - a.counts.challengers ||
          b.publishedAt - a.publishedAt
      );
    else if (sort === 'unbeaten')
      list = list
        .filter((vault) => vault.counts.escaped === 0)
        .sort((a, b) => b.publishedAt - a.publishedAt);
    else if (sort === 'attempted')
      list = list
        .filter((vault) => attemptFor(vault))
        .sort(
          (a, b) =>
            (attemptFor(b)?.startedAt ?? 0) -
            (attemptFor(a)?.startedAt ?? 0)
        );
    else if (sort === 'escaped')
      list = list
        .filter((vault) => attemptFor(vault)?.status === 'escaped')
        .sort((a, b) => b.publishedAt - a.publishedAt);
    else list = list.sort((a, b) => b.publishedAt - a.publishedAt);
    const page = list.slice(offset, offset + 24);
    return {
      status: 200,
      body: {
        vaults: page.map((vault) => toPublic(store, vault, now)),
        nextOffset: page.length === 24 ? offset + 24 : null,
        competition: competitionAt(now, day),
        serverNow: now,
      },
    };
  }

  const vaultMatch = /^\/vaults\/([^/]+)$/.exec(path);
  if (method === 'GET' && vaultMatch) {
    const id = decodeURIComponent(vaultMatch[1] ?? '');
    return {
      status: 200,
      body: {
        vault: toPublic(store, requireVault(store, id), now),
        serverNow: now,
      },
    };
  }

  const actionMatch = /^\/vaults\/([^/]+)\/(start|action)$/.exec(path);
  if (method === 'POST' && actionMatch) {
    const id = decodeURIComponent(actionMatch[1] ?? '');
    const action = actionMatch[2];
    const vault = requireVault(store, id);
    if (action === 'start') {
      if (vault.creator.id === DEMO_USER.id)
        throw new DemoError(
          'You cannot challenge your own vault. Use creator playtest.',
          403
        );
      const cycle = competitionAt(now, vault.competitionId);
      if (cycle.status !== 'open')
        throw new DemoError(
          'This cycle has ended. View its reveal in the archive.',
          410
        );
      const key = `${vault.id}:${DEMO_USER.id}`;
      const existing = store.attempts[key];
      if (existing)
        return {
          status: 200,
          body: {
            ok: true,
            attempt: publicAttempt(existing),
            vault: toPublic(store, vault, now),
            serverNow: now,
          },
        };
      const attempt: DemoAttempt = {
        id: key,
        vaultId: vault.id,
        userId: DEMO_USER.id,
        competitionId: cycle.id,
        startedAt: now,
        completedAt: null,
        deadline: Math.min(now + ATTEMPT_DURATION_MS, cycle.endsAt),
        status: 'in_progress',
        revision: 0,
        state: createInitialPlayState(asFloor(vault.layout)),
        lastCommand: null,
      };
      store.attempts[key] = attempt;
      vault.counts.challengers += 1;
      store.profile.uniqueVaultsChallenged += 1;
      saveStore(store);
      return {
        status: 200,
        body: {
          ok: true,
          attempt: publicAttempt(attempt),
          vault: toPublic(store, vault, now),
          serverNow: now,
        },
      };
    }

    const raw = requestBody(body);
    const rawTarget = raw.target;
    let target: Point | 'abandon';
    if (rawTarget === 'abandon') target = 'abandon';
    else if (gridPoint(rawTarget))
      target = { x: rawTarget.x, y: rawTarget.y };
    else
      throw new DemoError(
        'Action needs a valid target, revision and command identifier.'
      );
    const commandId = raw.commandId;
    const revision = raw.revision;
    if (
      !isString(commandId) ||
      !/^[a-zA-Z0-9_-]{8,80}$/.test(commandId) ||
      !isInteger(revision) ||
      revision < 0
    )
      throw new DemoError(
        'Action needs a valid target, revision and command identifier.'
      );
    const key = `${vault.id}:${DEMO_USER.id}`;
    const record = store.attempts[key];
    if (!record)
      throw new DemoError('Begin your official attempt first.', 409);
    if (record.lastCommand?.id === commandId) {
      const last = record.lastCommand;
      if (
        last.revision !== revision ||
        JSON.stringify(last.target) !== JSON.stringify(target)
      )
        throw new DemoError(
          'Command identifier already used for another action.',
          409
        );
      return {
        status: 200,
        body: { ok: true, attempt: publicAttempt(record), serverNow: now },
      };
    }
    if (record.status !== 'in_progress')
      throw new DemoError(
        'Your official attempt is already consumed.',
        409
      );
    if (revision !== record.revision)
      throw new DemoError(
        'Your run changed in another tab. Resume the saved state.',
        409
      );
    const expired = now >= record.deadline;
    const result =
      target === 'abandon' || expired
        ? null
        : stepFloor(asFloor(vault.layout), record.state, target);
    if (result && result.nextState.turn !== record.state.turn + 1)
      throw new DemoError(
        'Move one adjacent tile, or wait on your current tile.'
      );
    const state = result?.nextState ?? record.state;
    const status: DemoAttempt['status'] =
      expired ||
      target === 'abandon' ||
      (state.turn >= VAULT_LIMITS.actions && state.status === 'playing')
        ? 'abandoned'
        : state.status === 'cleared'
          ? 'escaped'
          : state.status === 'caught'
            ? 'caught'
            : 'in_progress';
    const updated: DemoAttempt = {
      ...record,
      state,
      status,
      completedAt:
        status === 'in_progress' ? null : expired ? record.deadline : now,
      revision: record.revision + 1,
      lastCommand: { id: commandId, revision, target },
    };
    store.attempts[key] = updated;
    if (status === 'escaped') {
      vault.counts.escaped += 1;
      store.profile.successfulHeists += 1;
    } else if (status === 'caught') {
      vault.counts.caught += 1;
      store.profile.failedChallenges += 1;
    } else if (status === 'abandoned') {
      vault.counts.abandoned += 1;
      store.profile.failedChallenges += 1;
    }
    saveStore(store);
    return {
      status: 200,
      body: { ok: true, attempt: publicAttempt(updated), serverNow: now },
    };
  }

  if (method === 'POST' && path === '/draft') {
    const raw = requestBody(body);
    const cycle = competitionAt(now);
    if (raw.competitionId !== cycle.id)
      throw new DemoError(
        'The UTC day changed. Refresh before saving.',
        409
      );
    const title = allowedTitle(raw.title);
    const parsed = parseLayout(raw.layout);
    if (!title || !parsed.ok)
      throw new DemoError(
        parsed.ok ? 'Choose a preset vault title.' : parsed.message
      );
    if (store.published[cycle.id])
      throw new DemoError(
        'Your published vault is frozen for this cycle.',
        409
      );
    const first = !store.drafts[cycle.id];
    const draft: VaultDraft = {
      title,
      layout: parsed.layout,
      competitionId: cycle.id,
      updatedAt: now,
    };
    store.drafts[cycle.id] = draft;
    if (first) store.profile.vaultsCreated += 1;
    saveStore(store);
    return {
      status: 200,
      body: { ok: true, draft, message: 'Draft saved privately.' },
    };
  }

  if (method === 'POST' && path === '/vaults') {
    const raw = requestBody(body);
    const cycle = competitionAt(now);
    if (raw.competitionId !== cycle.id)
      throw new DemoError(
        'The UTC day changed. Save and prove a vault for the new day.',
        409
      );
    const title = allowedTitle(raw.title);
    const parsed = parseLayout(raw.layout);
    if (!title || !parsed.ok)
      throw new DemoError(
        parsed.ok ? 'Choose a preset vault title.' : parsed.message
      );
    const proof = validateSolution(parsed.layout, raw.solution);
    if (!proof.ok) throw new DemoError(proof.message);
    if (store.published[cycle.id])
      throw new DemoError(
        'You already published a vault today. It is immutable until the next cycle.',
        409
      );
    const id = `v_${cycle.id}_${DEMO_USER.id}`;
    const vault: DemoVault = {
      id,
      title,
      layout: parsed.layout,
      creator: DEMO_USER,
      competitionId: cycle.id,
      publishedAt: now,
      solution: proof.actions,
      solutionRoute: proof.state.route,
      counts: { challengers: 0, escaped: 0, caught: 0, abandoned: 0 },
    };
    store.vaults[id] = vault;
    store.published[cycle.id] = id;
    if (!store.drafts[cycle.id]) store.profile.vaultsCreated += 1;
    store.profile.published += 1;
    saveStore(store);
    return {
      status: 201,
      body: {
        ok: true,
        vault: toPublic(store, vault, now),
        message:
          'Vault published. Your solution stays private until 00:00 UTC.',
      },
    };
  }

  if (method === 'GET' && path === '/profile') {
    const offset = Math.max(
      0,
      Number(url.searchParams.get('offset')) || 0
    );
    const mine = Object.values(store.vaults)
      .filter((vault) => vault.creator.id === DEMO_USER.id)
      .sort((a, b) => b.publishedAt - a.publishedAt);
    const page = mine.slice(offset, offset + 20);
    return {
      status: 200,
      body: {
        user: DEMO_USER,
        stats: store.profile,
        vaults: page.map((vault) => toPublic(store, vault, now)),
        nextOffset: page.length === 20 ? offset + 20 : null,
      },
    };
  }

  if (method === 'GET' && path === '/archive') {
    const current = competitionAt(now).id;
    const days = new Set<string>();
    for (const vault of Object.values(store.vaults))
      if (vault.competitionId < current) days.add(vault.competitionId);
    return {
      status: 200,
      body: {
        competitions: [...days]
          .sort()
          .reverse()
          .map((day) => competitionAt(now, day)),
        serverNow: now,
      },
    };
  }

  if (method === 'GET' && path === '/leaders') {
    const category =
      url.searchParams.get('category') === 'published'
        ? 'published'
        : 'heists';
    const leaders: CommunityLeaders = [
      ...demoLeaders.map((leader) => ({ ...leader, isYou: false })),
      {
        username: DEMO_USER.username,
        successfulHeists: store.profile.successfulHeists,
        published: store.profile.published,
        isYou: true,
      },
    ]
      .sort((a, b) =>
        category === 'heists'
          ? b.successfulHeists - a.successfulHeists
          : b.published - a.published
      )
      .slice(0, 10);
    return { status: 200, body: { leaders } };
  }

  if (method === 'POST' && path === '/maintenance')
    return {
      status: 403,
      body: { ok: false, message: 'Maintenance is internal.' },
    };

  return {
    status: 404,
    body: { ok: false, message: 'Unknown community endpoint.' },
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
