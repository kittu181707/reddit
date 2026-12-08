import type { Direction, SecurityTile } from '../../shared/types';
import { isMineArmed } from '../../shared/engine';

const angles: Record<Direction, number> = { N: 0, E: 90, S: 180, W: 270 };

export function SecurityTileArt({
  tile,
  x,
  y,
  size,
  hasLoot,
  turn = 0,
}: {
  tile: SecurityTile;
  x: number;
  y: number;
  size: number;
  hasLoot: boolean;
  turn?: number;
}) {
  const gateColor = hasLoot ? '#95f7be' : '#ff94cc';
  const armed = tile.kind === 'mine' && isMineArmed(tile, turn + 1);
  return (
    <g
      transform={`translate(${x},${y}) scale(${size / 64})`}
      data-obstacle={tile.kind}
      data-armed-next={tile.kind === 'mine' ? armed : undefined}
      pointerEvents="none"
    >
      {tile.kind === 'shutter' ? (
        <>
          <rect
            x="-27"
            y="-21"
            width="54"
            height="42"
            rx="3"
            fill="#160e1a"
            stroke={gateColor}
            strokeWidth="3"
          />
          <path
            d="M-23 -16H23M-23 16H23"
            stroke={gateColor}
            strokeOpacity=".45"
            strokeWidth="3"
          />
          {hasLoot ? (
            <path
              d="M-23 -15h6v30h-6zm40 0h6v30h-6z M-9 8 0-7 9 8"
              fill="none"
              stroke={gateColor}
              strokeWidth="3"
            />
          ) : (
            <path
              d="M-17 -15v30m8-30v30m9-30v30m9-30v30m8-30v30"
              stroke={gateColor}
              strokeWidth="4"
            />
          )}
        </>
      ) : tile.kind === 'turnstile' ? (
        <>
          <rect
            x="-24"
            y="-24"
            width="48"
            height="48"
            rx="5"
            fill="#102a33"
            stroke="#66e0e6"
            strokeWidth="2"
          />
          <path
            transform={`rotate(${angles[tile.dir]})`}
            d="M0-17 16 0H7v17H-7V0h-9Z"
            fill="#8ff9eb"
            stroke="#122733"
            strokeWidth="2"
          />
          <path
            d="M-20-20h5m30 0h5m-40 40h5m30 0h5"
            stroke="#f6ffea"
            strokeWidth="2"
          />
        </>
      ) : tile.kind === 'hole' ? (
        <>
          <path
            d="M-27-20-19-28H19l8 8v40l-8 8h-38l-8-8Z"
            fill="#433342"
            stroke="#aaa6c0"
            strokeWidth="2"
          />
          <path d="M-22-17-16-22H16l6 5v34l-6 5h-32l-6-5Z" fill="#04060c" />
          <path
            d="M-17-17h34m-31 7h28M-19 20l9-6m20 0 9 6"
            fill="none"
            stroke="#29203a"
            strokeWidth="3"
          />
          <path
            d="M-24-13v-7h7m34 0h7v7M-24 13v7h7m34 0h7v-7"
            fill="none"
            stroke="#e2b875"
            strokeWidth="2"
          />
        </>
      ) : tile.kind === 'mine' ? (
        <>
          <rect
            x="-24"
            y="-24"
            width="48"
            height="48"
            rx="4"
            fill={armed ? '#502136' : '#222536'}
            stroke={armed ? '#ff8e78' : '#778aa9'}
            strokeWidth="2"
          />
          <circle
            r="16"
            fill="#171829"
            stroke={armed ? '#fb815f' : '#627b92'}
            strokeWidth="4"
          />
          <path
            d="M0-11v22M-11 0h22M-8-8l16 16M8-8-8 8"
            fill="none"
            stroke={armed ? '#ffa262' : '#8ab0c9'}
            strokeWidth="2"
          />
          <circle
            r="6"
            fill={armed ? '#fff3a4' : '#94ddd7'}
            className={armed ? 'mine-indicator' : undefined}
          />
        </>
      ) : (
        <>
          <rect
            x="-25"
            y="-25"
            width="50"
            height="50"
            rx="5"
            fill="#431f25"
            stroke="#ff9871"
            strokeWidth="3"
          />
          <rect
            x="-17"
            y="-17"
            width="34"
            height="34"
            rx="3"
            fill="#87393b"
            stroke="#ffc5a0"
            strokeWidth="2"
          />
          <path
            d="M-11 1 0-11 11 1M-11 10 0-2 11 10"
            fill="none"
            stroke="#ffd5a0"
            strokeWidth="3"
          />
          <path
            d="M-22-20h4m36 0h4m-44 40h4m36 0h4"
            stroke="#ffb38a"
            strokeWidth="2"
          />
        </>
      )}
    </g>
  );
}
