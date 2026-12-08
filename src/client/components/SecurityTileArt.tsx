import type { Direction, SecurityTile } from '../../shared/types';

const angles: Record<Direction, number> = { N: 0, E: 90, S: 180, W: 270 };

export function SecurityTileArt({
  tile,
  x,
  y,
  size,
  hasLoot,
}: {
  tile: SecurityTile;
  x: number;
  y: number;
  size: number;
  hasLoot: boolean;
}) {
  const gateColor = hasLoot ? '#95f7be' : '#ff94cc';
  return (
    <g
      transform={`translate(${x},${y}) scale(${size / 64})`}
      data-obstacle={tile.kind}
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
