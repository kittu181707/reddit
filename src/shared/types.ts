export type Direction = 'N' | 'E' | 'S' | 'W';

export type Point = {
  x: number;
  y: number;
};

export type GuardFrame = {
  x: number;
  y: number;
  dir: Direction;
};

export type GuardSpec = {
  id: string;
  range: 1 | 2;
  frames: GuardFrame[];
};

export type LaserSpec = {
  x: number;
  y: number;
  period: number;
  onSteps: number[];
};

export type VentPair = {
  a: Point;
  b: Point;
};

export type DailyModifierId =
  | 'standard'
  | 'laser_surge'
  | 'tight_patrol'
  | 'vent_heatwave'
  | 'bonus_rush';

export type DailyModifier = {
  id: DailyModifierId;
  label: string;
  description: string;
};

export type FloorConfig = {
  floorIndex: 1 | 2 | 3;
  motifId: string;
  title: string;
  hint: string;
  size: 6;
  start: Point;
  exit: Point;
  loot: Point;
  bonus: Point | null;
  walls: Point[];
  vents: VentPair[];
  lasers: LaserSpec[];
  guards: GuardSpec[];
  par: number;
  minMovesWithBonus: number | null;
  distinctRoutes: number;
  plantSlots: Point[];
  houseGhost: Point[];
};

export type DailyHeist = {
  dayKey: string;
  caseNumber: number;
  codename: string;
  modifier: DailyModifier;
  floors: [FloorConfig, FloorConfig, FloorConfig];
};

export type TrapPieceKind = 'laser_even' | 'laser_odd' | 'sentry_spin';

export type PlantedTrap = {
  id: string;
  dayKey: string;
  floorIndex: 2 | 3;
  slot: Point;
  piece: TrapPieceKind;
  author: string;
  catches: number;
  attempts: number;
};

export type RaidVault = {
  id: string;
  titlePreset: string;
  author: string;
  isHouse: boolean;
  floor: FloorConfig;
  clears: number;
  attempts: number;
};

export type FloorOutcome = {
  floorIndex: 1 | 2 | 3;
  cleared: boolean;
  moves: number;
  par: number;
  gotBonus: boolean;
  heatAdded: number;
  usedVent: boolean;
  caughtAt: Point | null;
  route: Point[];
};

export type DayStats = {
  dayKey: string;
  totalRuns: number;
  totalClears: number;
  floor1Clears: number;
  ventUsers: number;
  bonusCollectors: number;
  avgMoves: number;
  topHotspot: Point | null;
  topHotspotPct: number;
  isSeededBaseline: boolean;
};

export type Grade = 'S' | 'A' | 'B' | 'C';
