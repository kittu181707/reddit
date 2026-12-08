import type { VaultLayout } from '../../shared/layout';
import { DIR_DELTA } from '../../shared/engine';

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
        <path
          key={`l-${i}`}
          d={`M ${laser.x * cell + 3} ${laser.y * cell + 6} h 14 m -14 4 h 14 m -14 4 h 14`}
          stroke="#f87171"
          strokeWidth="2"
        />
      ))}
      {layout.guards.map((guard) => {
        const { x, y, dir } = guard.frames[0]!;
        const dx = x * cell + 10;
        const dy = y * cell + 10;
        const delta = DIR_DELTA[dir];
        return (
          <g key={guard.id}>
            <circle cx={dx} cy={dy} r="4" fill="#fbbf24" />
            <path
              d={`M ${dx} ${dy} l ${delta.x * 8} ${delta.y * 8}`}
              stroke="#fbbf24"
              strokeWidth="3"
            />
          </g>
        );
      })}
      {layout.vents.flatMap((vent, i) =>
        [vent.a, vent.b].map((p, j) => (
          <path
            key={`v-${i}-${j}`}
            d={`M ${p.x * cell + 4} ${p.y * cell + 6} h 12 m -12 4 h 12 m -12 4 h 12`}
            stroke="#d6d9e6"
            strokeWidth="2"
          />
        ))
      )}
      <path
        d={`M ${layout.loot.x * cell + 10} ${layout.loot.y * cell + 4} l 6 6 -6 6 -6 -6 z`}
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
