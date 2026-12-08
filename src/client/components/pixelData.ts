// Cop and thief sprite grids (15x28 and 14x28 cells). Keep each grid and its
// palette together.
export const COP_PALETTE: Readonly<Record<string, string>> = {
  k: '#02142c',
  d: '#331017',
  b: '#082151',
  B: '#022f5b',
  g: '#662629',
  c: '#1c4281',
  s: '#ca6b52',
  p: '#ec8f27',
  w: '#f1a478',
};

export const COP_GRID: readonly string[] = [
  '..kkcccccccccck',
  '.kccccccpppcccc',
  'kcccccccpppcccc',
  'ccccBBBBBpBBBBk',
  'cckkkkkkkkkkkkk',
  'kkkdBBccccccccc',
  'kgggkkkkkkkkkkk',
  'kggggsssssssskd',
  'gggkwwkwwwwkwkd',
  'gwwkwwkwwwwkwkg',
  'gwwwwwkwwwwkwkg',
  'gddwwwwwwwwwwkg',
  'ggdswwwwsswwskg',
  'ggddswwwwwwskdd',
  'kggkkbBssBkkdd.',
  '.kkccccBkccBk..',
  '.kccccccBcccBk.',
  'kBccBcbcBcppBk.',
  'kccBBcccBccBBk.',
  'ksskBcccBccBsk.',
  'kwwkkkkkppkkswk',
  'kwwwkBBBBBBkswk',
  'kwwskBBBBBBkswk',
  '.kkbBBBkkBBBkk.',
  '..kbBBk.kBBBk..',
  '..kBBBk.kBBBk..',
  '..kkkk..kkkkk..',
  '..kbbk..kBBBBk.',
];

export const THIEF_PALETTE: Readonly<Record<string, string>> = {
  k: '#021624',
  d: '#14212d',
  b: '#1e2f3d',
  B: '#36424e',
  g: '#c57255',
  c: '#c0a48d',
  s: '#e8a478',
  p: '#e7d3b8',
};

export const THIEF_GRID: readonly string[] = [
  '..kbBbBBBBBkk.',
  '.kbBbBbBbBbBBk',
  'kbbbbbbbbbbbbk',
  'kkkkkkkkkkkkkk',
  'bbbBbBbBbBbBbB',
  'bdbbbbbbbbbbbb',
  'kkkkkkkkkkkkkk',
  'kddbbbbbbbbbbk',
  'skkbbpkbbbkpkk',
  'ggkdbpkbsskpkk',
  'gggbbbbsssbbbk',
  'kggsssssggsssk',
  '.kggsssgggssgk',
  '..kggssssssgk.',
  '.kbbkkkkkkkk..',
  'kppccppppppck.',
  'kbbdbbbbbbbdk.',
  'ppckcppppppkck',
  'bbkdbbbbbbbkdk',
  'ppkccppppppkck',
  'bbkkdddddddkdk',
  'ssskbbbbbbbkgk',
  'ssgkbbbddbbkgk',
  'kkkbbbkkbbbkk.',
  '..kbbdk.dbbk..',
  '..kbbkk.dbbk..',
  '..kddk..kkdk..',
  '..kbbb..kbbbk.',
];

export const DOG_PALETTE: Readonly<Record<string, string>> = {
  k: '#100e1a',
  b: '#8f593b',
  t: '#d8a76c',
  w: '#ffdfab',
  z: '#332938',
  c: '#408fc9',
  g: '#f0c66c',
};

export const DOG_GRID: readonly string[] = [
  '...............k..k...',
  '..............kbkktk..',
  '..............kbbttk..',
  '............kkkttttkk.',
  '.kk.........kbttkwttkk',
  '.kbk.......kkbttttttzk',
  '..kbk...kkkbbttttkzzk.',
  '...kbkkkbbbbbbtttkkk..',
  '....kbtbtbbbbbcccck...',
  '....kbttttbbbbbccgk...',
  '.....ktttbbbbbbbbk....',
  '.....kttk.kbttkbkk....',
  '.....kttk..kkkkbkk....',
  '.....kbtk.....kbtk....',
  '.....kkkk.....kkkk....',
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
