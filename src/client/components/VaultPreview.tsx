import type { VaultLayout } from '../../shared/layout';

export function VaultPreview({ layout }: { layout: VaultLayout }) {
  const cell = 20;
  const wall = (x: number, y: number) =>
    layout.walls.some((p) => p.x === x && p.y === y);
  return (
    <svg
      viewBox="0 0 160 160"
      className="w-full bg-[#080c14]"
      shapeRendering="crispEdges"
      role="img"
      aria-label="Today's 8 by 8 vault preview"
    >
      {Array.from({ length: 64 }, (_, i) => {
        const x = i % 8;
        const y = Math.floor(i / 8);
        return (
          <rect
            key={i}
            x={x * cell + 1}
            y={y * cell + 1}
            width={cell - 2}
            height={cell - 2}
            fill={wall(x, y) ? '#415269' : '#172436'}
          />
        );
      })}
      {layout.lasers.map((laser, i) => (
        <rect
          key={`l-${i}`}
          x={laser.x * cell + 4}
          y={laser.y * cell + 4}
          width={cell - 8}
          height={cell - 8}
          fill="#f43f5e"
        />
      ))}
      {layout.vents.flatMap((vent, i) =>
        [vent.a, vent.b].map((p, j) => (
          <rect
            key={`v-${i}-${j}`}
            x={p.x * cell + 5}
            y={p.y * cell + 5}
            width={cell - 10}
            height={cell - 10}
            fill="#2dd4bf"
          />
        ))
      )}
      <rect
        x={layout.loot.x * cell + 6}
        y={layout.loot.y * cell + 6}
        width={cell - 12}
        height={cell - 12}
        fill="#67e8f9"
      />
      <rect
        x={layout.start.x * cell + 6}
        y={layout.start.y * cell + 6}
        width={cell - 12}
        height={cell - 12}
        fill="#f5ebd6"
      />
      <rect
        x={layout.exit.x * cell + 4}
        y={layout.exit.y * cell + 4}
        width={cell - 8}
        height={cell - 8}
        fill="#153c30"
        stroke="#86efac"
        strokeWidth="2"
      />
    </svg>
  );
}
