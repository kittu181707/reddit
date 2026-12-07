import type { Direction } from '../../shared/types';
import {
  COP_PALETTE,
  COP_TOPDOWN_GRID,
  THIEF_PALETTE,
  THIEF_TOPDOWN_GRID,
} from './pixelData';

type PixelRect = {
  x: number;
  y: number;
  w: number;
  fill: string;
};

function buildRuns(
  grid: readonly string[],
  palette: Readonly<Record<string, string>>
): PixelRect[] {
  const rects: PixelRect[] = [];
  for (let y = 0; y < grid.length; y++) {
    const row = grid[y] ?? '';
    let x = 0;
    while (x < row.length) {
      const ch = row[x]!;
      const fill = palette[ch];
      if (!fill) {
        x += 1;
        continue;
      }
      let end = x + 1;
      while (end < row.length && row[end] === ch) {
        end += 1;
      }
      rects.push({ x, y, w: end - x, fill });
      x = end;
    }
  }
  return rects;
}

type PixelSpriteProps = {
  grid: readonly string[];
  palette: Readonly<Record<string, string>>;
  cx: number;
  cy: number;
  px: number;
  flipX?: boolean;
};

export const PixelSprite = ({
  grid,
  palette,
  cx,
  cy,
  px,
  flipX = false,
}: PixelSpriteProps) => {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  const left = cx - (width * px) / 2;
  const top = cy - (height * px) / 2;
  const runs = buildRuns(grid, palette);

  return (
    <g transform={flipX ? `translate(${cx * 2}, 0) scale(-1, 1)` : undefined}>
      {runs.map((r, idx) => (
        <rect
          key={idx}
          x={left + r.x * px}
          y={top + r.y * px}
          width={r.w * px}
          height={px}
          fill={r.fill}
          shapeRendering="crispEdges"
        />
      ))}
    </g>
  );
};

const FACING_ANGLE: Readonly<Record<Direction, number>> = {
  N: 0,
  E: 90,
  S: 180,
  W: 270,
};

type TopDownCharacterProps = {
  kind: 'cop' | 'thief';
  facing: Direction;
  cx: number;
  cy: number;
  px: number;
};

export const TopDownCharacter = ({
  kind,
  facing,
  cx,
  cy,
  px,
}: TopDownCharacterProps) => (
  <g
    transform={`rotate(${FACING_ANGLE[facing]}, ${cx}, ${cy})`}
    data-actor={kind}
    data-facing={facing}
  >
    <PixelSprite
      grid={kind === 'cop' ? COP_TOPDOWN_GRID : THIEF_TOPDOWN_GRID}
      palette={kind === 'cop' ? COP_PALETTE : THIEF_PALETTE}
      cx={cx}
      cy={cy}
      px={px}
    />
  </g>
);

const FLAME_PALETTE: Readonly<Record<string, string>> = {
  o: '#e85d3f',
  y: '#f59e0b',
  w: '#fde68a',
};

const FLAME_GRID: readonly string[] = [
  '...o...',
  '..ooo..',
  '..ooo..',
  '.ooyoo.',
  '.oywyo.',
  'oywwwyo',
  '.oywyo.',
  '..ooo..',
];

type PixelFlameProps = {
  size?: number;
  className?: string;
};

export const PixelFlame = ({ size = 10, className }: PixelFlameProps) => {
  const width = FLAME_GRID[0]?.length ?? 0;
  const height = FLAME_GRID.length;
  const runs = buildRuns(FLAME_GRID, FLAME_PALETTE);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={size}
      height={(size * height) / width}
      className={className}
      shapeRendering="crispEdges"
      aria-hidden="true"
      style={{ display: 'inline-block', verticalAlign: '-1px' }}
    >
      {runs.map((r, idx) => (
        <rect key={idx} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
      ))}
    </svg>
  );
};
