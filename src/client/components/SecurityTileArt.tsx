import type { Direction, SecurityTile } from '../../shared/types';
import { isMineArmed } from '../../shared/engine';

const angles: Record<Direction, number> = { N: 0, E: 90, S: 180, W: 270 };
const signs: Record<SecurityTile['kind'], { text: string; color: string }> = {
  shutter: { text: 'GATE', color: '#f8d58a' },
  turnstile: { text: '1-WAY', color: '#abffee' },
  hole: { text: 'HOLE', color: '#e2eafb' },
  mine: { text: 'MINE', color: '#ffdc8c' },
  plate: { text: 'PLATE', color: '#ffcd9a' },
};

function TileSign({
  text,
  color,
  y = 13,
}: {
  text: string;
  color: string;
  y?: number;
}) {
  return (
    <g>
      <rect
        x="-27"
        y={y}
        width="54"
        height="17"
        fill="#0b1019"
        stroke={color}
        strokeWidth="1.5"
      />
      <text
        y={y + 13}
        textAnchor="middle"
        fontFamily="system-ui, sans-serif"
        fontSize="14"
        fontWeight="800"
        fill={color}
      >
        {text}
      </text>
    </g>
  );
}

export function ExitDoorArt({
  x,
  y,
  size,
  open,
  showLabel = false,
}: {
  x: number;
  y: number;
  size: number;
  open: boolean;
  showLabel?: boolean;
}) {
  return (
    <g
      transform={`translate(${x},${y}) scale(${size / 64})`}
      data-exit-open={open}
      pointerEvents="none"
    >
      <path
        d="M-23 26v-50h46v50Z"
        fill="#0b191b"
        stroke="#80e2ab"
        strokeWidth="4"
      />
      {open ? (
        <>
          <path d="M-17 25V-9h34v34Z" fill="#174d37" />
          <path d="M-11 7H1V1l10 9-10 9v-6h-12Z" fill="#d0ffe3" />
          <path d="M-21 26h42" stroke="#b2ffcb" strokeWidth="3" />
        </>
      ) : (
        <>
          <path
            d="M-17 22V-9h34v31Z"
            fill="#304153"
            stroke="#a0aeb9"
            strokeWidth="2"
          />
          <path
            d="M-8 7V2a8 8 0 0 1 16 0v5"
            fill="none"
            stroke="#ffd87d"
            strokeWidth="3"
          />
          <rect x="-10" y="6" width="20" height="13" fill="#ffd87d" />
          <path d="M0 10v5" stroke="#362819" strokeWidth="3" />
        </>
      )}
      {showLabel ? (
        <TileSign text="EXIT" color="#a7ffc7" y={-28} />
      ) : (
        <rect x="-23" y="-25" width="46" height="9" fill="#80e2ab" />
      )}
    </g>
  );
}

export function VentGrateArt({
  x,
  y,
  size,
  pair,
}: {
  x: number;
  y: number;
  size: number;
  pair?: number;
}) {
  return (
    <g
      transform={`translate(${x},${y}) scale(${size / 64})`}
      pointerEvents="none"
      data-vent-pair={pair}
    >
      <rect
        x="-24"
        y="-19"
        width="48"
        height="38"
        fill="#192638"
        stroke="#adbdd0"
        strokeWidth="3"
      />
      <path
        d="M-17-10h34M-17 0h34m-34 10h34"
        stroke="#d2dce7"
        strokeWidth="4"
      />
      {pair !== undefined && (
        <>
          <rect
            x="6"
            y="6"
            width="22"
            height="22"
            fill="#101f31"
            stroke="#c3e2ff"
            strokeWidth="2"
          />
          <text
            x="17"
            y="23"
            textAnchor="middle"
            fontFamily="system-ui, sans-serif"
            fontSize="16"
            fontWeight="800"
            fill="#f0f7ff"
          >
            {pair}
          </text>
        </>
      )}
    </g>
  );
}

export function SecurityTileArt({
  tile,
  x,
  y,
  size,
  hasLoot,
  turn = 0,
  showLabel = false,
}: {
  tile: SecurityTile;
  x: number;
  y: number;
  size: number;
  hasLoot: boolean;
  turn?: number;
  showLabel?: boolean;
}) {
  const armed = tile.kind === 'mine' && isMineArmed(tile, turn + 1);
  const sign = signs[tile.kind];
  return (
    <g
      transform={`translate(${x},${y}) scale(${size / 64})`}
      data-obstacle={tile.kind}
      data-armed-next={tile.kind === 'mine' ? armed : undefined}
      data-gate-open={tile.kind === 'shutter' ? hasLoot : undefined}
      pointerEvents="none"
    >
      {tile.kind === 'shutter' ? (
        <>
          <path d="M-27 12v-36h54v36Z" fill={hasLoot ? '#1f352d' : '#151c27'} />
          <path
            d="M-25 13v-37h50v37"
            fill="none"
            stroke="#dfba77"
            strokeWidth="5"
          />
          {hasLoot ? (
            <path
              d="M-18 10v-28m36 28v-28M-9 3l9-9 9 9M0-6v15"
              fill="none"
              stroke="#a7e7bd"
              strokeWidth="3"
            />
          ) : (
            <>
              <path
                d="M-16-20v32m8-32v32m8-32v32m8-32v32m8-32v32M-22-9h44m-44 17h44"
                stroke="#ccbca1"
                strokeWidth="3"
              />
              <path
                d="M-6-4v-3a6 6 0 0 1 12 0v3"
                fill="none"
                stroke="#ffda82"
                strokeWidth="3"
              />
              <path
                d="M-8-3H8V8H-8Z"
                fill="#ffda82"
                stroke="#49341c"
                strokeWidth="2"
              />
            </>
          )}
        </>
      ) : tile.kind === 'turnstile' ? (
        <>
          <rect
            x="-22"
            y="-27"
            width="44"
            height="40"
            fill="#0c2b32"
            stroke="#6ae5d5"
            strokeWidth="2"
          />
          <path
            transform={`translate(0,-7) rotate(${angles[tile.dir]})`}
            d="M0-15 15 0H6v14H-6V0h-9Z"
            fill="#b9fff0"
          />
        </>
      ) : tile.kind === 'hole' ? (
        <>
          <path d="M-28-27H28V15H-28Z" fill="#a9b9c9" />
          <path d="M-23-22H23V12H-23Z" fill="#02030a" />
          <path d="M-23-22h46l-8 8h-30Z" fill="#535d74" />
          <path d="M-23-22l8 8v18l-8 8Zm46 0-8 8v18l8 8Z" fill="#292e44" />
        </>
      ) : tile.kind === 'mine' ? (
        <>
          <ellipse cy="7" rx="26" ry="8" fill="#0b1019" />
          <ellipse
            cy="-4"
            rx="25"
            ry="17"
            fill="#80602f"
            stroke="#f3c16d"
            strokeWidth="3"
          />
          <ellipse cy="-9" rx="22" ry="14" fill="#f3c16d" />
          <circle cy="-8" r="12" fill={armed ? '#851f29' : '#183f31'} />
          <path
            d={armed ? 'M0-15v8m0 3v3' : 'M-6-8l4 4 8-9'}
            fill="none"
            stroke={armed ? '#fff1dd' : '#abffd0'}
            strokeWidth="3.5"
          />
        </>
      ) : (
        <>
          <rect
            x="-24"
            y="-22"
            width="48"
            height="35"
            fill="#472e2b"
            stroke="#ffa371"
            strokeWidth="3"
          />
          <path
            d="M-17-16h34l-3 23h-28Z"
            fill="#c2764c"
            stroke="#ffd4a3"
            strokeWidth="2"
          />
          <path
            d="M-11-1 0-10 11-1"
            fill="none"
            stroke="#371f21"
            strokeWidth="4"
          />
        </>
      )}
      {showLabel && <TileSign {...sign} />}
    </g>
  );
}
