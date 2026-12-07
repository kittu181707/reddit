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
    <g
      transform={
        flipX ? `translate(${cx * 2}, 0) scale(-1, 1)` : undefined
      }
    >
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
