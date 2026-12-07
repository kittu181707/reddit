export const COP_PALETTE: Readonly<Record<string, string>> = {
  k: '#091124',
  b: '#1d4ed8',
  B: '#3b82f6',
  d: '#172554',
  g: '#fbbf24',
  h: '#6b211a',
  s: '#e8a87c',
  p: '#c97b53',
  H: '#93c5fd',
};

export const COP_GRID: readonly string[] = [
  '.....kkkkkk.....',
  '....kBBggBBk....',
  '...kBBBggBBBk...',
  '...kkkkkkkkkk...',
  '...khhsssshhk...',
  '..khhsksskshhk..',
  '..khhsksskshhk..',
  '..khhsspssshhk..',
  '...kkbbbbbbkk...',
  '..kbbBBBBbbgBk..',
  '.ksbbBBBBbbbbsk.',
  '.kskkkkgkkkkksk.',
  '...kddddddddk...',
  '...kdddkkdddk...',
  '...kddk..kddk...',
  '...kkk....kkk...',
];

// Overhead actors face north. The cap crown, shoulders, equipment and boots
// remain visible as the complete silhouette turns with its map direction.
export const COP_TOPDOWN_GRID: readonly string[] = [
  '....................',
  '.......kkkkkk.......',
  '......kbbbbbbk......',
  '.....kBBggBBBBk.....',
  '.....kBBHHBBBBk.....',
  '.....kbBHHBBBbk.....',
  '.....kbBBBBBBbk.....',
  '.....kbbbbbbbbk.....',
  '......kkkkkkkk......',
  '...kkkbbbbbbbbkkk...',
  '..kbBBkdBBBBdkBBbk..',
  '.kbBBBkdBBBBdkBBBbk.',
  '.ksBBbkdBBBBdkbBBsk.',
  '.kspBbkkkkkkkkbBpsk.',
  '..kppkdbbbbbbdkppk..',
  '...kkkddddddddkkk...',
  '.....kddddddddk.....',
  '......kddkkddk......',
  '......kkk..kkk......',
  '....................',
];

export const THIEF_PALETTE: Readonly<Record<string, string>> = {
  k: '#091124',
  d: '#1e293b',
  t: '#334155',
  w: '#f8fafc',
  s: '#e8a87c',
  p: '#c97b53',
  g: '#94a3b8',
  c: '#78513b',
  C: '#c99a61',
  a: '#f0d39a',
};

export const THIEF_GRID: readonly string[] = [
  '....kkkkkkkk....',
  '...kddddddddk...',
  '...kttttttttk...',
  '...kddddddddk...',
  '...kkkkkkkkkk...',
  '..kskwkppkwksk..',
  '..kskwksskwksk..',
  '...ksspspsssk...',
  '...kkwwwwwwkk...',
  '..kddwwwwwwddk..',
  '.kswwwwwwwwwwsk.',
  '.kskddddddddksk.',
  '...kwwwwwwwwk...',
  '...kdddkkdddk...',
  '...kddk..kddk...',
  '...kkk....kkk...',
];

export const THIEF_TOPDOWN_GRID: readonly string[] = [
  '....................',
  '.......kkkkkk.......',
  '......kttttttk......',
  '.....ktgggttttk.....',
  '.....ktgggttttk.....',
  '.....kttttttttk.....',
  '.....kddddddddk.....',
  '.....kddddddddk.....',
  '......kkkkkkkk......',
  '...kkkwwwwwwwwkkk...',
  '..kwwwkddddddkwwwk..',
  '.kdwwwkcCCCCckwwwdk.',
  '.ksdddkcCaCCckdddsk.',
  '.kspwwkcCCCCckwwpsk.',
  '..kppkcccccccckppk..',
  '...kkkddddddddkkk...',
  '.....kddddddddk.....',
  '......kddkkddk......',
  '......kkk..kkk......',
  '....................',
];

export const DIAMOND_PALETTE: Readonly<Record<string, string>> = {
  k: '#091124',
  W: '#ecfeff',
  c: '#67e8f9',
  C: '#06b6d4',
  D: '#0e7490',
};

export const DIAMOND_GRID: readonly string[] = [
  '...kkkkkkkk...',
  '..kWWccccWWk..',
  '.kWWccccccWWk.',
  'kWWccccccccWWk',
  'kccWWWWWWWWcck',
  '.kcCCCCCCCCDk.',
  '..kcCCCCCCDk..',
  '...kcCCCCDk...',
  '....kcCCDk....',
  '.....kCDk.....',
  '......kk......',
];

export const RUBY_PALETTE: Readonly<Record<string, string>> = {
  k: '#091124',
  W: '#fff1f2',
  r: '#fb7185',
  R: '#e11d48',
  d: '#9f1239',
};

export const RUBY_GRID: readonly string[] = [
  '..kkkkkk..',
  '.kWWrrWWk.',
  'kWrrrrrrWk',
  'krRRRRRRdk',
  '.kRRRRRdk.',
  '..kRRRdk..',
  '...kRdk...',
  '....kk....',
];
