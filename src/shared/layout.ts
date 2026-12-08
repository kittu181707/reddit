import {
  createInitialPlayState,
  detectHazardAt,
  isAdjacentOrSame,
  samePoint,
  stepFloor,
  type PlayState,
} from './engine';
import type {
  Direction,
  FloorConfig,
  GuardSpec,
  LaserSpec,
  Point,
  SecurityTile,
  VentPair,
} from './types';

export const VAULT_LIMITS = {
  walls: 20,
  guards: 4,
  lasers: 6,
  hazards: 8,
  vents: 3,
  security: 12,
  frames: 8,
  actions: 200,
};
export type VaultLayout = {
  size: 8;
  start: Point;
  loot: Point;
  exit: Point;
  bonus: Point | null;
  walls: Point[];
  vents: VentPair[];
  lasers: LaserSpec[];
  guards: GuardSpec[];
  // Optional so drafts, published vaults and open attempts saved before security tiles still play.
  security?: SecurityTile[];
};

export type VaultFeature =
  | Exclude<SecurityTile['kind'], 'plate'>
  | 'wall'
  | 'vent'
  | 'laser'
  | 'officer'
  | 'dog'
  | 'ruby';
export type VaultContents = Array<{ kind: VaultFeature; count: number }>;

export function withoutPressurePlates(layout: VaultLayout): VaultLayout {
  if (!layout.security?.some((tile) => tile.kind === 'plate')) return layout;
  return {
    ...layout,
    security: layout.security.filter((tile) => tile.kind !== 'plate'),
  };
}

export function vaultContents(layout: VaultLayout): VaultContents {
  const dogs = layout.guards.filter((guard) => guard.kind === 'dog').length;
  const security: Record<Exclude<SecurityTile['kind'], 'plate'>, number> = {
    shutter: 0,
    hole: 0,
    turnstile: 0,
    mine: 0,
  };
  for (const tile of layout.security ?? [])
    if (tile.kind !== 'plate') security[tile.kind]++;
  const contents: VaultContents = [
    { kind: 'officer', count: layout.guards.length - dogs },
    { kind: 'dog', count: dogs },
    { kind: 'laser', count: layout.lasers.length },
    { kind: 'vent', count: layout.vents.length },
    { kind: 'hole', count: security.hole },
    { kind: 'mine', count: security.mine },
    { kind: 'shutter', count: security.shutter },
    { kind: 'turnstile', count: security.turnstile },
    { kind: 'wall', count: layout.walls.length },
    { kind: 'ruby', count: layout.bonus ? 1 : 0 },
  ];
  return contents.filter(({ count }) => count > 0);
}
export function competitionAt(now: number, day?: string) {
  const id = day ?? new Date(now).toISOString().slice(0, 10);
  const startsAt = Date.parse(`${id}T00:00:00.000Z`);
  const endsAt = startsAt + 86400000;
  return {
    id,
    startsAt,
    endsAt,
    status:
      now < endsAt
        ? ('open' as const)
        : now - endsAt < 7 * 86400000
          ? ('revealed' as const)
          : ('archived' as const),
  };
}
export function validDay(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  );
}
export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
export function gridPoint(
  value: unknown
): value is Point & Record<string, unknown> {
  return (
    isRecord(value) &&
    typeof value.x === 'number' &&
    typeof value.y === 'number' &&
    Number.isInteger(value.x) &&
    Number.isInteger(value.y) &&
    value.x >= 0 &&
    value.y >= 0 &&
    value.x < 8 &&
    value.y < 8
  );
}
function direction(value: unknown): value is Direction {
  return value === 'N' || value === 'E' || value === 'S' || value === 'W';
}

const headings: Record<Direction, string> = {
  N: 'north',
  E: 'east',
  S: 'south',
  W: 'west',
};

export function securityLabel(tile: SecurityTile, hasLoot: boolean): string {
  if (tile.kind === 'shutter')
    return hasLoot
      ? 'Gate · open'
      : 'Gate · opens after collecting the diamond';
  if (tile.kind === 'turnstile')
    return `One-way tile · enter moving ${headings[tile.dir]}`;
  if (tile.kind === 'hole') return 'Hole · do not step here';
  if (tile.kind === 'mine') return 'Mine · enter when the light is green';
  return 'Floor';
}
const keyOf = (p: Point) => `${p.x},${p.y}`;

export function parseLayout(
  raw: unknown,
  limits = VAULT_LIMITS
): { ok: true; layout: VaultLayout } | { ok: false; message: string } {
  const bad = (message: string): { ok: false; message: string } => ({
    ok: false,
    message,
  });
  if (!isRecord(raw) || raw.size !== 8) return bad('Use an 8×8 vault grid.');
  if (!gridPoint(raw.start) || !gridPoint(raw.loot) || !gridPoint(raw.exit))
    return bad('Place Start, Diamond and Exit inside the grid.');
  if (raw.bonus !== null && !gridPoint(raw.bonus))
    return bad('Ruby must be inside the grid.');
  if (
    !Array.isArray(raw.walls) ||
    !Array.isArray(raw.vents) ||
    !Array.isArray(raw.lasers) ||
    !Array.isArray(raw.guards) ||
    (raw.security !== undefined && !Array.isArray(raw.security))
  )
    return bad('Vault objects are missing.');
  if (
    raw.walls.length > limits.walls ||
    raw.vents.length > limits.vents ||
    raw.guards.length > limits.guards ||
    raw.lasers.length > limits.lasers ||
    raw.guards.length + raw.lasers.length > limits.hazards ||
    (raw.security?.length ?? 0) > limits.security
  )
    return bad(
      `Object limit exceeded. Use up to ${limits.walls} walls, ${limits.vents} vent pairs, ${limits.security} security tiles and ${limits.hazards} guards or lasers combined.`
    );
  const occupied = new Set<string>();
  const reserve = (p: Point) => {
    const key = keyOf(p);
    if (occupied.has(key)) return false;
    occupied.add(key);
    return true;
  };
  for (const p of [
    raw.start,
    raw.loot,
    raw.exit,
    ...(raw.bonus ? [raw.bonus] : []),
  ])
    if (!reserve(p))
      return bad('Start, Diamond, Exit and Ruby need separate tiles.');
  const walls: Point[] = [];
  for (const w of raw.walls) {
    if (!gridPoint(w) || !reserve(w))
      return bad('Walls must be in bounds and cannot overlap another object.');
    walls.push({ x: w.x, y: w.y });
  }
  const security: SecurityTile[] = [];
  for (const tile of raw.security ?? []) {
    if (!gridPoint(tile))
      return bad('Each security tile needs its own free square.');
    if (tile.kind === 'plate') continue;
    if (!reserve(tile))
      return bad('Each security tile needs its own free square.');
    const { x, y, kind, dir, armedOn } = tile;
    if (kind === 'turnstile' && direction(dir))
      security.push({ x, y, kind, dir });
    else if (kind === 'mine' && (armedOn === 0 || armedOn === 1))
      security.push({ x, y, kind, armedOn });
    else if (kind === 'shutter' || kind === 'hole')
      security.push({ x, y, kind });
    else return bad('Invalid security tile or timing setting.');
  }
  const vents: VentPair[] = [];
  for (const v of raw.vents) {
    if (
      !isRecord(v) ||
      !gridPoint(v.a) ||
      !gridPoint(v.b) ||
      !reserve(v.a) ||
      !reserve(v.b)
    )
      return bad('Each vent needs two distinct, unoccupied endpoints.');
    vents.push({ a: { x: v.a.x, y: v.a.y }, b: { x: v.b.x, y: v.b.y } });
  }
  const lasers: LaserSpec[] = [];
  for (const l of raw.lasers) {
    if (
      !gridPoint(l) ||
      !isRecord(l) ||
      !reserve(l) ||
      typeof l.period !== 'number' ||
      !Number.isInteger(l.period) ||
      l.period < 2 ||
      l.period > 6 ||
      !Array.isArray(l.onSteps) ||
      l.onSteps.length === 0 ||
      l.onSteps.length > l.period
    )
      return bad(
        'Lasers need a free tile, a period of 2–6 and at least one active beat.'
      );
    const onSteps: number[] = [];
    for (const n of l.onSteps) {
      if (
        typeof n !== 'number' ||
        !Number.isInteger(n) ||
        n < 0 ||
        n >= l.period ||
        onSteps.includes(n)
      )
        return bad('Laser active beats must be unique and within the period.');
      onSteps.push(n);
    }
    lasers.push({ x: l.x, y: l.y, period: l.period, onSteps });
  }
  const guards: GuardSpec[] = [];
  for (const g of raw.guards) {
    if (
      !isRecord(g) ||
      (g.range !== 1 && g.range !== 2) ||
      !Array.isArray(g.frames) ||
      g.frames.length < 1 ||
      g.frames.length > limits.frames
    )
      return bad('Guards need range 1 or 2 and 1–8 patrol frames.');
    if (g.kind !== undefined && g.kind !== 'dog')
      return bad('Unknown patrol type.');
    const frames: GuardSpec['frames'] = [];
    for (const f of g.frames) {
      if (
        !gridPoint(f) ||
        !isRecord(f) ||
        !direction(f.dir) ||
        occupied.has(keyOf(f))
      )
        return bad('Patrols must stay on free tiles inside the grid.');
      frames.push({ x: f.x, y: f.y, dir: f.dir });
    }
    for (let i = 0; i < frames.length; i++)
      if (!isAdjacentOrSame(frames[i]!, frames[(i + 1) % frames.length]!))
        return bad(
          'Each patrol step, including the loop back, must move at most one tile.'
        );
    if (
      g.kind === 'dog' &&
      (g.range !== 1 || new Set(frames.map(keyOf)).size < 3)
    )
      return bad(
        'A police dog needs at least three patrol tiles and cannot use extended vision.'
      );
    for (const f of frames) occupied.add(keyOf(f));
    guards.push({
      id: `guard_${guards.length + 1}`,
      range: g.range,
      frames,
      ...(g.kind === 'dog' ? { kind: g.kind } : {}),
    });
  }
  const layout: VaultLayout = {
    size: 8,
    start: { x: raw.start.x, y: raw.start.y },
    loot: { x: raw.loot.x, y: raw.loot.y },
    exit: { x: raw.exit.x, y: raw.exit.y },
    bonus: raw.bonus ? { x: raw.bonus.x, y: raw.bonus.y } : null,
    walls,
    vents,
    lasers,
    guards,
    ...(security.length ? { security } : {}),
  };
  if (detectHazardAt(asFloor(layout), layout.start, 0))
    return bad('The thief must start outside active security.');
  return { ok: true, layout };
}

export function asFloor(
  layout: VaultLayout,
  title = 'Daily vault'
): FloorConfig {
  return { ...withoutPressurePlates(layout), title };
}
export function validateSolution(
  layout: VaultLayout,
  raw: unknown
):
  | { ok: true; actions: Point[]; state: PlayState }
  | { ok: false; message: string } {
  if (
    !Array.isArray(raw) ||
    raw.length < 1 ||
    raw.length > VAULT_LIMITS.actions
  )
    return {
      ok: false,
      message: 'Manually escape in 1–200 moves before publishing.',
    };
  const floor = asFloor(layout);
  let state = createInitialPlayState(floor);
  const actions: Point[] = [];
  for (const point of raw) {
    if (!gridPoint(point) || state.status !== 'playing')
      return {
        ok: false,
        message: 'Solution contains invalid or extra actions.',
      };
    const { nextState } = stepFloor(floor, state, point);
    if (nextState.turn !== state.turn + 1)
      return {
        ok: false,
        message: 'Solution makes a blocked or non-adjacent move.',
      };
    if (nextState.status === 'caught')
      return {
        ok: false,
        message: `Security catches the creator on move ${nextState.turn}.`,
      };
    state = nextState;
    actions.push({ x: point.x, y: point.y });
  }
  if (
    !state.hasLoot ||
    state.status !== 'cleared' ||
    !samePoint(state.pos, layout.exit)
  )
    return {
      ok: false,
      message: 'Collect the diamond and reach the exit to prove your vault.',
    };
  return { ok: true, actions, state };
}
export function emptyLayout(): VaultLayout {
  return {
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
}
export const PRESET_VAULT_TITLES = [
  'Velvet Vault',
  'Shadow Switchback',
  'Copper Treasury',
  'Brass Annex',
  'Midnight Safehouse',
  'Silent Corridor',
  'Obsidian Key',
  'Amber Deadbolt',
  'Iron Meridian',
  'Crimson Chime',
] as const;
export const VAULT_TITLE_MAX = 40;
export const VAULT_TITLE_HELP =
  'Use 1–40 characters with letters or numbers, spaces, and simple punctuation.';

export function normalizeVaultTitle(raw: unknown): string | null {
  if (typeof raw !== 'string' || /[\p{Cc}\p{Cf}]/u.test(raw)) return null;
  const title = raw.normalize('NFC').trim().replace(/ +/g, ' ');
  if (
    title.length > VAULT_TITLE_MAX ||
    !/[\p{L}\p{N}]/u.test(title) ||
    !/^[\p{L}\p{M}\p{N} .,'’&!?#()-]+$/u.test(title)
  )
    return null;
  return title;
}
