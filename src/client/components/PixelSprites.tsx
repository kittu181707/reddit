import { memo, useMemo } from 'react';
import type { Direction } from '../../shared/types';
import { getPoliceTorchPose } from '../policeLight';
import {
  COP_GRID,
  COP_PALETTE,
  DOG_GRID,
  DOG_PALETTE,
  THIEF_GRID,
  THIEF_PALETTE,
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

export const PixelSprite = memo(function PixelSprite({
  grid,
  palette,
  cx,
  cy,
  px,
  flipX = false,
}: PixelSpriteProps) {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  const scaleX = flipX ? -px : px;
  const left = cx - (width * scaleX) / 2;
  const top = cy - (height * px) / 2;
  const paths = useMemo(() => {
    const byColor = new Map<string, string>();
    for (const { x, y, w, fill } of buildRuns(grid, palette)) {
      byColor.set(fill, `${byColor.get(fill) ?? ''}M${x} ${y}h${w}v1h${-w}Z`);
    }
    return [...byColor];
  }, [grid, palette]);

  return (
    <g
      transform={`translate(${left} ${top}) scale(${scaleX} ${px})`}
      shapeRendering="crispEdges"
    >
      {paths.map(([fill, d]) => (
        <path key={fill} d={d} fill={fill} />
      ))}
    </g>
  );
});

type HeistCharacterProps = {
  kind: 'cop' | 'thief' | 'dog';
  facing: Direction;
  cx: number;
  cy: number;
  px: number;
};

const characterArt = {
  cop: { grid: COP_GRID, palette: COP_PALETTE },
  thief: { grid: THIEF_GRID, palette: THIEF_PALETTE },
  dog: { grid: DOG_GRID, palette: DOG_PALETTE },
};

export const HeistCharacter = memo(function HeistCharacter({
  kind,
  facing,
  cx,
  cy,
  px,
}: HeistCharacterProps) {
  return (
    <g data-actor={kind} data-facing={facing}>
      <PixelSprite
        {...characterArt[kind]}
        cx={cx}
        cy={cy}
        px={px}
        flipX={facing === 'W'}
      />
      {kind === 'cop' && (
        <PoliceTorch facing={facing} cx={cx} cy={cy} px={px} />
      )}
    </g>
  );
});

type PoliceTorchProps = Omit<HeistCharacterProps, 'kind'>;

export const PoliceTorch = ({ facing, cx, cy, px }: PoliceTorchProps) => {
  const pose = getPoliceTorchPose(cx, cy, facing, px);
  return (
    <g
      transform={`translate(${pose.x}, ${pose.y}) rotate(${pose.angle}) scale(${pose.scale})`}
      data-torch-facing={facing}
      data-lens-x={pose.lensX}
      data-lens-y={pose.lensY}
    >
      <rect
        x="-4"
        y="-8"
        width="8"
        height="14"
        fill="#1b293a"
        stroke="#06101d"
        strokeWidth="2"
      />
      <rect x="-2" y="-5" width="4" height="8" fill="#607085" />
      <rect x="-4" y="-11" width="8" height="3" fill="#f0bb8e" />
      <rect
        x="-5"
        y="-15"
        width="10"
        height="6"
        fill="#8b9aad"
        stroke="#06101d"
        strokeWidth="2"
      />
      <rect x="-4" y="-16" width="8" height="4" fill="#fff2b0" />
      <rect x="-2" y="-16" width="4" height="2" fill="#ffffff" />
    </g>
  );
};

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
