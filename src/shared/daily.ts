import { detectHazardAt, inBounds, samePoint } from './engine';
import { solveFloor } from './solver';
import {
  buildFloorFromMotif,
  HOUSE_RAID_PRESETS,
  MOTIFS,
  type MotifTemplate,
} from './motifs';
import type {
  DailyHeist,
  DailyModifier,
  DailyModifierId,
  Direction,
  FloorConfig,
  GuardSpec,
  LaserSpec,
  PlantedTrap,
  Point,
  RaidVault,
  TrapPieceKind,
} from './types';

export const MODIFIERS: DailyModifier[] = [
  {
    id: 'standard',
    label: 'Classic Blueprint',
    description: 'Standard guard patrols and pulsing lasers.',
  },
  {
    id: 'laser_surge',
    label: 'Laser Surge',
    description: 'Extra security pulse on Floors 2 & 3.',
  },
  {
    id: 'tight_patrol',
    label: 'Double-Step Sentries',
    description: 'Floor 3 sentries sweep faster across corridors.',
  },
  {
    id: 'vent_heatwave',
    label: 'Thermal Vents',
    description: 'Shortcut vents add +2 Heat instead of +1.',
  },
  {
    id: 'bonus_rush',
    label: 'High-Stakes Vault',
    description: 'Bonus rubies award +350 pts instead of +200.',
  },
];

const CODENAMES = [
  'BRASS GAUNTLET',
  'VELVET CIPHER',
  'COPPER ECLIPSE',
  'SILVER LOCKPICK',
  'NIGHTFALL LEDGER',
  'AMBER DEADBOLT',
  'OBSIDIAN KEY',
  'IRON MERIDIAN',
  'CRIMSON CHIME',
  'MIDNIGHT ARCHIVE',
];

export type PreseededDayEntry = {
  codename: string;
  modifierId: DailyModifierId;
  motifIds: [string, string, string];
  mirrors: [[boolean, boolean], [boolean, boolean], [boolean, boolean]];
};

export const PRESEEDED_SCHEDULE: Record<string, PreseededDayEntry> = {
  '2026-12-08': {
    codename: 'BRASS GAUNTLET',
    modifierId: 'laser_surge',
    motifIds: ['f1_brass_foyer', 'f2_vent_bypass', 'f3_crown_vault'],
    mirrors: [
      [false, false],
      [true, false],
      [false, true],
    ],
  },
  '2026-12-09': {
    codename: 'VELVET CIPHER',
    modifierId: 'tight_patrol',
    motifIds: ['f1_twin_pillars', 'f2_double_beam', 'f3_laser_lattice'],
    mirrors: [
      [true, false],
      [false, true],
      [true, false],
    ],
  },
  '2026-12-10': {
    codename: 'COPPER ECLIPSE',
    modifierId: 'vent_heatwave',
    motifIds: ['f1_laser_gate', 'f2_rotating_gallery', 'f3_pinwheel'],
    mirrors: [
      [false, false],
      [true, true],
      [false, false],
    ],
  },
  '2026-12-11': {
    codename: 'SILVER LOCKPICK',
    modifierId: 'bonus_rush',
    motifIds: ['f1_vent_corner', 'f2_split_corridor', 'f3_switchback'],
    mirrors: [
      [true, false],
      [false, false],
      [true, true],
    ],
  },
  '2026-12-12': {
    codename: 'NIGHTFALL LEDGER',
    modifierId: 'standard',
    motifIds: ['f1_crosswalk', 'f2_watchtower', 'f3_inner_sanctum'],
    mirrors: [
      [false, false],
      [true, false],
      [false, true],
    ],
  },
  '2026-12-13': {
    codename: 'AMBER DEADBOLT',
    modifierId: 'laser_surge',
    motifIds: ['f1_brass_foyer', 'f2_rotating_gallery', 'f3_laser_lattice'],
    mirrors: [
      [true, false],
      [false, false],
      [true, true],
    ],
  },
  '2026-12-14': {
    codename: 'OBSIDIAN KEY',
    modifierId: 'tight_patrol',
    motifIds: ['f1_laser_gate', 'f2_vent_bypass', 'f3_inner_sanctum'],
    mirrors: [
      [false, false],
      [false, true],
      [true, false],
    ],
  },
  '2026-12-15': {
    codename: 'IRON MERIDIAN',
    modifierId: 'vent_heatwave',
    motifIds: ['f1_twin_pillars', 'f2_watchtower', 'f3_pinwheel'],
    mirrors: [
      [true, false],
      [false, true],
      [false, true],
    ],
  },
  '2026-12-16': {
    codename: 'CRIMSON CHIME',
    modifierId: 'bonus_rush',
    motifIds: ['f1_crosswalk', 'f2_split_corridor', 'f3_crown_vault'],
    mirrors: [
      [false, false],
      [true, true],
      [true, false],
    ],
  },
};

export function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getUtcDayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function nextUtcDayKey(dayKey: string): string {
  const parts = dayKey.split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return getUtcDayKey(new Date(Date.now() + 86400000));
  }
  const dt = new Date(Date.UTC(parts[0]!, parts[1]! - 1, parts[2]! + 1));
  return dt.toISOString().slice(0, 10);
}

export function prevUtcDayKey(dayKey: string): string {
  const parts = dayKey.split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return getUtcDayKey(new Date(Date.now() - 86400000));
  }
  const dt = new Date(Date.UTC(parts[0]!, parts[1]! - 1, parts[2]! - 1));
  return dt.toISOString().slice(0, 10);
}

export function getCaseNumber(dayKey: string): number {
  const base = Date.UTC(2026, 10, 11); // Nov 11, 2026 launch epoch
  const parts = dayKey.split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return 1;
  const cur = Date.UTC(parts[0]!, parts[1]! - 1, parts[2]!);
  return Math.max(1, Math.round((cur - base) / 86400000) + 1);
}

export function finalizeFloor(
  raw: Omit<FloorConfig, 'par' | 'minMovesWithBonus' | 'distinctRoutes' | 'houseGhost'>,
  modifierId: DailyModifierId
): FloorConfig {
  const probe: FloorConfig = {
    ...raw,
    par: 10,
    minMovesWithBonus: null,
    distinctRoutes: 1,
    houseGhost: [],
  };
  const res = solveFloor(probe, modifierId);
  return {
    ...probe,
    par: res.minMoves ?? 12,
    minMovesWithBonus: res.minMovesWithBonus,
    distinctRoutes: res.distinctRoutes,
    houseGhost: res.bestRoute,
  };
}

export function trapToHazard(
  slot: Point,
  piece: TrapPieceKind
): { laser?: LaserSpec; guard?: GuardSpec } {
  if (piece === 'laser_even') {
    return { laser: { x: slot.x, y: slot.y, period: 2, onSteps: [0] } };
  }
  if (piece === 'laser_odd') {
    return { laser: { x: slot.x, y: slot.y, period: 2, onSteps: [1] } };
  }
  return {
    guard: {
      id: `planted_${slot.x}_${slot.y}`,
      range: 1,
      frames: [
        { x: slot.x, y: slot.y, dir: 'N' },
        { x: slot.x, y: slot.y, dir: 'E' },
        { x: slot.x, y: slot.y, dir: 'S' },
        { x: slot.x, y: slot.y, dir: 'W' },
      ],
    },
  };
}

function pickFromTier(tier: 1 | 2 | 3, seed: number): MotifTemplate {
  const pool = MOTIFS.filter((m) => m.tier === tier);
  return pool[seed % pool.length]!;
}

type RawFloor = Omit<
  FloorConfig,
  'par' | 'minMovesWithBonus' | 'distinctRoutes' | 'houseGhost'
>;

function probeRaw(raw: RawFloor, modifierId: DailyModifierId) {
  const probe: FloorConfig = {
    ...raw,
    par: 10,
    minMovesWithBonus: null,
    distinctRoutes: 1,
    houseGhost: [],
  };
  return solveFloor(probe, modifierId);
}

function applyDailyModifierToRaw(
  raw: RawFloor,
  floorIndex: 1 | 2 | 3,
  modifierId: DailyModifierId
): RawFloor {
  if (modifierId === 'laser_surge' && (floorIndex === 2 || floorIndex === 3)) {
    for (const slot of raw.plantSlots) {
      const occupied =
        raw.lasers.some((l) => samePoint(l, slot)) ||
        raw.guards.some((g) => g.frames.some((f) => samePoint(f, slot)));
      if (occupied) continue;

      const candidate: RawFloor = {
        ...raw,
        lasers: [...raw.lasers, { x: slot.x, y: slot.y, period: 2, onSteps: [1] }],
        plantSlots: raw.plantSlots.filter((s) => !samePoint(s, slot)),
      };
      const solved = probeRaw(candidate, modifierId);
      if (
        solved.solvable &&
        solved.minMoves !== null &&
        solved.minMoves <= 22 &&
        solved.distinctRoutes >= 2
      ) {
        return candidate;
      }
    }
    return raw;
  }

  if (modifierId === 'tight_patrol' && floorIndex === 3) {
    let guards = [...raw.guards];
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i]!;
      if (g.frames.length >= 4 && g.frames.length % 2 === 0) {
        const compressed: GuardSpec = {
          ...g,
          frames: g.frames.filter((_, idx) => idx % 2 === 0),
        };
        const candidateGuards = guards.map((item, idx) =>
          idx === i ? compressed : item
        );
        const candidate: RawFloor = { ...raw, guards: candidateGuards };
        const solved = probeRaw(candidate, modifierId);
        if (
          solved.solvable &&
          solved.minMoves !== null &&
          solved.minMoves <= 22 &&
          solved.distinctRoutes >= 2
        ) {
          guards = candidateGuards;
        }
      }
    }
    return { ...raw, guards };
  }

  return raw;
}

export function generateDailyHeist(
  dayKey: string,
  plantedTraps: PlantedTrap[] = []
): DailyHeist {
  const scheduled = PRESEEDED_SCHEDULE[dayKey];
  const seed = hashString(dayKey);
  const caseNumber = getCaseNumber(dayKey);

  const codename = scheduled
    ? scheduled.codename
    : CODENAMES[seed % CODENAMES.length]!;
  const modifier = scheduled
    ? MODIFIERS.find((m) => m.id === scheduled.modifierId) ?? MODIFIERS[0]!
    : MODIFIERS[(seed >>> 3) % MODIFIERS.length]!;

  const m1 = scheduled
    ? MOTIFS.find((m) => m.id === scheduled.motifIds[0]) ?? pickFromTier(1, seed)
    : pickFromTier(1, seed);
  const m2 = scheduled
    ? MOTIFS.find((m) => m.id === scheduled.motifIds[1]) ??
      pickFromTier(2, seed >>> 4)
    : pickFromTier(2, seed >>> 4);
  const m3 = scheduled
    ? MOTIFS.find((m) => m.id === scheduled.motifIds[2]) ??
      pickFromTier(3, seed >>> 8)
    : pickFromTier(3, seed >>> 8);

  const mirror1X = scheduled ? scheduled.mirrors[0][0] : Boolean((seed >>> 1) & 1);
  const mirror1Y = scheduled ? scheduled.mirrors[0][1] : false;
  const mirror2X = scheduled ? scheduled.mirrors[1][0] : Boolean((seed >>> 5) & 1);
  const mirror2Y = scheduled ? scheduled.mirrors[1][1] : Boolean((seed >>> 6) & 1);
  const mirror3X = scheduled ? scheduled.mirrors[2][0] : Boolean((seed >>> 9) & 1);
  const mirror3Y = scheduled ? scheduled.mirrors[2][1] : Boolean((seed >>> 10) & 1);

  const f1 = finalizeFloor(
    applyDailyModifierToRaw(
      buildFloorFromMotif(m1, 1, { mirrorX: mirror1X, mirrorY: mirror1Y }),
      1,
      modifier.id
    ),
    modifier.id
  );

  const buildWithOptionalTrap = (
    motif: MotifTemplate,
    floorIndex: 2 | 3,
    mx: boolean,
    my: boolean
  ): FloorConfig => {
    const baseRaw = applyDailyModifierToRaw(
      buildFloorFromMotif(motif, floorIndex, {
        mirrorX: mx,
        mirrorY: my,
      }),
      floorIndex,
      modifier.id
    );
    const base = finalizeFloor(baseRaw, modifier.id);

    const candidate = plantedTraps.find((t) => t.floorIndex === floorIndex);
    if (!candidate) return base;

    const isAllowedSlot = baseRaw.plantSlots.some((s) =>
      samePoint(s, candidate.slot)
    );
    const isOccupied =
      baseRaw.lasers.some((l) => samePoint(l, candidate.slot)) ||
      baseRaw.guards.some((g) => g.frames.some((f) => samePoint(f, candidate.slot)));
    if (!isAllowedSlot || isOccupied) return base;

    const hz = trapToHazard(candidate.slot, candidate.piece);
    const moddedRaw: RawFloor = {
      ...baseRaw,
      lasers: hz.laser ? [...baseRaw.lasers, hz.laser] : baseRaw.lasers,
      guards: hz.guard ? [...baseRaw.guards, hz.guard] : baseRaw.guards,
    };
    const probe: FloorConfig = {
      ...moddedRaw,
      par: 10,
      minMovesWithBonus: null,
      distinctRoutes: 1,
      houseGhost: [],
    };
    if (detectHazardAt(probe, probe.start, 0) !== null) {
      return base;
    }
    const solved = solveFloor(probe, modifier.id);
    if (
      solved.solvable &&
      solved.minMoves !== null &&
      solved.minMoves <= 22 &&
      solved.distinctRoutes >= 2
    ) {
      return {
        ...probe,
        par: solved.minMoves,
        minMovesWithBonus: solved.minMovesWithBonus,
        distinctRoutes: solved.distinctRoutes,
        houseGhost: solved.bestRoute,
      };
    }
    return base;
  };

  const f2 = buildWithOptionalTrap(m2, 2, mirror2X, mirror2Y);
  const f3 = buildWithOptionalTrap(m3, 3, mirror3X, mirror3Y);

  return {
    dayKey,
    caseNumber,
    codename,
    modifier,
    floors: [f1, f2, f3],
  };
}

export function isValidTrapPiece(piece: unknown): piece is TrapPieceKind {
  return (
    piece === 'laser_even' ||
    piece === 'laser_odd' ||
    piece === 'sentry_spin'
  );
}

export function validatePlantedTrapOnFloor(
  floor: FloorConfig,
  slot: Point,
  piece: TrapPieceKind,
  modifierId: DailyModifierId
): { valid: boolean; reason?: string; par?: number; distinctRoutes?: number } {
  if (
    !floor ||
    typeof floor !== 'object' ||
    !Array.isArray(floor.plantSlots) ||
    !Array.isArray(floor.lasers) ||
    !Array.isArray(floor.guards)
  ) {
    return { valid: false, reason: 'Invalid floor configuration.' };
  }
  if (
    !slot ||
    typeof slot !== 'object' ||
    !Number.isInteger(slot.x) ||
    !Number.isInteger(slot.y)
  ) {
    return { valid: false, reason: 'Invalid blueprint slot.' };
  }
  if (!isValidTrapPiece(piece)) {
    return { valid: false, reason: 'Invalid trap piece.' };
  }
  const isAllowedSlot = floor.plantSlots.some((s) => samePoint(s, slot));
  if (!isAllowedSlot) {
    return { valid: false, reason: 'Pick one of the highlighted blueprint slots.' };
  }
  const isOccupied =
    floor.lasers.some((l) => samePoint(l, slot)) ||
    floor.guards.some((g) => g.frames.some((f) => samePoint(f, slot)));
  if (isOccupied) {
    return { valid: false, reason: 'This slot is already occupied by an active hazard.' };
  }

  const hz = trapToHazard(slot, piece);
  const testFloor: FloorConfig = {
    ...floor,
    lasers: hz.laser ? [...floor.lasers, hz.laser] : floor.lasers,
    guards: hz.guard ? [...floor.guards, hz.guard] : floor.guards,
  };
  if (detectHazardAt(testFloor, testFloor.start, 0) !== null) {
    return { valid: false, reason: 'Trap cannot threaten the start tile on turn 0.' };
  }
  const res = solveFloor(testFloor, modifierId);
  if (!res.solvable || res.minMoves === null) {
    return { valid: false, reason: 'Trap blocks every path to the exit.' };
  }
  if (res.minMoves > 22) {
    return { valid: false, reason: 'Trap pushes par above 22 moves.' };
  }
  if (res.distinctRoutes < 2) {
    return { valid: false, reason: 'Vault needs at least 2 valid escape routes.' };
  }
  return { valid: true, par: res.minMoves, distinctRoutes: res.distinctRoutes };
}

function isValidGridPoint(p: Point | null | undefined, size: number): p is Point {
  if (
    !p ||
    typeof p !== 'object' ||
    Array.isArray(p) ||
    typeof p.x !== 'number' ||
    typeof p.y !== 'number'
  ) {
    return false;
  }
  return Number.isInteger(p.x) && Number.isInteger(p.y) && inBounds(p, size);
}

function ptKey(p: Point): string {
  return `${p.x},${p.y}`;
}

function isValidDirection(dir: unknown): dir is Direction {
  return dir === 'N' || dir === 'E' || dir === 'S' || dir === 'W';
}

export function validateCustomVault(
  floor: FloorConfig
): { valid: boolean; reason?: string; solved?: ReturnType<typeof solveFloor> } {
  if (!floor || typeof floor !== 'object' || Array.isArray(floor)) {
    return { valid: false, reason: 'Invalid vault payload.' };
  }
  if (floor.size !== 6) {
    return { valid: false, reason: 'Vault grid must be 6x6.' };
  }
  if (
    !floor.start ||
    typeof floor.start !== 'object' ||
    !floor.exit ||
    typeof floor.exit !== 'object' ||
    !floor.loot ||
    typeof floor.loot !== 'object'
  ) {
    return { valid: false, reason: 'Start, Exit, and Loot must be inside the 6x6 grid.' };
  }
  if (
    !Array.isArray(floor.walls) ||
    !Array.isArray(floor.vents) ||
    !Array.isArray(floor.lasers) ||
    !Array.isArray(floor.guards)
  ) {
    return { valid: false, reason: 'Vault layout arrays are missing or malformed.' };
  }
  if (floor.walls.length > 10) {
    return { valid: false, reason: 'Maximum 10 wall blocks allowed.' };
  }
  if (floor.vents.length > 2) {
    return { valid: false, reason: 'Maximum 2 vent pairs allowed.' };
  }
  if (floor.guards.length > 4) {
    return { valid: false, reason: 'Maximum 4 guards allowed.' };
  }
  const lethalCount = floor.lasers.length + floor.guards.length;
  if (lethalCount > 6) {
    return { valid: false, reason: 'Maximum 6 hazards (lasers + guards) allowed.' };
  }

  if (
    !isValidGridPoint(floor.start, 6) ||
    !isValidGridPoint(floor.exit, 6) ||
    !isValidGridPoint(floor.loot, 6)
  ) {
    return { valid: false, reason: 'Start, Exit, and Loot must be inside the 6x6 grid.' };
  }
  if (floor.bonus !== null && !isValidGridPoint(floor.bonus, 6)) {
    return { valid: false, reason: 'Bonus tile must be inside the 6x6 grid.' };
  }

  if (
    samePoint(floor.start, floor.exit) ||
    samePoint(floor.start, floor.loot) ||
    samePoint(floor.exit, floor.loot)
  ) {
    return { valid: false, reason: 'Start, Exit, and Loot must sit on distinct tiles.' };
  }
  if (
    floor.bonus !== null &&
    (samePoint(floor.bonus, floor.start) ||
      samePoint(floor.bonus, floor.exit) ||
      samePoint(floor.bonus, floor.loot))
  ) {
    return { valid: false, reason: 'Bonus ruby cannot overlap Start, Exit, or Loot.' };
  }

  const specialKeys = new Set<string>([
    ptKey(floor.start),
    ptKey(floor.exit),
    ptKey(floor.loot),
  ]);
  if (floor.bonus !== null) {
    specialKeys.add(ptKey(floor.bonus));
  }

  const ventEndpointKeys = new Set<string>();
  for (const v of floor.vents) {
    if (
      !v ||
      typeof v !== 'object' ||
      !isValidGridPoint(v.a, 6) ||
      !isValidGridPoint(v.b, 6)
    ) {
      return { valid: false, reason: 'Vent endpoints must be inside the 6x6 grid.' };
    }
    if (samePoint(v.a, v.b)) {
      return { valid: false, reason: 'Vent endpoints must be distinct.' };
    }
    const ka = ptKey(v.a);
    const kb = ptKey(v.b);
    if (
      specialKeys.has(ka) ||
      specialKeys.has(kb) ||
      ventEndpointKeys.has(ka) ||
      ventEndpointKeys.has(kb)
    ) {
      return {
        valid: false,
        reason: 'Vents cannot overlap Start, Exit, Loot, Bonus, or another vent.',
      };
    }
    ventEndpointKeys.add(ka);
    ventEndpointKeys.add(kb);
  }

  const laserKeys = new Set<string>();
  for (const laser of floor.lasers) {
    if (!isValidGridPoint(laser, 6)) {
      return { valid: false, reason: 'Laser coordinates must be inside the 6x6 grid.' };
    }
    const lk = ptKey(laser);
    if (laserKeys.has(lk)) {
      return { valid: false, reason: 'Duplicate laser coordinates are not allowed.' };
    }
    laserKeys.add(lk);

    if (!Number.isInteger(laser.period) || laser.period < 1 || laser.period > 6) {
      return { valid: false, reason: 'Laser period must be an integer between 1 and 6.' };
    }
    if (!Array.isArray(laser.onSteps) || laser.onSteps.length === 0) {
      return { valid: false, reason: 'Laser must have at least one active step.' };
    }
    for (const s of laser.onSteps) {
      if (!Number.isInteger(s) || s < 0 || s >= laser.period) {
        return {
          valid: false,
          reason: 'Laser active steps must be integers within [0, period - 1].',
        };
      }
    }
  }

  const guardFrameKeys = new Set<string>();
  const guardFrame0Keys = new Set<string>();
  for (const guard of floor.guards) {
    if (!guard || typeof guard !== 'object') {
      return { valid: false, reason: 'Guard specification is malformed.' };
    }
    if (guard.range !== 1 && guard.range !== 2) {
      return { valid: false, reason: 'Guard vision range must be 1 or 2.' };
    }
    if (!Array.isArray(guard.frames) || guard.frames.length < 1 || guard.frames.length > 8) {
      return { valid: false, reason: 'Guards must have between 1 and 8 patrol frames.' };
    }
    for (const f of guard.frames) {
      if (
        !f ||
        typeof f !== 'object' ||
        !isValidGridPoint(f, 6) ||
        !isValidDirection(f.dir)
      ) {
        return {
          valid: false,
          reason: 'Guard patrol frames must be in bounds with a valid direction.',
        };
      }
      guardFrameKeys.add(ptKey(f));
    }
    const f0 = ptKey(guard.frames[0]!);
    if (guardFrame0Keys.has(f0)) {
      return { valid: false, reason: 'Two guards cannot start on the same tile.' };
    }
    guardFrame0Keys.add(f0);
  }

  const wallKeys = new Set<string>();
  for (const w of floor.walls) {
    if (!isValidGridPoint(w, 6)) {
      return { valid: false, reason: 'Wall coordinates must be inside the 6x6 grid.' };
    }
    const wk = ptKey(w);
    if (wallKeys.has(wk)) {
      return { valid: false, reason: 'Duplicate wall coordinates are not allowed.' };
    }
    wallKeys.add(wk);
    if (
      specialKeys.has(wk) ||
      ventEndpointKeys.has(wk) ||
      laserKeys.has(wk) ||
      guardFrameKeys.has(wk)
    ) {
      return {
        valid: false,
        reason: 'Walls cannot overlap Start, Exit, Loot, Bonus, vents, or hazards.',
      };
    }
  }

  if (detectHazardAt(floor, floor.start, 0) !== null) {
    return {
      valid: false,
      reason: 'Starting tile cannot be inside an active hazard on turn 0.',
    };
  }

  const solved = solveFloor(floor, 'standard');
  if (!solved.solvable || solved.minMoves === null) {
    return { valid: false, reason: 'No valid path from Start → Diamond → Exit.' };
  }
  if (solved.minMoves < 5) {
    return { valid: false, reason: 'Vault is too short (par must be >= 5 moves).' };
  }
  if (solved.minMoves > 22) {
    return { valid: false, reason: 'Vault is too tight (par must be <= 22 moves).' };
  }
  if (solved.distinctRoutes < 2) {
    return { valid: false, reason: 'Vault must allow at least 2 distinct routes.' };
  }
  return { valid: true, solved };
}

export function buildHouseRaidVaults(): RaidVault[] {
  return HOUSE_RAID_PRESETS.map((preset) => {
    const motif = MOTIFS.find((m) => m.id === preset.motifId) ?? MOTIFS[5]!;
    const raw = buildFloorFromMotif(motif, 2, {
      mirrorX: preset.mirrorX,
      extraLasers: preset.extraLaser ? [preset.extraLaser] : [],
    });
    const floor = finalizeFloor(raw, 'standard');
    return {
      id: preset.id,
      titlePreset: preset.titlePreset,
      author: preset.author,
      isHouse: true,
      floor,
      clears: 18,
      attempts: 29,
    };
  });
}
