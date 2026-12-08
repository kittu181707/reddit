import { useCallback, useEffect, useId, useState } from 'react';
import {
  canStep,
  DIR_DELTA,
  getGuardFrame,
  getGuardVisionTiles,
  isLaserActive,
  isMineArmed,
  isWall,
  samePoint,
  stepFloor,
  type PlayState,
} from '../../shared/engine';
import { securityLabel } from '../../shared/layout';
import type {
  Direction,
  FloorConfig,
  GuardSpec,
  Point,
} from '../../shared/types';
import { getPoliceTorchPose } from '../policeLight';
import { PixelSprite, HeistCharacter } from './PixelSprites';
import { ExitDoorArt, SecurityTileArt, VentGrateArt } from './SecurityTileArt';
import {
  DIAMOND_GRID,
  DIAMOND_PALETTE,
  RUBY_GRID,
  RUBY_PALETTE,
} from './pixelData';

type VaultBoardProps = {
  floor: FloorConfig;
  playerPos: Point;
  playerRoute?: Point[] | undefined;
  pulseTile?: Point | null;
  turn: number;
  hasLoot: boolean;
  hasBonus: boolean;
  status: 'playing' | 'caught' | 'cleared';
  caughtBy?: PlayState['caughtBy'] | undefined;
  highlightSlots?: Point[] | undefined;
  selectedSlot?: Point | null;
  interactive?: boolean;
  requiredStep?: Point | null;
  editorMode?: boolean;
  onCellTap: (p: Point) => void;
  onKeyStep?: (delta: Point) => void;
};

const KEY_STEPS: Partial<Record<string, Point>> = {
  arrowup: DIR_DELTA.N,
  w: DIR_DELTA.N,
  arrowdown: DIR_DELTA.S,
  s: DIR_DELTA.S,
  arrowleft: DIR_DELTA.W,
  a: DIR_DELTA.W,
  arrowright: DIR_DELTA.E,
  d: DIR_DELTA.E,
  ' ': { x: 0, y: 0 },
};

export const VaultBoard = ({
  floor,
  playerPos,
  playerRoute,
  pulseTile,
  turn,
  hasLoot,
  hasBonus,
  status,
  caughtBy,
  highlightSlots,
  selectedSlot,
  interactive = true,
  requiredStep = null,
  editorMode = false,
  onCellTap,
  onKeyStep,
}: VaultBoardProps) => {
  // 64 = 16x16 pixel grid at 4 SVG units per game pixel
  const cell = 64;
  const padX = 12;
  const padTop = 12;
  const padBottom = 12;
  const boardPx = floor.size * cell;
  const totalW = boardPx + padX * 2;
  const totalH = boardPx + padTop + padBottom;
  const wallAt = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < floor.size && y < floor.size
      ? isWall(floor, { x, y })
      : false;

  const rawId = useId();
  const [inspected, setInspected] = useState<Point | null>(null);
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const id = (name: string) => `vl-${uid}-${name}`;

  const cx = (x: number) => padX + x * cell + cell / 2;
  const cy = (y: number) => padTop + y * cell + cell / 2;
  const characterPixel = 2;
  const actorPosition = (point: Point) =>
    `translate(${cx(point.x)}px, ${cy(point.y)}px)`;
  const previousPlayer = playerRoute?.at(-2);
  const hazardTurn = status === 'playing' ? turn + 1 : turn;
  const previewState: PlayState = {
    pos: playerPos,
    turn,
    hasLoot,
    hasBonus,
    status,
    caughtBy: caughtBy ?? null,
    route: [],
    inputs: [],
  };
  const ventJump =
    previousPlayer &&
    Math.abs(previousPlayer.x - playerPos.x) +
      Math.abs(previousPlayer.y - playerPos.y) >
      1;
  const canMoveTo = useCallback(
    (point: Point) =>
      status === 'playing' &&
      (!requiredStep || samePoint(requiredStep, point)) &&
      canStep(floor, playerPos, point, hasLoot),
    [status, requiredStep, floor, playerPos, hasLoot]
  );

  useEffect(() => {
    if (editorMode || status !== 'playing') return;
    const moveWithKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey
      )
        return;
      if (
        event.target instanceof Element &&
        (event.target.closest(
          'input, select, textarea, [contenteditable="true"], dialog[open]'
        ) ||
          (event.key === ' ' &&
            event.target.closest('button, a, summary, [role="button"]')))
      )
        return;
      const delta = KEY_STEPS[event.key.toLowerCase()];
      if (!delta) return;
      event.preventDefault();
      if (!interactive) return;
      if (onKeyStep) {
        onKeyStep(delta);
        return;
      }
      const target = { x: playerPos.x + delta.x, y: playerPos.y + delta.y };
      if (canMoveTo(target)) onCellTap(target);
    };
    window.addEventListener('keydown', moveWithKey);
    return () => window.removeEventListener('keydown', moveWithKey);
  }, [
    canMoveTo,
    editorMode,
    interactive,
    onCellTap,
    onKeyStep,
    playerPos,
    status,
  ]);

  const slotSet = new Set((highlightSlots ?? []).map((s) => `${s.x},${s.y}`));

  const playerFacing: Direction = (() => {
    if (!playerRoute) return 'N';
    for (let i = playerRoute.length - 1; i > 0; i--) {
      const prev = playerRoute[i - 1]!;
      const next = playerRoute[i]!;
      if (samePoint(prev, next)) continue;
      // Face the entry step when a vent instantly moves the thief across the map.
      const vent = floor.vents.find(
        (v) => samePoint(v.a, next) || samePoint(v.b, next)
      );
      const entered = vent ? (samePoint(vent.a, next) ? vent.b : vent.a) : next;
      const dx = entered.x - prev.x;
      const dy = entered.y - prev.y;
      if (dx === 0 && dy === 0) continue;
      if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'E' : 'W';
      return dy > 0 ? 'S' : 'N';
    }
    return 'N';
  })();

  const glowColors = {
    gold: '#fbbf24',
    cyan: '#67e8f9',
    green: '#4ade80',
    pink: '#fb7185',
    steel: '#a6adca',
    red: '#f87171',
  };

  const glowSpots: Array<{
    key: string;
    color: keyof typeof glowColors;
    x: number;
    y: number;
    r: number;
  }> = [];
  if (!hasLoot) {
    glowSpots.push({
      key: 'loot',
      color: 'cyan',
      x: cx(floor.loot.x),
      y: cy(floor.loot.y) + 8,
      r: 30,
    });
  }
  if (floor.bonus && !hasBonus) {
    glowSpots.push({
      key: 'bonus',
      color: 'pink',
      x: cx(floor.bonus.x),
      y: cy(floor.bonus.y) + 8,
      r: 24,
    });
  }
  glowSpots.push({
    key: 'exit',
    color: 'green',
    x: cx(floor.exit.x),
    y: cy(floor.exit.y) + 8,
    r: hasLoot ? 34 : 18,
  });
  for (const [i, v] of floor.vents.entries()) {
    glowSpots.push({
      key: `vent-a-${i}`,
      color: 'steel',
      x: cx(v.a.x),
      y: cy(v.a.y) + 6,
      r: 24,
    });
    glowSpots.push({
      key: `vent-b-${i}`,
      color: 'steel',
      x: cx(v.b.x),
      y: cy(v.b.y) + 6,
      r: 24,
    });
  }
  glowSpots.push({
    key: 'player',
    color: 'gold',
    x: cx(playerPos.x),
    y: cy(playerPos.y) + 10,
    r: 26,
  });
  for (const g of floor.guards) {
    const cur = getGuardFrame(g, turn);
    glowSpots.push({
      key: `guard-${g.id}`,
      color: 'gold',
      x: cx(cur.x),
      y: cy(cur.y) + 10,
      r: 24,
    });
  }

  // Current and next-turn light use the same wall-blocked sightlines as catches.
  const guardBeam = (guard: GuardSpec, atTurn: number) => {
    const visionTiles = getGuardVisionTiles(floor, guard, atTurn);
    if (visionTiles.length <= 1) return null;
    const cur = getGuardFrame(guard, atTurn);
    const d = DIR_DELTA[cur.dir];
    const perp = { x: -d.y, y: d.x };
    const last = visionTiles[visionTiles.length - 1]!;
    const gx = cx(cur.x);
    const gy = cy(cur.y);
    const torch = getPoliceTorchPose(gx, gy, cur.dir, characterPixel);
    const ox = torch.lensX;
    const oy = torch.lensY;
    const fx = cx(last.x) + d.x * (cell / 2 - 4);
    const fy = cy(last.y) + d.y * (cell / 2 - 4);
    return {
      visionTiles,
      ox,
      oy,
      fx,
      fy,
      outer: `${ox + perp.x * 5},${oy + perp.y * 5} ${fx + perp.x * 30},${fy + perp.y * 30} ${fx - perp.x * 30},${fy - perp.y * 30} ${ox - perp.x * 5},${oy - perp.y * 5}`,
      core: `${ox + perp.x * 2},${oy + perp.y * 2} ${fx + perp.x * 16},${fy + perp.y * 16} ${fx - perp.x * 16},${fy - perp.y * 16} ${ox - perp.x * 2},${oy - perp.y * 2}`,
    };
  };
  const coneGeometry = floor.guards.map((guard) => guardBeam(guard, turn));
  const nextConeGeometry = floor.guards.map((guard) =>
    guardBeam(guard, turn + 1)
  );
  const nextPatrols = floor.guards.map((guard) => ({
    guard,
    frame: getGuardFrame(guard, turn + 1),
  }));

  const tileLabel = (point: Point) => {
    const security = floor.security?.find((tile) => samePoint(tile, point));
    const laser = floor.lasers.find((tile) => samePoint(tile, point));
    const guard = floor.guards.find((officer) =>
      samePoint(getGuardFrame(officer, turn), point)
    );
    if (guard?.kind === 'dog') return 'Police dog · catches on the same tile';
    if (guard) return 'Police · avoid the flashlight';
    if (isWall(floor, point)) return 'Wall · blocked';
    if (security?.kind === 'mine')
      return isMineArmed(security, hazardTurn)
        ? 'Mine · red light, armed'
        : 'Mine · green light, disarmed';
    if (security) return securityLabel(security, hasLoot);
    if (laser)
      return isLaserActive(laser, hazardTurn)
        ? 'Laser · active next turn'
        : 'Laser · off next turn';
    if (samePoint(floor.loot, point) && !hasLoot)
      return 'Diamond · collect to unlock the exit';
    if (samePoint(floor.exit, point))
      return hasLoot
        ? 'Exit · ready to escape'
        : 'Exit · locked until you have the diamond';
    const vent = floor.vents.findIndex(
      ({ a, b }) => samePoint(a, point) || samePoint(b, point)
    );
    if (vent >= 0)
      return `Vent ${vent + 1} · travel to the grate with matching marks`;
    const approaching = nextPatrols.find(({ frame }) =>
      samePoint(frame, point)
    );
    if (approaching)
      return `${approaching.guard.kind === 'dog' ? 'Police dog' : 'Police'} · moves here next turn`;
    if (
      nextConeGeometry.some((beam) =>
        beam?.visionTiles.some((tile) => samePoint(tile, point))
      )
    )
      return 'Police flashlight · shines here next turn';
    if (samePoint(floor.start, point)) return 'Start';
    return 'Floor';
  };

  return (
    <div className="vault-surround pixel-frame w-full select-none">
      <div className="relative overflow-hidden bg-[#08070d]">
        <svg
          viewBox={`0 0 ${totalW} ${totalH}`}
          className="block w-full h-auto touch-manipulation"
          shapeRendering="crispEdges"
          role="group"
          aria-label={`${floor.title}, 8 by 8 vault`}
          tabIndex={editorMode ? -1 : 0}
          onPointerLeave={() => setInspected(null)}
        >
          <defs>
            {/* Pixel-stepped diagonal red/orange hazard stripes */}
            <pattern
              id={id('danger-px')}
              width="12"
              height="12"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(-45)"
            >
              <rect width="12" height="12" fill="#b72535" fillOpacity="0.42" />
              <rect
                x="0"
                y="0"
                width="5"
                height="12"
                fill="#f97316"
                fillOpacity="0.66"
              />
            </pattern>
            <pattern
              id={id('stone-grain')}
              width="64"
              height="64"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M6 32l15-9m-7 10 15-9M36 48l17-10M39 51l8-5M37 15l8-5"
                stroke="#0d0c17"
                strokeOpacity=".38"
                strokeWidth="3"
              />
              <path
                d="M11 43l4-2m42-11 4-2M25 10l6-4M45 59l4-2"
                stroke="#95899e"
                strokeOpacity=".22"
                strokeWidth="2"
              />
            </pattern>
            <pattern
              id={id('sight-stripes')}
              width="12"
              height="12"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(-45)"
            >
              <rect width="12" height="12" fill="#f98948" fillOpacity=".17" />
              <rect width="4" height="12" fill="#ffbf74" fillOpacity=".28" />
            </pattern>

            {coneGeometry.map((cone, i) =>
              cone ? (
                <linearGradient
                  key={`cone-${i}`}
                  id={id(`cone-${i}`)}
                  gradientUnits="userSpaceOnUse"
                  x1={cone.ox}
                  y1={cone.oy}
                  x2={cone.fx}
                  y2={cone.fy}
                >
                  <stop offset="0%" stopColor="#fffdf1" stopOpacity="1" />
                  <stop offset="38%" stopColor="#ffedb5" stopOpacity="0.78" />
                  <stop offset="100%" stopColor="#ffaf52" stopOpacity="0.3" />
                </linearGradient>
              ) : null
            )}

            {[coneGeometry, nextConeGeometry].map((beams, phase) =>
              beams.map(
                (beam, i) =>
                  beam && (
                    <clipPath
                      key={`beam-clip-${phase}-${i}`}
                      id={id(`beam-clip-${phase}-${i}`)}
                    >
                      {beam.visionTiles.map((tile) => (
                        <rect
                          key={`${tile.x}-${tile.y}`}
                          x={padX + tile.x * cell}
                          y={padTop + tile.y * cell}
                          width={cell}
                          height={cell}
                        />
                      ))}
                    </clipPath>
                  )
              )
            )}

            {/* Running-bond steel plate joints for wall tops */}
            <pattern
              id={id('wall-brick')}
              width="32"
              height="16"
              patternUnits="userSpaceOnUse"
            >
              <rect
                y="14"
                width="32"
                height="2"
                fill="#182337"
                fillOpacity="0.65"
              />
              <rect
                x="0"
                y="0"
                width="2"
                height="14"
                fill="#182337"
                fillOpacity="0.5"
              />
              <rect
                x="16"
                y="8"
                width="2"
                height="8"
                fill="#182337"
                fillOpacity="0.5"
              />
            </pattern>

            {/* Room-wide cool light falling off toward the vault corners */}
            <radialGradient id={id('room-light')} cx="50%" cy="44%" r="68%">
              <stop offset="0%" stopColor="#31547d" stopOpacity="0.22" />
              <stop offset="55%" stopColor="#0a1424" stopOpacity="0.05" />
              <stop offset="100%" stopColor="#02040a" stopOpacity="0.62" />
            </radialGradient>

            <radialGradient id={id('torch-lens')}>
              <stop offset="0%" stopColor="#fffdf5" stopOpacity="1" />
              <stop offset="35%" stopColor="#fff0ac" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#ffe6a2" stopOpacity="0" />
            </radialGradient>

            {Object.entries(glowColors).map(([name, color]) => (
              <radialGradient key={name} id={id(`glow-${name}`)}>
                <stop offset="0%" stopColor={color} stopOpacity="0.34" />
                <stop offset="52%" stopColor={color} stopOpacity="0.12" />
                <stop offset="100%" stopColor={color} stopOpacity="0" />
              </radialGradient>
            ))}
          </defs>

          {/* Outer Pixel Room Backdrop */}
          <rect x="0" y="0" width={totalW} height={totalH} fill="#07060c" />
          <rect
            x="2"
            y="2"
            width={totalW - 4}
            height={totalH - 4}
            fill="none"
            stroke="#d4a843"
            strokeOpacity="0.5"
            strokeWidth="2"
          />

          {/* Raised steel room border around the play field */}
          {(() => {
            const ringPad = 10;
            const ringL = padX - ringPad;
            const ringT = padTop - ringPad;
            const ringR = padX + boardPx + ringPad;
            const ringB = padTop + boardPx + ringPad;
            const ringW = ringR - ringL;
            return (
              <g pointerEvents="none">
                <rect
                  x={ringL}
                  y={ringT}
                  width={ringW}
                  height={ringB - ringT}
                  fill="#0b1322"
                />
                {/* Top wall rail */}
                <rect
                  x={ringL}
                  y={ringT}
                  width={ringW}
                  height="10"
                  fill="#4d2942"
                />
                <rect
                  x={ringL}
                  y={ringT}
                  width={ringW}
                  height="2"
                  fill="#a25075"
                />
                <rect
                  x={ringL}
                  y={ringT + 8}
                  width={ringW}
                  height="2"
                  fill="#0a1220"
                />
                <rect
                  x={ringL}
                  y={ringT}
                  width={ringW}
                  height="10"
                  fill={`url(#${id('wall-brick')})`}
                />
                {/* Left wall rail */}
                <rect
                  x={ringL}
                  y={padTop}
                  width="10"
                  height={boardPx}
                  fill="#462438"
                />
                <rect
                  x={ringL}
                  y={padTop}
                  width="2"
                  height={boardPx}
                  fill="#893d64"
                />
                <rect
                  x={ringL + 8}
                  y={padTop}
                  width="2"
                  height={boardPx}
                  fill="#0b1322"
                />
                <rect
                  x={ringL}
                  y={padTop}
                  width="10"
                  height={boardPx}
                  fill={`url(#${id('wall-brick')})`}
                />
                {/* Right wall rail */}
                <rect
                  x={ringR - 10}
                  y={padTop}
                  width="10"
                  height={boardPx}
                  fill="#361f35"
                />
                <rect
                  x={ringR - 10}
                  y={padTop}
                  width="2"
                  height={boardPx}
                  fill="#783956"
                />
                <rect
                  x={ringR - 2}
                  y={padTop}
                  width="2"
                  height={boardPx}
                  fill="#080f1c"
                />
                <rect
                  x={ringR - 10}
                  y={padTop}
                  width="10"
                  height={boardPx}
                  fill={`url(#${id('wall-brick')})`}
                />
                {/* Bottom wall rail */}
                <rect
                  x={ringL}
                  y={ringB - 10}
                  width={ringW}
                  height="10"
                  fill="#462337"
                />
                <rect
                  x={ringL}
                  y={ringB - 10}
                  width={ringW}
                  height="2"
                  fill="#a34367"
                />
                <rect
                  x={ringL}
                  y={ringB - 2}
                  width={ringW}
                  height="2"
                  fill="#070d18"
                />
                <rect
                  x={ringL}
                  y={ringB - 10}
                  width={ringW}
                  height="10"
                  fill={`url(#${id('wall-brick')})`}
                />
                {/* Corner caps + corner bolts */}
                {[
                  { x: ringL - 2, y: ringT - 2 },
                  { x: ringR - 14, y: ringT - 2 },
                  { x: ringL - 2, y: ringB - 14 },
                  { x: ringR - 14, y: ringB - 14 },
                ].map(({ x, y }, i) => (
                  <g key={`ring-corner-${i}`}>
                    <rect
                      x={x}
                      y={y}
                      width="16"
                      height="16"
                      fill="#1b2940"
                      stroke="#0a1220"
                      strokeWidth="2"
                    />
                    <rect
                      x={x + 3}
                      y={y + 3}
                      width="4"
                      height="4"
                      fill="#d4a843"
                    />
                    <rect
                      x={x + 9}
                      y={y + 9}
                      width="3"
                      height="3"
                      fill="#6e86a4"
                    />
                  </g>
                ))}
                {/* Security caution bands on the near wall */}
                {[0.27, 0.73].map((f, i) => (
                  <g key={`ring-hazard-${i}`}>
                    <rect
                      x={ringL + ringW * f - 14}
                      y={ringB - 10}
                      width="28"
                      height="10"
                      fill={`url(#${id('danger-px')})`}
                      stroke="#091124"
                      strokeWidth="2"
                    />
                  </g>
                ))}
              </g>
            );
          })()}

          {/* Layer 1: Pixel-Art Flagstone Floor Tiles */}
          {Array.from({ length: floor.size }).map((_, y) =>
            Array.from({ length: floor.size }).map((__, x) => {
              const p = { x, y };
              const wall = isWall(floor, p);
              const safeStep =
                interactive &&
                !editorMode &&
                canMoveTo(p) &&
                stepFloor(floor, previewState, p).nextState.status !== 'caught';
              const isWaitTile = samePoint(playerPos, p);
              const isSlot = slotSet.has(`${x},${y}`);
              const isSelectedSlot =
                selectedSlot !== undefined &&
                selectedSlot !== null &&
                samePoint(selectedSlot, p);

              const px = padX + x * cell;
              const py = padTop + y * cell;
              const parity = (x + y) % 2 === 0;
              const tileBase = parity ? '#373743' : '#2c303e';
              const tileShade = parity ? '#191925' : '#1b1e27';
              const tileLight = parity ? '#53505f' : '#414b59';

              return (
                <g key={`tile-${x}-${y}`} pointerEvents="none">
                  {/* Pixel Stone Tile */}
                  <rect
                    x={px + 1}
                    y={py + 1}
                    width={cell - 2}
                    height={cell - 2}
                    fill={tileBase}
                  />
                  {!wall && (
                    <rect
                      x={px + 2}
                      y={py + 2}
                      width={cell - 4}
                      height={cell - 4}
                      fill={`url(#${id('stone-grain')})`}
                    />
                  )}
                  {/* Pixel Bevel Top-Left & Shadow Bottom-Right */}
                  <rect
                    x={px + 2}
                    y={py + 2}
                    width={cell - 4}
                    height={2}
                    fill={tileLight}
                  />
                  <rect
                    x={px + 2}
                    y={py + 2}
                    width={2}
                    height={cell - 4}
                    fill={tileLight}
                  />
                  <rect
                    x={px + 2}
                    y={py + cell - 4}
                    width={cell - 4}
                    height={2}
                    fill={tileShade}
                  />
                  <rect
                    x={px + cell - 4}
                    y={py + 2}
                    width={2}
                    height={cell - 4}
                    fill={tileShade}
                  />
                  {/* Tiny Pixel Corner Rivets */}
                  {!wall && (
                    <>
                      <rect
                        x={px + 6}
                        y={py + 6}
                        width={2}
                        height={2}
                        fill="#475569"
                      />
                      <rect
                        x={px + cell - 8}
                        y={py + 6}
                        width={2}
                        height={2}
                        fill="#475569"
                      />
                      <rect
                        x={px + 6}
                        y={py + cell - 8}
                        width={2}
                        height={2}
                        fill="#334155"
                      />
                      <rect
                        x={px + cell - 8}
                        y={py + cell - 8}
                        width={2}
                        height={2}
                        fill="#334155"
                      />
                    </>
                  )}

                  {/* Wall contact shadows keep the floor grounded under the raised rails */}
                  {!wall && wallAt(x, y - 1) && (
                    <>
                      <rect
                        x={px + 2}
                        y={py + 2}
                        width={cell - 4}
                        height="5"
                        fill="#040711"
                        fillOpacity="0.42"
                      />
                      <rect
                        x={px + 2}
                        y={py + 7}
                        width={cell - 4}
                        height="4"
                        fill="#040711"
                        fillOpacity="0.22"
                      />
                      <rect
                        x={px + 2}
                        y={py + 11}
                        width={cell - 4}
                        height="3"
                        fill="#040711"
                        fillOpacity="0.1"
                      />
                    </>
                  )}
                  {!wall && wallAt(x - 1, y) && (
                    <>
                      <rect
                        x={px + 2}
                        y={py + 2}
                        width="5"
                        height={cell - 4}
                        fill="#040711"
                        fillOpacity="0.32"
                      />
                      <rect
                        x={px + 7}
                        y={py + 2}
                        width="4"
                        height={cell - 4}
                        fill="#040711"
                        fillOpacity="0.14"
                      />
                    </>
                  )}
                  {!wall && wallAt(x + 1, y) && (
                    <rect
                      x={px + cell - 6}
                      y={py + 2}
                      width="4"
                      height={cell - 4}
                      fill="#040711"
                      fillOpacity="0.28"
                    />
                  )}
                  {!wall && wallAt(x, y + 1) && (
                    <rect
                      x={px + 2}
                      y={py + cell - 8}
                      width={cell - 4}
                      height="6"
                      fill="#040711"
                      fillOpacity="0.34"
                    />
                  )}

                  {/* Trap Slot Marker */}
                  {isSlot && (
                    <g>
                      <rect
                        x={cx(x) - 12}
                        y={cy(y) - 12}
                        width={24}
                        height={24}
                        fill="#083344"
                        fillOpacity="0.6"
                        stroke={isSelectedSlot ? '#fbbf24' : '#2dd4bf'}
                        strokeWidth="2"
                        strokeDasharray="4 2"
                      />
                      <rect
                        x={cx(x) - 4}
                        y={cy(y) - 4}
                        width={8}
                        height={8}
                        fill={isSelectedSlot ? '#fbbf24' : '#2dd4bf'}
                      />
                    </g>
                  )}

                  {/* Mark safe next steps, including the far end of a vent. */}
                  {safeStep &&
                    !isWaitTile &&
                    !highlightSlots &&
                    !editorMode && (
                      <g className="vault-reach" data-safe-step={`${x},${y}`}>
                        <rect
                          x={px + 4}
                          y={py + 4}
                          width={cell - 8}
                          height={cell - 8}
                          fill="#67e8f9"
                          fillOpacity="0.14"
                          stroke="#8ef4d2"
                          strokeOpacity="0.72"
                          strokeWidth="2"
                        />
                        {/* Pixel L-Corners */}
                        <rect
                          x={px + 4}
                          y={py + 4}
                          width={10}
                          height={3}
                          fill="#a5f3fc"
                        />
                        <rect
                          x={px + 4}
                          y={py + 4}
                          width={3}
                          height={10}
                          fill="#a5f3fc"
                        />
                        <rect
                          x={px + cell - 14}
                          y={py + 4}
                          width={10}
                          height={3}
                          fill="#a5f3fc"
                        />
                        <rect
                          x={px + cell - 7}
                          y={py + 4}
                          width={3}
                          height={10}
                          fill="#a5f3fc"
                        />
                        <rect
                          x={px + 4}
                          y={py + cell - 7}
                          width={10}
                          height={3}
                          fill="#a5f3fc"
                        />
                        <rect
                          x={px + 4}
                          y={py + cell - 14}
                          width={3}
                          height={10}
                          fill="#a5f3fc"
                        />
                        <rect
                          x={px + cell - 14}
                          y={py + cell - 7}
                          width={10}
                          height={3}
                          fill="#a5f3fc"
                        />
                        <rect
                          x={px + cell - 7}
                          y={py + cell - 14}
                          width={3}
                          height={10}
                          fill="#a5f3fc"
                        />
                      </g>
                    )}

                  {/* First-Move Pulsing Pixel Guide */}
                  {(requiredStep ?? pulseTile) &&
                    samePoint((requiredStep ?? pulseTile)!, p) &&
                    status === 'playing' && (
                      <g className="animate-pulse" pointerEvents="none">
                        <rect
                          x={px + 4}
                          y={py + 4}
                          width={cell - 8}
                          height={cell - 8}
                          fill="#fbbf24"
                          fillOpacity="0.1"
                        />
                        <rect
                          x={px + 4}
                          y={py + 4}
                          width={cell - 8}
                          height={cell - 8}
                          fill="none"
                          stroke="#fbbf24"
                          strokeWidth="2"
                        />
                        <rect
                          x={px + 8}
                          y={py + 8}
                          width={14}
                          height={3}
                          fill="#fde68a"
                        />
                        <rect
                          x={px + 8}
                          y={py + 8}
                          width={3}
                          height={14}
                          fill="#fde68a"
                        />
                        <rect
                          x={px + cell - 22}
                          y={py + 8}
                          width={14}
                          height={3}
                          fill="#fde68a"
                        />
                        <rect
                          x={px + cell - 11}
                          y={py + 8}
                          width={3}
                          height={14}
                          fill="#fde68a"
                        />
                        <rect
                          x={px + 8}
                          y={py + cell - 11}
                          width={14}
                          height={3}
                          fill="#fde68a"
                        />
                        <rect
                          x={px + 8}
                          y={py + cell - 22}
                          width={3}
                          height={14}
                          fill="#fde68a"
                        />
                        <rect
                          x={px + cell - 22}
                          y={py + cell - 11}
                          width={14}
                          height={3}
                          fill="#fde68a"
                        />
                        <rect
                          x={px + cell - 11}
                          y={py + cell - 22}
                          width={3}
                          height={14}
                          fill="#fde68a"
                        />
                      </g>
                    )}

                  {/* Wait-1-Turn Footing Box */}
                  {safeStep && isWaitTile && !highlightSlots && !editorMode && (
                    <rect
                      x={px + 6}
                      y={py + 6}
                      width={cell - 12}
                      height={cell - 12}
                      fill="none"
                      stroke="#fbbf24"
                      strokeOpacity="0.7"
                      strokeWidth="2"
                    />
                  )}
                </g>
              );
            })
          )}

          {/* Cinematic top-down falloff and object light pools */}
          <rect
            x={padX}
            y={padTop}
            width={boardPx}
            height={boardPx}
            fill="#020712"
            fillOpacity="0.14"
            pointerEvents="none"
            data-ambient-dim="0.14"
          />
          <rect
            x={padX}
            y={padTop}
            width={boardPx}
            height={boardPx}
            fill={`url(#${id('room-light')})`}
            pointerEvents="none"
          />
          <g pointerEvents="none">
            {glowSpots.map((spot) => (
              <ellipse
                key={spot.key}
                cx={spot.x}
                cy={spot.y}
                rx={spot.r}
                ry={spot.r * 0.62}
                fill={`url(#${id(`glow-${spot.color}`)})`}
              />
            ))}
          </g>

          {/* Only walked steps leave a trail; paired vents are marked on the grates. */}
          {playerRoute && playerRoute.length > 1 && (
            <g pointerEvents="none">
              {playerRoute.slice(0, -1).map((pt, idx) => {
                const next = playerRoute[idx + 1]!;
                if (Math.abs(pt.x - next.x) + Math.abs(pt.y - next.y) !== 1)
                  return null;
                return (
                  <line
                    key={`ink-${idx}`}
                    x1={cx(pt.x)}
                    y1={cy(pt.y)}
                    x2={cx(next.x)}
                    y2={cy(next.y)}
                    stroke="#a5b3c8"
                    strokeWidth="2"
                    strokeOpacity="0.28"
                  />
                );
              })}
            </g>
          )}

          {editorMode &&
            floor.guards.map((guard) => (
              <polyline
                key={`trace-${guard.id}`}
                pointerEvents="none"
                points={[...guard.frames, guard.frames[0]!]
                  .map((tile) => `${cx(tile.x)},${cy(tile.y)}`)
                  .join(' ')}
                fill="none"
                stroke="#c5b3ff"
                strokeOpacity=".45"
                strokeWidth="2"
              />
            ))}

          {/* A dim torch preview shows next-turn danger without a patrol track. */}
          <g pointerEvents="none">
            {nextConeGeometry.map(
              (beam, i) =>
                beam && (
                  <g
                    key={`next-cone-${i}`}
                    clipPath={`url(#${id(`beam-clip-1-${i}`)})`}
                    data-patrol-beam="next"
                    data-guard-id={floor.guards[i]?.id}
                  >
                    <polygon
                      points={beam.outer}
                      fill="#f6bd72"
                      fillOpacity="0.26"
                    />
                  </g>
                )
            )}
          </g>

          {/* A bright warm beam starts exactly at each held torch lens. */}
          <g pointerEvents="none" className="animate-vision-breathe">
            {coneGeometry.map((cone, i) =>
              cone ? (
                <g
                  key={`cone-${i}`}
                  clipPath={`url(#${id(`beam-clip-0-${i}`)})`}
                  data-patrol-beam="current"
                  data-guard-id={floor.guards[i]?.id}
                >
                  {cone.visionTiles.slice(1).map((tile) => (
                    <rect
                      key={`${tile.x},${tile.y}`}
                      x={padX + tile.x * cell + 2}
                      y={padTop + tile.y * cell + 2}
                      width={cell - 4}
                      height={cell - 4}
                      fill={`url(#${id('sight-stripes')})`}
                    />
                  ))}
                  <polygon
                    points={cone.outer}
                    fill={`url(#${id(`cone-${i}`)})`}
                    stroke={
                      status === 'caught' && caughtBy === 'guard'
                        ? '#f87171'
                        : '#ffe3a1'
                    }
                    strokeOpacity={
                      status === 'caught' && caughtBy === 'guard' ? 1 : 0.62
                    }
                    strokeWidth="2"
                  />
                  <polygon
                    points={cone.core}
                    fill={`url(#${id(`cone-${i}`)})`}
                    fillOpacity="0.86"
                  />
                </g>
              ) : null
            )}
          </g>

          {/* Show the laser state that applies to the player's next move. */}
          {floor.lasers.map((l, i) => {
            const active = isLaserActive(l, hazardTurn);
            const x0 = padX + l.x * cell + 5;
            const x1 = padX + (l.x + 1) * cell - 5;
            const yMid = cy(l.y);
            return (
              <g
                key={`laser-${i}`}
                pointerEvents="none"
                data-laser-tile={`${l.x},${l.y}`}
                data-laser-active={active}
              >
                {active && (
                  <rect
                    x={padX + l.x * cell + 2}
                    y={padTop + l.y * cell + 2}
                    width={cell - 4}
                    height={cell - 4}
                    fill={`url(#${id('danger-px')})`}
                  />
                )}
                <rect
                  x={x0 - 2}
                  y={yMid - 5}
                  width={8}
                  height={10}
                  fill="#091124"
                  stroke="#fbbf24"
                  strokeWidth="1.5"
                />
                <rect
                  x={x1 - 6}
                  y={yMid - 5}
                  width={8}
                  height={10}
                  fill="#091124"
                  stroke="#fbbf24"
                  strokeWidth="1.5"
                />
                {active && (
                  <>
                    <rect
                      x={x0 + 6}
                      y={yMid - 12}
                      width={x1 - x0 - 12}
                      height={24}
                      fill="#7f1d1d"
                      fillOpacity="0.5"
                    />
                    <rect
                      x={x0 + 6}
                      y={yMid - 12}
                      width={x1 - x0 - 12}
                      height={4}
                      fill={`url(#${id('danger-px')})`}
                    />
                    <rect
                      x={x0 + 6}
                      y={yMid + 8}
                      width={x1 - x0 - 12}
                      height={4}
                      fill={`url(#${id('danger-px')})`}
                    />
                    <rect
                      x={x0 + 6}
                      y={yMid - 4}
                      width={x1 - x0 - 12}
                      height={8}
                      fill="#ef4444"
                    />
                  </>
                )}
                <line
                  x1={x0 + 6}
                  y1={yMid}
                  x2={x1 - 6}
                  y2={yMid}
                  stroke={active ? '#fff1f2' : '#94a3b8'}
                  strokeWidth={2}
                  strokeOpacity={active ? 1 : 0.45}
                />
              </g>
            );
          })}

          {(floor.security ?? []).map((tile) => (
            <SecurityTileArt
              key={`${tile.x},${tile.y}`}
              tile={tile}
              x={cx(tile.x)}
              y={cy(tile.y)}
              size={cell}
              hasLoot={hasLoot}
              hazardTurn={hazardTurn}
            />
          ))}
          <ExitDoorArt
            x={cx(floor.exit.x)}
            y={cy(floor.exit.y)}
            size={cell}
            open={hasLoot}
          />
          {floor.vents.flatMap((vent, i) =>
            [vent.a, vent.b].map(({ x, y }) => (
              <VentGrateArt
                key={`${x},${y}`}
                x={cx(x)}
                y={cy(y)}
                size={cell}
                pair={i + 1}
              />
            ))
          )}

          {/* Layer 2: 2.5D Painter's-Order Pixel Sprites (Walls, Gems, Police, Thief) */}
          {Array.from({ length: floor.size }).map((_, y) => (
            <g key={`row-${y}`} pointerEvents="none">
              {/* Connected wall tops with a short south-facing steel edge */}
              {Array.from({ length: floor.size }).map((__, x) => {
                const p = { x, y };
                if (!isWall(floor, p)) return null;
                const px = padX + x * cell;
                const py = padTop + y * cell;
                const n = wallAt(x, y - 1);
                const s = wallAt(x, y + 1);
                const w = wallAt(x - 1, y);
                const e = wallAt(x + 1, y);
                const capTop = py - (n ? 2 : 4);
                const capBottom = py + cell - (s ? 2 : 20);
                const faceH = py + cell - capBottom;
                return (
                  <g key={`wall-${x}-${y}`}>
                    {!s && (
                      <>
                        <rect
                          x={px + 4}
                          y={py + cell - 1}
                          width={cell - 8}
                          height="5"
                          fill="#040711"
                          fillOpacity="0.5"
                        />
                        {/* South-facing steel face */}
                        <rect
                          x={px + 2}
                          y={capBottom}
                          width={cell - 4}
                          height={faceH}
                          fill="#2b172a"
                        />
                        <rect
                          x={px + 2}
                          y={capBottom}
                          width={cell - 4}
                          height="2"
                          fill="#6e3151"
                        />
                        <rect
                          x={px + 4}
                          y={capBottom + 6}
                          width={cell - 8}
                          height="2"
                          fill="#0c1526"
                        />
                        <rect
                          x={px + 4}
                          y={capBottom + 12}
                          width={cell - 8}
                          height="2"
                          fill="#0c1526"
                        />
                        <rect
                          x={px + 18}
                          y={capBottom + 2}
                          width="2"
                          height="6"
                          fill="#0c1526"
                        />
                        <rect
                          x={px + 40}
                          y={capBottom + 8}
                          width="2"
                          height="6"
                          fill="#0c1526"
                        />
                        <rect
                          x={px + 10}
                          y={capBottom + 14}
                          width="2"
                          height={Math.max(2, faceH - 16)}
                          fill="#0c1526"
                        />
                      </>
                    )}
                    {/* Continuous raised top surface */}
                    <rect
                      x={px + 1}
                      y={capTop}
                      width={cell - 2}
                      height={capBottom - capTop}
                      fill={n && s && w && e ? '#231926' : '#512d42'}
                    />
                    <rect
                      x={px + 1}
                      y={capTop}
                      width={cell - 2}
                      height={capBottom - capTop}
                      fill={`url(#${id('wall-brick')})`}
                    />
                    {!n && (
                      <rect
                        x={px + 1}
                        y={capTop}
                        width={cell - 2}
                        height="3"
                        fill="#9d5076"
                      />
                    )}
                    {!w && (
                      <rect
                        x={px + 1}
                        y={capTop}
                        width="3"
                        height={capBottom - capTop}
                        fill="#794460"
                      />
                    )}
                    {!e && (
                      <rect
                        x={px + cell - 4}
                        y={capTop}
                        width="3"
                        height={capBottom - capTop}
                        fill="#1c2940"
                      />
                    )}
                    {!s && (
                      <rect
                        x={px + 1}
                        y={capBottom - 3}
                        width={cell - 2}
                        height="3"
                        fill="#1c2940"
                      />
                    )}
                    {!n && !w && (
                      <rect
                        x={px + 5}
                        y={capTop + 5}
                        width="3"
                        height="3"
                        fill="#9db0c8"
                      />
                    )}
                    {!n && !e && (
                      <rect
                        x={px + cell - 8}
                        y={capTop + 5}
                        width="3"
                        height="3"
                        fill="#9db0c8"
                      />
                    )}
                    {!s && !w && (
                      <rect
                        x={px + 5}
                        y={capBottom - 8}
                        width="3"
                        height="3"
                        fill="#0e1728"
                      />
                    )}
                    {!s && !e && (
                      <rect
                        x={px + cell - 8}
                        y={capBottom - 8}
                        width="3"
                        height="3"
                        fill="#0e1728"
                      />
                    )}
                  </g>
                );
              })}

              {/* Pixel Diamond Loot on Row y */}
              {!hasLoot &&
                floor.loot.y === y &&
                (() => {
                  const lx = cx(floor.loot.x);
                  const ly = cy(floor.loot.y);
                  return (
                    <g>
                      <rect
                        x={lx - 14}
                        y={ly + 11}
                        width={28}
                        height={8}
                        fill="#040711"
                        fillOpacity="0.7"
                      />
                      <rect
                        x={lx - 12}
                        y={ly + 10}
                        width={24}
                        height={6}
                        fill="#155e75"
                        stroke="#67e8f9"
                        strokeWidth="1.5"
                      />
                      <g className="animate-gem-float">
                        <PixelSprite
                          grid={DIAMOND_GRID}
                          palette={DIAMOND_PALETTE}
                          cx={lx}
                          cy={ly - 3}
                          px={2.8}
                        />
                      </g>
                      <rect
                        x={lx + 15}
                        y={ly - 18}
                        width={3}
                        height={9}
                        fill="#ffffff"
                      />
                      <rect
                        x={lx + 12}
                        y={ly - 15}
                        width={9}
                        height={3}
                        fill="#ffffff"
                      />
                    </g>
                  );
                })()}

              {/* Pixel Bonus Ruby on Row y */}
              {floor.bonus &&
                !hasBonus &&
                floor.bonus.y === y &&
                (() => {
                  const rx = cx(floor.bonus.x);
                  const ry = cy(floor.bonus.y);
                  return (
                    <g>
                      <rect
                        x={rx - 10}
                        y={ry + 11}
                        width={20}
                        height={6}
                        fill="#040711"
                        fillOpacity="0.7"
                      />
                      <g className="animate-gem-float">
                        <PixelSprite
                          grid={RUBY_GRID}
                          palette={RUBY_PALETTE}
                          cx={rx}
                          cy={ry}
                          px={2.8}
                        />
                      </g>
                    </g>
                  );
                })()}
            </g>
          ))}

          {/* Keep the same actor nodes across rows and turns so quick inputs
              continue from the currently displayed position. */}
          <g pointerEvents="none">
            {floor.guards.map((guard) => {
              const frame = getGuardFrame(guard, turn);
              const isDog = guard.kind === 'dog';
              const torch = isDog
                ? null
                : getPoliceTorchPose(0, 0, frame.dir, characterPixel);
              const spotted =
                status === 'caught' &&
                (isDog
                  ? caughtBy === 'dog' && samePoint(frame, playerPos)
                  : caughtBy === 'guard' &&
                    getGuardVisionTiles(floor, guard, turn).some((tile) =>
                      samePoint(tile, playerPos)
                    ));
              return (
                <g
                  key={guard.id}
                  className="board-character"
                  data-patrol-tile={`${frame.x},${frame.y}`}
                  style={{ transform: actorPosition(frame) }}
                >
                  <rect
                    x="-15"
                    y={isDog ? 13 : 23}
                    width="30"
                    height="6"
                    fill="#040711"
                    fillOpacity=".55"
                  />
                  <HeistCharacter
                    kind={isDog ? 'dog' : 'cop'}
                    facing={frame.dir}
                    cx={0}
                    cy={0}
                    px={characterPixel}
                  />
                  {torch && (
                    <>
                      <circle
                        cx={torch.lensX}
                        cy={torch.lensY}
                        r="17"
                        fill={`url(#${id('torch-lens')})`}
                      />
                      <circle
                        cx={torch.lensX}
                        cy={torch.lensY}
                        r="2.6"
                        fill="#fffdf5"
                      />
                    </>
                  )}
                  {spotted && (
                    <g className="animate-alert-pop">
                      <rect
                        x="-10"
                        y="-36"
                        width="20"
                        height="18"
                        fill="#fbbf24"
                        stroke="#091124"
                        strokeWidth="2"
                      />
                      <path d="M-2-33h4v7h-4zm0 9h4v3h-4z" fill="#091124" />
                    </g>
                  )}
                </g>
              );
            })}
            <g
              className={
                ventJump
                  ? 'board-character board-character--warp'
                  : 'board-character'
              }
              data-thief-tile={`${playerPos.x},${playerPos.y}`}
              style={{ transform: actorPosition(playerPos) }}
            >
              {status === 'caught' && (
                <rect
                  x="-24"
                  y="-24"
                  width="48"
                  height="48"
                  fill="#ef4444"
                  fillOpacity=".28"
                  stroke="#ef4444"
                  strokeWidth="3"
                  className="animate-caught-flare"
                />
              )}
              <rect
                x="-15"
                y="23"
                width="30"
                height="6"
                fill="#040711"
                fillOpacity=".55"
              />
              <rect
                x="-26"
                y="-26"
                width="52"
                height="52"
                fill="#fbbf24"
                fillOpacity=".16"
                stroke={
                  status === 'caught'
                    ? '#ef4444'
                    : status === 'cleared'
                      ? '#4ade80'
                      : '#fbbf24'
                }
                strokeWidth="2"
              />
              <HeistCharacter
                kind="thief"
                facing={playerFacing}
                cx={0}
                cy={0}
                px={characterPixel}
              />
              {hasLoot && (
                <PixelSprite
                  grid={DIAMOND_GRID}
                  palette={DIAMOND_PALETTE}
                  cx={17}
                  cy={-12}
                  px={1.1}
                />
              )}
            </g>
          </g>

          <g pointerEvents="none">
            {nextPatrols.map(({ guard, frame }) => {
              if (samePoint(frame, getGuardFrame(guard, turn))) return null;
              return guard.kind === 'dog' ? (
                <g
                  key={guard.id}
                  transform={`translate(${cx(frame.x) + 17},${cy(frame.y) - 17}) scale(.85)`}
                  fill="#e4c7fa"
                  data-next-dog-tile={`${frame.x},${frame.y}`}
                >
                  <path d="M-9 6c0-5 5-10 9-10s9 5 9 10c0 5-6 3-9 3s-9 2-9-3Z" />
                  <circle cx="-10" cy="-4" r="2.8" />
                  <circle cx="-4" cy="-9" r="2.8" />
                  <circle cx="4" cy="-9" r="2.8" />
                  <circle cx="10" cy="-4" r="2.8" />
                </g>
              ) : (
                <ellipse
                  key={guard.id}
                  cx={cx(frame.x)}
                  cy={cy(frame.y)}
                  rx="29"
                  ry="25"
                  fill={`url(#${id('glow-gold')})`}
                />
              );
            })}
          </g>

          {/* Layer 3: Full-cell Hit Targets */}
          {Array.from({ length: floor.size }).map((_, y) =>
            Array.from({ length: floor.size }).map((__, x) => {
              const p = { x, y };
              const label = tileLabel(p);
              const canReach = canMoveTo(p);
              const isSlot = slotSet.has(`${x},${y}`);
              return (
                <rect
                  key={`hit-${x}-${y}`}
                  x={padX + x * cell}
                  y={padTop + y * cell}
                  width={cell}
                  height={cell}
                  fill="transparent"
                  role="button"
                  aria-label={
                    !editorMode && canReach && samePoint(p, playerPos)
                      ? 'Wait on your tile'
                      : `Tile ${x + 1}, ${y + 1}, ${label}`
                  }
                  aria-disabled={!interactive || !(editorMode || canReach)}
                  data-cell={`${x},${y}`}
                  onPointerEnter={(event) => {
                    if (event.pointerType !== 'touch') setInspected(p);
                  }}
                  onFocus={() => setInspected(p)}
                  tabIndex={interactive && (editorMode || canReach) ? 0 : -1}
                  onClick={(event) => {
                    if (!interactive) return;
                    if (editorMode || canReach) {
                      onCellTap(p);
                      return;
                    }
                    const square = event.currentTarget.getBoundingClientRect();
                    const snap = [
                      {
                        point: { x: x - 1, y },
                        distance: event.clientX - square.left,
                      },
                      {
                        point: { x: x + 1, y },
                        distance: square.right - event.clientX,
                      },
                      {
                        point: { x, y: y - 1 },
                        distance: event.clientY - square.top,
                      },
                      {
                        point: { x, y: y + 1 },
                        distance: square.bottom - event.clientY,
                      },
                    ]
                      .filter(
                        ({ point, distance }) =>
                          distance >= 0 &&
                          distance <= 5 &&
                          !samePoint(point, playerPos) &&
                          canMoveTo(point)
                      )
                      .sort((a, b) => a.distance - b.distance)[0];
                    if (snap) onCellTap(snap.point);
                    else setInspected(p);
                  }}
                  onKeyDown={(e) => {
                    if (
                      interactive &&
                      (e.key === 'Enter' || e.key === ' ') &&
                      (editorMode || canReach)
                    ) {
                      e.preventDefault();
                      onCellTap(p);
                    }
                  }}
                  className={`tile-target ${interactive && (editorMode || canReach || isSlot) ? 'cursor-pointer' : 'cursor-default'}`}
                />
              );
            })
          )}

          {/* Pixel Corner Brackets */}
          <g fill="#fbbf24" pointerEvents="none">
            <rect x="4" y="4" width="12" height="3" />
            <rect x="4" y="4" width="3" height="12" />
            <rect x={totalW - 16} y="4" width="12" height="3" />
            <rect x={totalW - 7} y="4" width="3" height="12" />
            <rect x="4" y={totalH - 7} width="12" height="3" />
            <rect x="4" y={totalH - 16} width="3" height="12" />
            <rect x={totalW - 16} y={totalH - 7} width="12" height="3" />
            <rect x={totalW - 7} y={totalH - 16} width="3" height="12" />
          </g>
        </svg>
      </div>

      {/* Pixel Frame Rail */}
      <div className="flex items-center justify-between gap-2 px-2 pt-1.5 pb-0.5 font-mono text-xs tracking-[0.12em] text-[#fbbf24]/85">
        <span className="shrink-0">VAULT</span>
        <span className="min-w-0 truncate text-[#f5ebd6]/75">
          {floor.title.toUpperCase()}
        </span>
        <span className="shrink-0">
          {floor.size}×{floor.size}
        </span>
      </div>
      <p
        data-tile-inspector
        className="min-h-10 px-2 pt-1 text-xs leading-snug text-[#d1c6e2]"
        aria-live="polite"
      >
        {inspected
          ? `${inspected.x + 1}, ${inspected.y + 1} · ${tileLabel(inspected)}`
          : 'Hover or focus a tile to inspect its timing and rules.'}
      </p>
    </div>
  );
};
