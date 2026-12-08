import { useEffect, useId, useRef } from 'react';
import { HeistCharacter, PixelSprite } from './PixelSprites';
import { DIAMOND_GRID, DIAMOND_PALETTE } from './pixelData';

export function MissionBriefing({
  action = 'Start run',
  onStart,
  onCancel,
}: {
  action?: string;
  onStart: () => void;
  onCancel: () => void;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const title = useId();
  const description = useId();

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
      <p className="text-xs text-[#c8bdd0]">
        Use arrow keys or tap adjacent tiles. Tap your own tile or press Space
        to wait a turn.
      </p>
      <div className="mt-4 flex gap-2">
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
