import {
  createInitialPlayState,
  directionBetween,
  DIR_DELTA,
  samePoint,
  stepFloor,
} from './engine';
import {
  asFloor,
  emptyLayout,
  parseLayout,
  PRESET_VAULT_TITLES,
  validateSolution,
} from './layout';
import type { VaultLayout } from './layout';
import { layoutHash, validateVaultForPublish, type Difficulty } from './race';
import type { PublicUser } from './raceApi';
import type { Direction, Point, SecurityTile } from './types';

export type CrewVault = {
  id: string;
  title: string;
  author: PublicUser;
  layout: VaultLayout;
  solution: Point[];
  solutionRoute: Point[];
  difficulty: Difficulty;
  par: number;
  metrics: {
    optimalSolutions: number;
    nearOptimalSolutions: number;
    decoyBranches: number;
  };
  hash: string;
};

const CREW_AUTHOR: PublicUser = {
  id: 'crew_vaultline',
  username: 'Vaultline Crew',
};

// Each Crew blueprint includes a recorded escape. '.' in a route means wait.
const blueprints = [
  {
    rows: [
      'GS......',
      '#######.',
      '.D..L...',
      '.#######',
      '....X...',
      '.#####.#',
      '........',
      '........',
    ],
    escape: 'EEEEEESSWWWWWWWSSEEEE',
  },
  {
    rows: [
      'G..S....',
      '#######.',
      '.D..L...',
      '.##.####',
      '......X.',
      '.######.',
      '........',
      '........',
    ],
    escape: 'EEEESSWWWWWWEESSEEE',
  },
  {
    rows: [
      'G....S..',
      '###.###.',
      '.D..L...',
      '.#######',
      '.......X',
      '.######.',
      '........',
      '........',
    ],
    escape: 'WWSSWWWSSEEEEEEE',
  },
  {
    rows: [
      'G..S....',
      '#.#####.',
      '.D...l..',
      '.#######',
      '.......X',
      '.######.',
      '........',
      '........',
    ],
    escape: 'WWSSWSSEEEEEEE',
  },
  {
    rows: [
      'G..X....',
      '#######.',
      '.D..l...',
      '.##.####',
      '........',
      '.#####.#',
      'S.......',
      '........',
    ],
    escape: '.NNNNEEEEEEENNWWWW',
  },
  {
    rows: [
      'G.a...X.',
      '#######.',
      '.D..L...',
      '.#######',
      '........',
      '.######.',
      '......aS',
      '........',
    ],
    escape: 'NNWWWWWWWNNEEEEEEENNW',
  },
  {
    rows: [
      'G...S...',
      '#######.',
      '.D..L...',
      '.###.###',
      '........',
      '.#.#####',
      '..X.....',
      '........',
    ],
    escape: 'EEESSWWWWWWWSSEESS',
  },
  {
    rows: [
      'G......X',
      '#######.',
      '.D..l...',
      '.#######',
      '........',
      '.#####.#',
      '..S.....',
      '........',
    ],
    escape: '.WWNNNNEEEEEEENN',
  },
  {
    rows: [
      'GS......',
      '###g###.',
      '.D..L...',
      '.##g#g##',
      '.......X',
      '.#####.#',
      '........',
      '........',
    ],
    escape: 'EEEEEESSWWWWWWWSSEEEEEEE',
  },
  {
    rows: [
      'G....S..',
      '##.####.',
      '.D......',
      '.#######',
      '.......a',
      '.######.',
      '..a....X',
      '........',
    ],
    escape: 'WWWSSWWSSSSEESS',
  },
];

// The updated rooms keep each authored escape valid. Revision IDs keep times
// for the older rooms and for the new patrol layouts on separate boards.
const securityUpgrades: SecurityTile[][] = [
  [
    { x: 3, y: 4, kind: 'shutter' },
    { x: 2, y: 0, kind: 'turnstile', dir: 'E' },
    { x: 5, y: 2, kind: 'plate' },
  ],
  [
    { x: 5, y: 4, kind: 'shutter' },
    { x: 4, y: 0, kind: 'turnstile', dir: 'E' },
    { x: 6, y: 2, kind: 'plate' },
  ],
  [
    { x: 6, y: 4, kind: 'shutter' },
    { x: 4, y: 0, kind: 'turnstile', dir: 'W' },
    { x: 0, y: 4, kind: 'plate' },
  ],
  [
    { x: 6, y: 4, kind: 'shutter' },
    { x: 2, y: 0, kind: 'turnstile', dir: 'W' },
    { x: 1, y: 4, kind: 'plate' },
  ],
  [
    { x: 4, y: 0, kind: 'shutter' },
    { x: 0, y: 5, kind: 'turnstile', dir: 'N' },
    { x: 6, y: 2, kind: 'plate' },
  ],
  [
    { x: 7, y: 0, kind: 'shutter' },
    { x: 7, y: 5, kind: 'turnstile', dir: 'N' },
    { x: 0, y: 3, kind: 'plate' },
  ],
  [
    { x: 2, y: 5, kind: 'shutter' },
    { x: 5, y: 0, kind: 'turnstile', dir: 'E' },
    { x: 3, y: 2, kind: 'plate' },
  ],
  [
    { x: 7, y: 1, kind: 'shutter' },
    { x: 1, y: 6, kind: 'turnstile', dir: 'W' },
    { x: 2, y: 2, kind: 'plate' },
  ],
  [
    { x: 6, y: 4, kind: 'shutter' },
    { x: 2, y: 0, kind: 'turnstile', dir: 'E' },
    { x: 3, y: 2, kind: 'plate' },
  ],
  [
    { x: 7, y: 5, kind: 'shutter' },
    { x: 4, y: 0, kind: 'turnstile', dir: 'W' },
    { x: 0, y: 3, kind: 'plate' },
  ],
];

function parseBlueprint(
  rows: string[],
  security?: SecurityTile[]
): VaultLayout {
  const draft = emptyLayout();
  const vent: Point[] = [];
  const patrolTiles: Point[] = [];
  for (const [y, row] of rows.entries()) {
    for (const [x, tile] of [...row].entries()) {
      const point = { x, y };
      if (tile === '#') draft.walls.push(point);
      if (tile === 'S') draft.start = point;
      if (tile === 'D') draft.loot = point;
      if (tile === 'X') draft.exit = point;
      if (tile === 'a') vent.push(point);
      if (tile === 'L')
        draft.lasers.push({ ...point, period: 3, onSteps: [1] });
      if (tile === 'l')
        draft.lasers.push({ ...point, period: 2, onSteps: [0] });
      if (tile === 'G' || tile === 'g') {
        const directions: Direction[] = tile === 'G' ? ['S', 'N', 'W'] : ['E'];
        const next =
          tile === 'G'
            ? { x, y: y + 1 }
            : { x: x + (x === 3 && y === 3 ? -1 : 1), y };
        if (security) patrolTiles.push(next);
        draft.guards.push({
          id: `guard_${draft.guards.length + 1}`,
          range: 1,
          frames: security
            ? [
                { ...point, dir: directionBetween(point, next) },
                { ...next, dir: directionBetween(next, point) },
              ]
            : directions.map((dir) => ({ ...point, dir })),
        });
      }
    }
  }
  const [a, b] = vent;
  if (a && b) draft.vents.push({ a, b });
  const parsed = parseLayout({
    ...draft,
    security,
    walls: draft.walls.filter(
      (wall) => !patrolTiles.some((tile) => samePoint(wall, tile))
    ),
  });
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.layout;
}

function recordedInputs(layout: VaultLayout, escape: string): Point[] {
  const floor = asFloor(layout);
  let state = createInitialPlayState(floor);
  return [...escape].map((move) => {
    const delta =
      move === 'N' || move === 'E' || move === 'S' || move === 'W'
        ? DIR_DELTA[move]
        : { x: 0, y: 0 };
    const target = { x: state.pos.x + delta.x, y: state.pos.y + delta.y };
    state = stepFloor(floor, state, target).nextState;
    return target;
  });
}

const cached = new Map<boolean, CrewVault[]>();

function loadCrewVaults(revised: boolean): CrewVault[] {
  const existing = cached.get(revised);
  if (existing) return existing;
  const vaults = blueprints.map(({ rows, escape }, index) => {
    const id = `crew_${String(index + 1).padStart(2, '0')}${revised ? '_v2' : ''}`;
    const layout = parseBlueprint(
      rows,
      revised ? securityUpgrades[index]! : undefined
    );
    const proof = validateSolution(layout, recordedInputs(layout, escape));
    if (!proof.ok) throw new Error(`${id}: ${proof.message}`);
    const { ok, message, metrics } = validateVaultForPublish(layout);
    if (!ok || metrics.par === null || !metrics.difficulty)
      throw new Error(`${id}: ${message}`);
    return {
      id,
      title: PRESET_VAULT_TITLES[index]!,
      author: CREW_AUTHOR,
      layout,
      solution: proof.actions,
      solutionRoute: proof.state.route,
      difficulty: metrics.difficulty,
      par: metrics.par,
      metrics: {
        optimalSolutions: metrics.optimalSolutions,
        nearOptimalSolutions: metrics.nearOptimalSolutions,
        decoyBranches: metrics.decoyBranches,
      },
      hash: layoutHash(layout),
    };
  });
  cached.set(revised, vaults);
  return vaults;
}

export function crewVaults(): CrewVault[] {
  return loadCrewVaults(true);
}

export function crewVault(id: string): CrewVault | null {
  return (
    loadCrewVaults(id.endsWith('_v2')).find((vault) => vault.id === id) ?? null
  );
}
