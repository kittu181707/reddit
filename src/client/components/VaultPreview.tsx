import type { VaultLayout } from '../../shared/layout';
import { HeistCharacter } from './PixelSprites';
import { SecurityTileArt } from './SecurityTileArt';

function VaultPreview({ layout }: { layout: VaultLayout }) {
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
            fill={wall(x, y) ? '#583249' : '#2d303d'}
          />
        );
      })}
      {(layout.security ?? []).map((tile) => (
        <SecurityTileArt
          key={`${tile.x},${tile.y}`}
          tile={tile}
          x={tile.x * cell + cell / 2}
          y={tile.y * cell + cell / 2}
          size={cell}
          hasLoot={false}
        />
      ))}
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
        return (
          <HeistCharacter
            key={guard.id}
            kind={guard.kind === 'dog' ? 'dog' : 'cop'}
            facing={dir}
            cx={x * cell + 10}
            cy={y * cell + 10}
            px={0.6}
          />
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
      <HeistCharacter
        kind="thief"
        facing="E"
        cx={layout.start.x * cell + 10}
        cy={layout.start.y * cell + 10}
        px={0.6}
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

function ActorPortrait({ kind }: { kind: 'thief' | 'cop' }) {
  const police = kind === 'cop';
  return (
    <figure className="flex min-w-0 max-w-22 flex-1 flex-col items-center gap-1">
      <svg
        viewBox="0 0 94 100"
        className="block w-full"
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        <ellipse cx="47" cy="90" rx="29" ry="5" fill="#020611" />
        <HeistCharacter
          kind={kind}
          facing={police ? 'W' : 'E'}
          cx={47}
          cy={48}
          px={2.7}
        />
      </svg>
      <figcaption
        className={`text-xs font-mono ${police ? 'text-[#a7d5ff]' : 'text-[#f5ebd6]'}`}
      >
        {police ? 'Police' : 'Thief'}
      </figcaption>
    </figure>
  );
}

export function VaultScene({ layout }: { layout: VaultLayout | null }) {
  return (
    <div className="mx-auto flex w-full max-w-sm items-center justify-center gap-1 sm:gap-3">
      <ActorPortrait kind="thief" />
      <div className="pixel-frame w-28 shrink-0 p-1 sm:w-36">
        {layout ? (
          <VaultPreview layout={layout} />
        ) : (
          <div className="aspect-square bg-[#080c14]" />
        )}
      </div>
      <ActorPortrait kind="cop" />
    </div>
  );
}
