import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { VaultContents, VaultFeature } from '../../shared/layout';
import type { SecurityTile } from '../../shared/types';
import { HeistCharacter, PixelSprite } from './PixelSprites';
import {
  DIAMOND_GRID,
  DIAMOND_PALETTE,
  RUBY_GRID,
  RUBY_PALETTE,
} from './pixelData';
import { SecurityTileArt } from './SecurityTileArt';

const featureDetails: Record<VaultFeature, { name: string; rule: string }> = {
  officer: { name: 'Police patrol', rule: 'Avoid the flashlight beam.' },
  dog: {
    name: 'Police dog',
    rule: 'Do not wait within one tile of its next position.',
  },
  laser: { name: 'Laser', rule: 'Cross when the beam is off.' },
  vent: { name: 'Vent pair', rule: 'Step in to emerge from its paired grate.' },
  hole: { name: 'Hole', rule: 'Never step into it.' },
  mine: { name: 'Landmine', rule: 'Enter on a disarmed turn.' },
  shutter: { name: 'Diamond gate', rule: 'Opens after you take the diamond.' },
  turnstile: {
    name: 'Turnstile',
    rule: 'Enter in the direction of the arrow.',
  },
  plate: { name: 'Pressure plate', rule: 'Cross it without waiting on it.' },
  wall: { name: 'Wall', rule: 'Blocks movement and flashlight beams.' },
  ruby: { name: 'Ruby', rule: 'Optional loot. The diamond opens the exit.' },
};

function FeatureSymbol({ kind }: { kind: VaultFeature }) {
  let icon: ReactNode;
  switch (kind) {
    case 'officer':
    case 'dog':
      icon = (
        <HeistCharacter
          kind={kind === 'dog' ? 'dog' : 'cop'}
          facing="E"
          cx={30}
          cy={32}
          px={1.9}
        />
      );
      break;
    case 'ruby':
      icon = (
        <PixelSprite
          grid={RUBY_GRID}
          palette={RUBY_PALETTE}
          cx={32}
          cy={32}
          px={4}
        />
      );
      break;
    case 'wall':
      icon = (
        <>
          <rect
            x="7"
            y="10"
            width="50"
            height="44"
            fill="#56384a"
            stroke="#b87295"
            strokeWidth="3"
          />
          <path
            d="M8 24h48m-48 14h48M25 10v14m15 0v14M25 38v16"
            stroke="#271c2a"
            strokeWidth="3"
          />
        </>
      );
      break;
    case 'vent':
      icon = (
        <>
          <rect
            x="8"
            y="10"
            width="48"
            height="44"
            fill="#2e3344"
            stroke="#a9b5c9"
            strokeWidth="3"
          />
          <path
            d="M17 21h30M17 32h30M17 43h30"
            stroke="#c6d4e4"
            strokeWidth="4"
          />
        </>
      );
      break;
    case 'laser':
      icon = (
        <>
          <rect
            x="7"
            y="19"
            width="50"
            height="26"
            fill="#602c35"
            stroke="#b87062"
            strokeWidth="2"
          />
          <path
            d="M10 43l20-22m-7 22 20-22m-6 22 20-22"
            stroke="#d78258"
            strokeWidth="4"
          />
          <path d="M12 32h40" stroke="#ffe2ca" strokeWidth="3" />
        </>
      );
      break;
    default: {
      const point = { x: 0, y: 0 };
      const tile: SecurityTile =
        kind === 'mine'
          ? { ...point, kind, armedOn: 1 }
          : kind === 'turnstile'
            ? { ...point, kind, dir: 'E' }
            : { ...point, kind };
      icon = (
        <SecurityTileArt tile={tile} x={32} y={32} size={56} hasLoot={false} />
      );
    }
  }
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      {icon}
    </svg>
  );
}

export function MissionBriefing({
  action = 'Start run',
  contents,
  onStart,
  onCancel,
}: {
  action?: string;
  contents: VaultContents;
  onStart: () => void;
  onCancel: () => void;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const title = useId();
  const description = useId();
  const contentsHeading = useId();

  useEffect(() => {
    const dialog = panel.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={panel}
      className="mission-briefing"
      aria-labelledby={title}
      aria-describedby={description}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <p className="px-label mb-1 text-xs text-[#efbd78]">Mission briefing</p>
      <h2 id={title} className="text-2xl font-semibold text-[#fff1df]">
        You are the thief.
      </h2>
      <p id={description} className="mt-2 text-sm text-[#d2c6d6]">
        Collect the diamond and escape through the vault exit.
      </p>
      <ol className="my-4 grid grid-cols-3 gap-2 text-center text-xs font-semibold text-[#f5ebd6]">
        <li className="briefing-step">
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <HeistCharacter kind="thief" facing="E" cx={32} cy={32} px={1.9} />
          </svg>
          <span>Thief</span>
        </li>
        <li className="briefing-step">
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <PixelSprite
              grid={DIAMOND_GRID}
              palette={DIAMOND_PALETTE}
              cx={32}
              cy={31}
              px={3.4}
            />
          </svg>
          <span>Diamond</span>
        </li>
        <li className="briefing-step">
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <rect
              x="13"
              y="10"
              width="38"
              height="47"
              rx="3"
              fill="#193c32"
              stroke="#92f8bf"
              strokeWidth="3"
            />
            <path
              d="M24 47V24h16v23m-13-13h10m-4-5 5 5-5 5"
              stroke="#dcffe2"
              strokeWidth="3"
              fill="none"
            />
          </svg>
          <span>Escape</span>
        </li>
      </ol>
      <section
        aria-labelledby={contentsHeading}
        className="briefing-inventory mb-4"
      >
        <h3
          id={contentsHeading}
          className="mb-2 text-sm font-semibold text-[#fff1df]"
        >
          Inside this vault
        </h3>
        {contents.length ? (
          <ul
            className="briefing-contents"
            tabIndex={0}
            aria-labelledby={contentsHeading}
          >
            {contents.map(({ kind, count }) => (
              <li key={kind} data-briefing-feature={kind}>
                <FeatureSymbol kind={kind} />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#f5e9f3]">
                    {featureDetails[kind].name} ×{count}
                  </p>
                  <p className="text-xs leading-snug text-[#c8bdd0]">
                    {featureDetails[kind].rule}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-[#c8bdd0]">
            Open floor with no additional obstacles.
          </p>
        )}
      </section>
      <p className="text-xs text-[#c8bdd0]">
        Use arrow keys or tap adjacent tiles. Tap your own tile or press Space
        to wait a turn.
      </p>
      <div className="mt-4 flex shrink-0 gap-2">
        <button
          type="button"
          className="px-btn min-h-11 flex-1 px-3 text-sm"
          onClick={onCancel}
        >
          Back
        </button>
        <button
          type="button"
          autoFocus
          className="px-btn px-btn--gold min-h-11 flex-2 px-3 text-sm"
          onClick={onStart}
        >
          {action}
        </button>
      </div>
    </dialog>
  );
}
