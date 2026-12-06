import type { Direction, FloorConfig, GuardFrame, GuardSpec, LaserSpec, Point, VentPair } from './types';

export type MotifTemplate = {
  id: string;
  tier: 1 | 2 | 3;
  title: string;
  hint: string;
  start: Point;
  exit: Point;
  loot: Point;
  bonus: Point | null;
  walls: Point[];
  vents: VentPair[];
  lasers: LaserSpec[];
  guards: GuardSpec[];
  plantSlots: Point[];
};

function pingPong(pts: Array<{ x: number; y: number; dir: Direction }>): GuardFrame[] {
  if (pts.length <= 1) return pts;
  const rev = pts.slice(1, -1).reverse().map((f) => ({
    x: f.x,
    y: f.y,
    dir: flipDir(f.dir),
  }));
  return [...pts, ...rev];
}

function flipDir(d: Direction): Direction {
  if (d === 'N') return 'S';
  if (d === 'S') return 'N';
  if (d === 'E') return 'W';
  return 'E';
}

export const MOTIFS: MotifTemplate[] = [
  // === TIER 1 (Floor 1: 30-60s intuitive onboarding) ===
  {
    id: 'f1_brass_foyer',
    tier: 1,
    title: 'The Brass Foyer',
    hint: 'Tap adjacent tiles to step. Tap yourself to wait 1 turn.',
    start: { x: 0, y: 5 },
    exit: { x: 5, y: 0 },
    loot: { x: 2, y: 2 },
    bonus: { x: 5, y: 4 },
    walls: [
      { x: 1, y: 3 },
      { x: 3, y: 1 },
      { x: 3, y: 4 },
    ],
    vents: [],
    lasers: [],
    guards: [
      {
        id: 'g1',
        range: 2,
        frames: [
          { x: 2, y: 3, dir: 'W' },
          { x: 2, y: 3, dir: 'N' },
          { x: 2, y: 3, dir: 'E' },
          { x: 2, y: 3, dir: 'S' },
        ],
      },
    ],
    plantSlots: [{ x: 4, y: 2 }, { x: 1, y: 1 }],
  },
  {
    id: 'f1_twin_pillars',
    tier: 1,
    title: 'Twin Pillars',
    hint: 'Grab the diamond first, then slip to the brass exit.',
    start: { x: 0, y: 3 },
    exit: { x: 5, y: 3 },
    loot: { x: 3, y: 0 },
    bonus: { x: 3, y: 5 },
    walls: [
      { x: 2, y: 2 },
      { x: 2, y: 3 },
      { x: 4, y: 2 },
    ],
    vents: [],
    lasers: [],
    guards: [
      {
        id: 'g1',
        range: 1,
        frames: pingPong([
          { x: 1, y: 1, dir: 'E' },
          { x: 2, y: 1, dir: 'E' },
          { x: 3, y: 1, dir: 'E' },
          { x: 4, y: 1, dir: 'W' },
        ]),
      },
    ],
    plantSlots: [{ x: 4, y: 4 }, { x: 1, y: 4 }],
  },
  {
    id: 'f1_laser_gate',
    tier: 1,
    title: 'Pulse Gate',
    hint: 'Dashed lasers toggle every turn. Time your crossing.',
    start: { x: 0, y: 4 },
    exit: { x: 5, y: 1 },
    loot: { x: 3, y: 2 },
    bonus: { x: 1, y: 0 },
    walls: [
      { x: 2, y: 1 },
      { x: 2, y: 3 },
      { x: 4, y: 3 },
    ],
    vents: [],
    lasers: [
      { x: 2, y: 2, period: 2, onSteps: [0] },
      { x: 4, y: 2, period: 2, onSteps: [1] },
    ],
    guards: [
      {
        id: 'g1',
        range: 1,
        frames: [
          { x: 3, y: 4, dir: 'W' },
          { x: 3, y: 4, dir: 'N' },
          { x: 3, y: 4, dir: 'E' },
          { x: 3, y: 4, dir: 'N' },
        ],
      },
    ],
    plantSlots: [{ x: 1, y: 2 }, { x: 4, y: 4 }],
  },
  {
    id: 'f1_vent_corner',
    tier: 1,
    title: 'Service Duct',
    hint: 'Teal vents warp across walls (+1 Heat) or walk around clean.',
    start: { x: 0, y: 5 },
    exit: { x: 5, y: 0 },
    loot: { x: 1, y: 1 },
    bonus: { x: 4, y: 4 },
    walls: [
      { x: 2, y: 0 },
      { x: 2, y: 1 },
      { x: 2, y: 2 },
      { x: 2, y: 4 },
    ],
    vents: [{ a: { x: 1, y: 3 }, b: { x: 4, y: 1 } }],
    lasers: [],
    guards: [
      {
        id: 'g1',
        range: 2,
        frames: pingPong([
          { x: 3, y: 3, dir: 'N' },
          { x: 3, y: 2, dir: 'S' },
        ]),
      },
    ],
    plantSlots: [{ x: 3, y: 4 }, { x: 0, y: 2 }],
  },
  {
    id: 'f1_crosswalk',
    tier: 1,
    title: 'Watchman Walk',
    hint: 'Walls block guard vision beams. Hug cover to stay unseen.',
    start: { x: 0, y: 2 },
    exit: { x: 5, y: 2 },
    loot: { x: 3, y: 4 },
    bonus: { x: 3, y: 0 },
    walls: [
      { x: 2, y: 2 },
      { x: 4, y: 1 },
      { x: 1, y: 4 },
    ],
    vents: [],
    lasers: [{ x: 3, y: 2, period: 2, onSteps: [1] }],
    guards: [
      {
        id: 'g1',
        range: 1,
        frames: pingPong([
          { x: 1, y: 1, dir: 'E' },
          { x: 2, y: 1, dir: 'E' },
          { x: 3, y: 1, dir: 'W' },
        ]),
      },
    ],
    plantSlots: [{ x: 4, y: 4 }, { x: 0, y: 4 }],
  },

  // === TIER 2 (Floor 2: Safe detour vs risky shortcut + Heat tradeoff) ===
  {
    id: 'f2_vent_bypass',
    tier: 2,
    title: 'Boiler Bypass',
    hint: 'Take the risky vent shortcut or outmaneuver both patrols.',
    start: { x: 0, y: 5 },
    exit: { x: 5, y: 0 },
    loot: { x: 3, y: 2 },
    bonus: { x: 0, y: 0 },
    walls: [
      { x: 1, y: 2 },
      { x: 2, y: 4 },
      { x: 4, y: 2 },
    ],
    vents: [{ a: { x: 1, y: 4 }, b: { x: 4, y: 1 } }],
    lasers: [{ x: 2, y: 2, period: 2, onSteps: [0] }],
    guards: [
      {
        id: 'g1',
        range: 2,
        frames: pingPong([
          { x: 2, y: 3, dir: 'E' },
          { x: 3, y: 3, dir: 'E' },
          { x: 4, y: 3, dir: 'W' },
        ]),
      },
      {
        id: 'g2',
        range: 1,
        frames: [
          { x: 2, y: 1, dir: 'N' },
          { x: 2, y: 1, dir: 'E' },
          { x: 2, y: 1, dir: 'S' },
          { x: 2, y: 1, dir: 'W' },
        ],
      },
    ],
    plantSlots: [{ x: 3, y: 4 }, { x: 1, y: 1 }, { x: 4, y: 4 }],
  },
  {
    id: 'f2_double_beam',
    tier: 2,
    title: 'Laser Arcade',
    hint: 'Bonus ruby sits behind pulsing beams. Worth the detours?',
    start: { x: 0, y: 3 },
    exit: { x: 5, y: 2 },
    loot: { x: 4, y: 4 },
    bonus: { x: 1, y: 0 },
    walls: [
      { x: 1, y: 2 },
      { x: 3, y: 1 },
      { x: 3, y: 3 },
    ],
    vents: [{ a: { x: 0, y: 5 }, b: { x: 5, y: 0 } }],
    lasers: [
      { x: 2, y: 2, period: 2, onSteps: [0] },
      { x: 2, y: 4, period: 2, onSteps: [1] },
      { x: 4, y: 2, period: 3, onSteps: [0] },
    ],
    guards: [
      {
        id: 'g1',
        range: 1,
        frames: pingPong([
          { x: 2, y: 0, dir: 'E' },
          { x: 3, y: 0, dir: 'E' },
          { x: 4, y: 0, dir: 'W' },
        ]),
      },
    ],
    plantSlots: [{ x: 1, y: 4 }, { x: 4, y: 1 }, { x: 2, y: 5 }],
  },
  {
    id: 'f2_rotating_gallery',
    tier: 2,
    title: 'Rotating Gallery',
    hint: 'Two sentries sweep the center ring on opposite beats.',
    start: { x: 0, y: 0 },
    exit: { x: 5, y: 5 },
    loot: { x: 4, y: 1 },
    bonus: { x: 1, y: 4 },
    walls: [
      { x: 2, y: 2 },
      { x: 3, y: 3 },
      { x: 1, y: 2 },
    ],
    vents: [{ a: { x: 0, y: 3 }, b: { x: 3, y: 0 } }],
    lasers: [{ x: 4, y: 3, period: 2, onSteps: [1] }],
    guards: [
      {
        id: 'g1',
        range: 2,
        frames: [
          { x: 3, y: 1, dir: 'S' },
          { x: 3, y: 1, dir: 'W' },
          { x: 3, y: 1, dir: 'N' },
          { x: 3, y: 1, dir: 'E' },
        ],
      },
      {
        id: 'g2',
        range: 1,
        frames: [
          { x: 2, y: 4, dir: 'N' },
          { x: 2, y: 4, dir: 'E' },
          { x: 2, y: 4, dir: 'S' },
          { x: 2, y: 4, dir: 'W' },
        ],
      },
    ],
    plantSlots: [{ x: 4, y: 4 }, { x: 1, y: 1 }, { x: 3, y: 5 }],
  },
  {
    id: 'f2_split_corridor',
    tier: 2,
    title: 'Split Wing',
    hint: 'North lane is slow and safe; south vent cuts straight across.',
    start: { x: 0, y: 2 },
    exit: { x: 5, y: 3 },
    loot: { x: 3, y: 5 },
    bonus: { x: 4, y: 0 },
    walls: [
      { x: 2, y: 1 },
      { x: 2, y: 2 },
      { x: 2, y: 3 },
      { x: 4, y: 2 },
    ],
    vents: [{ a: { x: 1, y: 4 }, b: { x: 4, y: 4 } }],
    lasers: [{ x: 3, y: 1, period: 2, onSteps: [0] }],
    guards: [
      {
        id: 'g1',
        range: 1,
        frames: pingPong([
          { x: 1, y: 0, dir: 'E' },
          { x: 2, y: 0, dir: 'E' },
          { x: 3, y: 0, dir: 'W' },
        ]),
      },
      {
        id: 'g2',
        range: 1,
        frames: pingPong([
          { x: 3, y: 3, dir: 'S' },
          { x: 3, y: 4, dir: 'N' },
        ]),
      },
    ],
    plantSlots: [{ x: 1, y: 1 }, { x: 4, y: 1 }, { x: 0, y: 4 }],
  },
  {
    id: 'f2_watchtower',
    tier: 2,
    title: 'The Watchtower',
    hint: 'Long-range beam sweeps 2 tiles. Duck behind masonry pillars.',
    start: { x: 2, y: 5 },
    exit: { x: 2, y: 0 },
    loot: { x: 5, y: 2 },
    bonus: { x: 0, y: 2 },
    walls: [
      { x: 1, y: 2 },
      { x: 3, y: 2 },
      { x: 2, y: 4 },
    ],
    vents: [{ a: { x: 0, y: 4 }, b: { x: 5, y: 4 } }],
    lasers: [{ x: 4, y: 1, period: 2, onSteps: [1] }],
    guards: [
      {
        id: 'g1',
        range: 2,
        frames: [
          { x: 2, y: 2, dir: 'N' },
          { x: 2, y: 2, dir: 'E' },
          { x: 2, y: 2, dir: 'S' },
          { x: 2, y: 2, dir: 'W' },
        ],
      },
    ],
    plantSlots: [{ x: 1, y: 4 }, { x: 3, y: 4 }, { x: 4, y: 0 }],
  },

  // === TIER 3 (Floor 3: Vault Core Finale) ===
  {
    id: 'f3_crown_vault',
    tier: 3,
    title: 'Crown Vault',
    hint: 'Final vault. Twin patrols guard the central diamond.',
    start: { x: 0, y: 5 },
    exit: { x: 5, y: 0 },
    loot: { x: 2, y: 2 },
    bonus: { x: 5, y: 5 },
    walls: [
      { x: 1, y: 1 },
      { x: 4, y: 4 },
      { x: 2, y: 4 },
      { x: 3, y: 1 },
    ],
    vents: [{ a: { x: 0, y: 1 }, b: { x: 4, y: 5 } }],
    lasers: [
      { x: 3, y: 2, period: 2, onSteps: [0] },
      { x: 2, y: 3, period: 2, onSteps: [1] },
    ],
    guards: [
      {
        id: 'g1',
        range: 2,
        frames: pingPong([
          { x: 1, y: 2, dir: 'S' },
          { x: 1, y: 3, dir: 'E' },
          { x: 1, y: 4, dir: 'N' },
        ]),
      },
      {
        id: 'g2',
        range: 1,
        frames: pingPong([
          { x: 4, y: 1, dir: 'S' },
          { x: 4, y: 2, dir: 'S' },
          { x: 4, y: 3, dir: 'N' },
        ]),
      },
    ],
    plantSlots: [{ x: 0, y: 3 }, { x: 3, y: 5 }, { x: 5, y: 2 }],
  },
  {
    id: 'f3_laser_lattice',
    tier: 3,
    title: 'Laser Lattice',
    hint: 'Rhythmic beams crisscross the core. Wait 1 beat to slip past.',
    start: { x: 0, y: 0 },
    exit: { x: 5, y: 5 },
    loot: { x: 1, y: 4 },
    bonus: { x: 4, y: 1 },
    walls: [
      { x: 2, y: 1 },
      { x: 3, y: 4 },
      { x: 1, y: 2 },
    ],
    vents: [{ a: { x: 0, y: 4 }, b: { x: 5, y: 1 } }],
    lasers: [
      { x: 2, y: 2, period: 2, onSteps: [0] },
      { x: 2, y: 3, period: 2, onSteps: [1] },
      { x: 3, y: 2, period: 2, onSteps: [1] },
      { x: 3, y: 3, period: 2, onSteps: [0] },
    ],
    guards: [
      {
        id: 'g1',
        range: 2,
        frames: pingPong([
          { x: 4, y: 2, dir: 'W' },
          { x: 4, y: 3, dir: 'W' },
          { x: 4, y: 4, dir: 'N' },
        ]),
      },
    ],
    plantSlots: [{ x: 1, y: 1 }, { x: 2, y: 5 }, { x: 4, y: 0 }],
  },
  {
    id: 'f3_pinwheel',
    tier: 3,
    title: 'Pinwheel Sanctum',
    hint: 'Two rotating sentries create blind pockets every fourth beat.',
    start: { x: 0, y: 3 },
    exit: { x: 5, y: 3 },
    loot: { x: 2, y: 0 },
    bonus: { x: 3, y: 5 },
    walls: [
      { x: 2, y: 2 },
      { x: 3, y: 3 },
      { x: 4, y: 1 },
    ],
    vents: [{ a: { x: 1, y: 5 }, b: { x: 4, y: 0 } }],
    lasers: [{ x: 2, y: 4, period: 2, onSteps: [0] }],
    guards: [
      {
        id: 'g1',
        range: 2,
        frames: [
          { x: 1, y: 1, dir: 'E' },
          { x: 1, y: 1, dir: 'S' },
          { x: 1, y: 1, dir: 'W' },
          { x: 1, y: 1, dir: 'N' },
        ],
      },
      {
        id: 'g2',
        range: 2,
        frames: [
          { x: 4, y: 4, dir: 'W' },
          { x: 4, y: 4, dir: 'N' },
          { x: 4, y: 4, dir: 'E' },
          { x: 4, y: 4, dir: 'S' },
        ],
      },
    ],
    plantSlots: [{ x: 0, y: 1 }, { x: 5, y: 5 }, { x: 3, y: 1 }],
  },
  {
    id: 'f3_switchback',
    tier: 3,
    title: 'Switchback Vault',
    hint: 'Cut through the inner vent or weave past the hall patrol.',
    start: { x: 0, y: 5 },
    exit: { x: 5, y: 5 },
    loot: { x: 2, y: 0 },
    bonus: { x: 5, y: 0 },
    walls: [
      { x: 1, y: 1 },
      { x: 1, y: 3 },
      { x: 1, y: 4 },
      { x: 4, y: 2 },
      { x: 4, y: 4 },
    ],
    vents: [{ a: { x: 0, y: 2 }, b: { x: 5, y: 2 } }],
    lasers: [{ x: 3, y: 4, period: 2, onSteps: [1] }],
    guards: [
      {
        id: 'g1',
        range: 1,
        frames: pingPong([
          { x: 2, y: 2, dir: 'E' },
          { x: 3, y: 2, dir: 'E' },
          { x: 3, y: 3, dir: 'W' },
        ]),
      },
      {
        id: 'g2',
        range: 1,
        frames: pingPong([
          { x: 2, y: 1, dir: 'E' },
          { x: 3, y: 1, dir: 'W' },
        ]),
      },
    ],
    plantSlots: [{ x: 0, y: 0 }, { x: 2, y: 5 }, { x: 4, y: 1 }],
  },
  {
    id: 'f3_inner_sanctum',
    tier: 3,
    title: 'Inner Sanctum',
    hint: 'Last floor! Grab the diamond and slip out the north hatch.',
    start: { x: 2, y: 5 },
    exit: { x: 3, y: 0 },
    loot: { x: 5, y: 3 },
    bonus: { x: 0, y: 1 },
    walls: [
      { x: 1, y: 3 },
      { x: 2, y: 1 },
      { x: 4, y: 2 },
      { x: 3, y: 4 },
    ],
    vents: [{ a: { x: 0, y: 5 }, b: { x: 5, y: 0 } }],
    lasers: [
      { x: 2, y: 3, period: 2, onSteps: [0] },
      { x: 4, y: 4, period: 3, onSteps: [1] },
    ],
    guards: [
      {
        id: 'g1',
        range: 2,
        frames: pingPong([
          { x: 3, y: 1, dir: 'S' },
          { x: 3, y: 2, dir: 'E' },
          { x: 3, y: 3, dir: 'N' },
        ]),
      },
      {
        id: 'g2',
        range: 1,
        frames: [
          { x: 1, y: 2, dir: 'N' },
          { x: 1, y: 2, dir: 'E' },
          { x: 1, y: 2, dir: 'S' },
          { x: 1, y: 2, dir: 'W' },
        ],
      },
    ],
    plantSlots: [{ x: 0, y: 3 }, { x: 5, y: 5 }, { x: 1, y: 0 }],
  },
];

export const HOUSE_RAID_PRESETS: Array<{
  id: string;
  titlePreset: string;
  author: string;
  motifId: string;
  mirrorX: boolean;
  extraLaser?: LaserSpec;
}> = [
  {
    id: 'house_mint_01',
    titlePreset: 'The Velvet Ledger',
    author: 'House Architect',
    motifId: 'f2_vent_bypass',
    mirrorX: true,
    extraLaser: { x: 4, y: 4, period: 2, onSteps: [1] },
  },
  {
    id: 'house_mint_02',
    titlePreset: 'Clockwork Treasury',
    author: 'House Architect',
    motifId: 'f3_pinwheel',
    mirrorX: false,
  },
  {
    id: 'house_mint_03',
    titlePreset: 'Midnight Mint',
    author: 'House Architect',
    motifId: 'f3_laser_lattice',
    mirrorX: true,
  },
  {
    id: 'house_mint_04',
    titlePreset: 'Obsidian Annex',
    author: 'House Architect',
    motifId: 'f2_rotating_gallery',
    mirrorX: true,
  },
];

export const PRESET_VAULT_TITLES = [
  'The Brass Annex',
  'Midnight Safehouse',
  'Silent Corridor',
  'Velvet Vault',
  'Shadow Switchback',
  'Copper Treasury',
] as const;

export function buildFloorFromMotif(
  motif: MotifTemplate,
  floorIndex: 1 | 2 | 3,
  options: { mirrorX?: boolean; mirrorY?: boolean; extraLasers?: LaserSpec[]; extraGuards?: GuardSpec[] } = {}
): Omit<FloorConfig, 'par' | 'minMovesWithBonus' | 'distinctRoutes' | 'houseGhost'> {
  const size = 6;
  const mx = Boolean(options.mirrorX);
  const my = Boolean(options.mirrorY);

  const tx = (p: Point): Point => ({
    x: mx ? size - 1 - p.x : p.x,
    y: my ? size - 1 - p.y : p.y,
  });

  const td = (d: Direction): Direction => {
    let out = d;
    if (mx && (out === 'E' || out === 'W')) out = out === 'E' ? 'W' : 'E';
    if (my && (out === 'N' || out === 'S')) out = out === 'N' ? 'S' : 'N';
    return out;
  };

  return {
    floorIndex,
    motifId: motif.id,
    title: motif.title,
    hint: motif.hint,
    size: 6,
    start: tx(motif.start),
    exit: tx(motif.exit),
    loot: tx(motif.loot),
    bonus: motif.bonus ? tx(motif.bonus) : null,
    walls: motif.walls.map(tx),
    vents: motif.vents.map((v) => ({ a: tx(v.a), b: tx(v.b) })),
    lasers: [
      ...motif.lasers.map((l) => ({ ...l, ...tx(l) })),
      ...(options.extraLasers ?? []),
    ],
    guards: [
      ...motif.guards.map((g) => ({
        ...g,
        frames: g.frames.map((f) => ({ ...tx(f), dir: td(f.dir) })),
      })),
      ...(options.extraGuards ?? []),
    ],
    plantSlots: motif.plantSlots.map(tx),
  };
}
