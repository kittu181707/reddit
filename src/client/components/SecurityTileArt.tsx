import { isMineArmed } from '../../shared/engine';
import type { Direction, SecurityTile } from '../../shared/types';

const angles: Record<Direction, number> = { N: 0, E: 90, S: 180, W: 270 };
type TilePlacement = { x: number; y: number; size: number };

export function ExitDoorArt({
  x,
  y,
  size,
  open,
}: TilePlacement & { open: boolean }) {
  return (
    <g
      transform={`translate(${x},${y}) scale(${size / 64})`}
      data-exit-open={open}
      pointerEvents="none"
    >
      <rect
        x="-26"
        y="-22"
        width="52"
        height="44"
        rx="3"
        fill={open ? '#12684b' : '#153831'}
        stroke={open ? '#9ff2c2' : '#569384'}
        strokeWidth="2"
      />
      <g fill={open ? '#e4fff0' : '#b0d8c9'}>
        <path d="M-18 14v-28h21v3h-18v25Zm3-25 12 3v19l-12 4Z" />
        <path d="M2-2h9v-5l9 7-9 7V2H2Z" />
      </g>
    </g>
  );
}

export function VentGrateArt({
  x,
  y,
  size,
  pair,
}: TilePlacement & { pair?: number }) {
  return (
    <g
      transform={`translate(${x},${y}) scale(${size / 64})`}
      pointerEvents="none"
      data-vent-pair={pair}
    >
      <rect
        x="-23"
        y="-20"
        width="46"
        height="40"
        fill="#1b2532"
        stroke="#8997a8"
        strokeWidth="3"
      />
      <path d="M-16-10h32m-32 8h32m-32 8h32" stroke="#bac7d5" strokeWidth="3" />
      {pair !== undefined &&
        Array.from({ length: pair }, (_, i) => (
          <rect
            key={i}
            x={i * 7 - (pair - 1) * 3.5 - 2}
            y="12"
            width="4"
            height="4"
            fill="#b2edfd"
          />
        ))}
    </g>
  );
}

export function SecurityTileArt({
  tile,
  x,
  y,
  size,
  hasLoot,
  hazardTurn = 1,
  occupiedSafely = false,
}: TilePlacement & {
  tile: SecurityTile;
  hasLoot: boolean;
  hazardTurn?: number;
  occupiedSafely?: boolean;
}) {
  if (tile.kind === 'plate') return null;
  const armed =
    tile.kind === 'mine' && !occupiedSafely && isMineArmed(tile, hazardTurn);
  return (
    <g
      transform={`translate(${x},${y}) scale(${size / 64})`}
      data-obstacle={tile.kind}
      data-armed-next={tile.kind === 'mine' ? armed : undefined}
      data-gate-open={tile.kind === 'shutter' ? hasLoot : undefined}
      pointerEvents="none"
    >
      {tile.kind === 'shutter' && !hasLoot && (
        <>
          <path
            d="M-9-2v-6a9 9 0 0 1 18 0v6"
            fill="none"
            stroke="#eed6a0"
            strokeWidth="4"
          />
          <rect
            x="-14"
            y="-3"
            width="28"
            height="23"
            rx="3"
            fill="#d2a65f"
            stroke="#1d1b25"
            strokeWidth="2"
          />
          <path
            d="M0 5v7"
            stroke="#33281f"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </>
      )}
      {tile.kind === 'turnstile' && (
        <path
          transform={`rotate(${angles[tile.dir]})`}
          d="M0-17 16 0H6v14H-6V0h-10Z"
          fill="#8cd6cd"
          stroke="#1b3e43"
          strokeWidth="2"
        />
      )}
      {tile.kind === 'hole' && (
        <>
          <rect x="-30" y="-30" width="60" height="60" fill="#020305" />
          <path
            d="M-30 30V-30h60"
            fill="none"
            stroke="#303344"
            strokeWidth="2"
          />
        </>
      )}
      {tile.kind === 'mine' && (
        <g shapeRendering="geometricPrecision">
          <ellipse cy="10" rx="25" ry="11" fill="#070a10" />
          <path
            d="M-23 1c0-8 11-14 23-14S23-7 23 1v7c0 8-11 12-23 12s-23-4-23-12Z"
            fill="#292f2e"
            stroke="#777d69"
            strokeWidth="2"
          />
          <ellipse
            cy="-1"
            rx="21"
            ry="12"
            fill="#535c4d"
            stroke="#a3a28c"
            strokeWidth="1.5"
          />
          <ellipse
            cy="-2"
            rx="13"
            ry="8"
            fill="#292e29"
            stroke="#747c66"
            strokeWidth="1.5"
          />
          <circle cx="-16" cy="-3" r="1.6" fill="#b3b19b" />
          <circle cx="16" cy="-3" r="1.6" fill="#b3b19b" />
          <circle
            cy="-3"
            r={armed ? 5 : 3.5}
            fill={armed ? '#ff8968' : '#7fe0a5'}
            className={armed ? 'mine-lamp-armed' : 'mine-lamp-safe'}
          />
        </g>
      )}
    </g>
  );
}
