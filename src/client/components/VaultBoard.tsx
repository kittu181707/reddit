import { useId } from 'react';
import {
  DIR_DELTA,
  getGuardFrame,
  getGuardVisionTiles,
  isAdjacentOrSame,
  isLaserActive,
  isWall,
  samePoint,
} from '../../shared/engine';
import type { FloorConfig, Point } from '../../shared/types';
import { PixelSprite } from './PixelSprites';
import {
  COP_GRID,
  COP_PALETTE,
  DIAMOND_GRID,
  DIAMOND_PALETTE,
  RUBY_GRID,
  RUBY_PALETTE,
  THIEF_GRID,
  THIEF_PALETTE,
} from './pixelData';

type VaultBoardProps = {
  floor: FloorConfig;
  playerPos: Point;
  playerRoute?: Point[];
  pulseTile?: Point | null;
  turn: number;
  hasLoot: boolean;
  hasBonus: boolean;
  status: 'playing' | 'caught' | 'cleared';
  caughtBy?: 'guard' | 'laser' | null;
  showGhost: boolean;
  highlightSlots?: Point[];
  selectedSlot?: Point | null;
  interactive?: boolean;
  onCellTap: (p: Point) => void;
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
  showGhost,
  highlightSlots,
  selectedSlot,
  interactive = true,
  onCellTap,
}: VaultBoardProps) => {
  // 64 = 16x16 pixel grid at 4 SVG units per game pixel
  const cell = 64;
  const padX = 8;
  const padTop = 20;
  const padBottom = 8;
  const boardPx = floor.size * cell;
  const totalW = boardPx + padX * 2;
  const totalH = boardPx + padTop + padBottom;

  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const id = (name: string) => `vl-${uid}-${name}`;

  const cx = (x: number) => padX + x * cell + cell / 2;
  const cy = (y: number) => padTop + y * cell + cell / 2;

  const visionSet = new Set<string>();
  for (const g of floor.guards) {
    for (const t of getGuardVisionTiles(floor, g, turn)) {
      visionSet.add(`${t.x},${t.y}`);
    }
  }

  const slotSet = new Set(
    (highlightSlots ?? []).map((s) => `${s.x},${s.y}`)
  );

  // Flashlight cone polygons
  const coneGeometry = floor.guards.map((guard) => {
    const visionTiles = getGuardVisionTiles(floor, guard, turn);
    if (visionTiles.length <= 1) return null;
    const cur = getGuardFrame(guard, turn);
    const d = DIR_DELTA[cur.dir];
    const perp = { x: -d.y, y: d.x };
    const last = visionTiles[visionTiles.length - 1]!;
    const gx = cx(cur.x);
    const gy = cy(cur.y);
    const ox = gx + d.x * 8;
    const oy = gy + d.y * 8;
    const fx = cx(last.x) + d.x * (cell / 2 - 4);
    const fy = cy(last.y) + d.y * (cell / 2 - 4);
    return {
      guard,
      gx,
      gy,
      fx,
      fy,
      p1: `${ox + perp.x * 8},${oy + perp.y * 8}`,
      p2: `${fx + perp.x * 26},${fy + perp.y * 26}`,
      p3: `${fx - perp.x * 26},${fy - perp.y * 26}`,
      p4: `${ox - perp.x * 8},${oy - perp.y * 8}`,
    };
  });

  const guardsByRow = Array.from({ length: floor.size }, () =>
    [] as Array<{ guard: (typeof floor.guards)[number]; x: number; y: number }>
  );
  for (const g of floor.guards) {
    const cur = getGuardFrame(g, turn);
    const row = guardsByRow[cur.y];
    if (row) row.push({ guard: g, x: cur.x, y: cur.y });
  }

  return (
    <div className="pixel-frame w-full max-w-[min(94vw,66vh,540px)] mx-auto select-none p-1">
      <div className="relative overflow-hidden bg-[#080d1a]">
        <svg
          viewBox={`0 0 ${totalW} ${totalH}`}
          className="block w-full h-auto touch-manipulation"
          shapeRendering="crispEdges"
          role="img"
          aria-label={`Vault floor ${floor.floorIndex}: ${floor.title}`}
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
              <rect width="12" height="12" fill="#dc2626" fillOpacity="0.18" />
              <rect x="0" y="0" width="5" height="12" fill="#f97316" fillOpacity="0.48" />
            </pattern>

            {coneGeometry.map((cone, i) =>
              cone ? (
                <linearGradient
                  key={`cone-${i}`}
                  id={id(`cone-${i}`)}
                  gradientUnits="userSpaceOnUse"
                  x1={cone.gx}
                  y1={cone.gy}
                  x2={cone.fx}
                  y2={cone.fy}
                >
                  <stop offset="0%" stopColor="#fde047" stopOpacity="0.28" />
                  <stop offset="65%" stopColor="#f97316" stopOpacity="0.14" />
                  <stop offset="100%" stopColor="#ef4444" stopOpacity="0.03" />
                </linearGradient>
              ) : null
            )}
          </defs>

          {/* Outer Pixel Room Backdrop */}
          <rect x="0" y="0" width={totalW} height={totalH} fill="#090e1c" />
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

          {/* Layer 1: Pixel-Art Flagstone Floor Tiles */}
          {Array.from({ length: floor.size }).map((_, y) =>
            Array.from({ length: floor.size }).map((__, x) => {
              const p = { x, y };
              const wall = isWall(floor, p);
              const inVision = visionSet.has(`${x},${y}`);
              const canReach =
                interactive &&
                status === 'playing' &&
                !wall &&
                isAdjacentOrSame(playerPos, p);
              const isWaitTile = samePoint(playerPos, p);
              const isSlot = slotSet.has(`${x},${y}`);
              const isSelectedSlot =
                selectedSlot !== undefined &&
                selectedSlot !== null &&
                samePoint(selectedSlot, p);

              const px = padX + x * cell;
              const py = padTop + y * cell;
              const parity = (x + y) % 2 === 0;
              const tileBase = parity ? '#1d2742' : '#172038';
              const tileShade = parity ? '#141c32' : '#10182b';
              const tileLight = parity ? '#2a3759' : '#232f4d';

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
                  {/* Pixel Bevel Top-Left & Shadow Bottom-Right */}
                  <rect x={px + 2} y={py + 2} width={cell - 4} height={2} fill={tileLight} />
                  <rect x={px + 2} y={py + 2} width={2} height={cell - 4} fill={tileLight} />
                  <rect x={px + 2} y={py + cell - 4} width={cell - 4} height={2} fill={tileShade} />
                  <rect x={px + cell - 4} y={py + 2} width={2} height={cell - 4} fill={tileShade} />
                  {/* Tiny Pixel Corner Rivets */}
                  {!wall && (
                    <>
                      <rect x={px + 6} y={py + 6} width={2} height={2} fill="#475569" />
                      <rect x={px + cell - 8} y={py + 6} width={2} height={2} fill="#475569" />
                      <rect x={px + 6} y={py + cell - 8} width={2} height={2} fill="#334155" />
                      <rect x={px + cell - 8} y={py + cell - 8} width={2} height={2} fill="#334155" />
                    </>
                  )}

                  {/* Police Vision Pixel Hazard Stripes */}
                  {inVision && !wall && (
                    <>
                      <rect
                        x={px + 2}
                        y={py + 2}
                        width={cell - 4}
                        height={cell - 4}
                        fill={`url(#${id('danger-px')})`}
                      />
                      <rect
                        x={px + 2}
                        y={py + 2}
                        width={cell - 4}
                        height={cell - 4}
                        fill="none"
                        stroke="#ef4444"
                        strokeWidth="2"
                      />
                    </>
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

                  {/* Glowing Cyan Pixel Corner Brackets on Reachable Moves */}
                  {canReach && !isWaitTile && !highlightSlots && (
                    <g className="vault-reach">
                      <rect
                        x={px + 4}
                        y={py + 4}
                        width={cell - 8}
                        height={cell - 8}
                        fill="#67e8f9"
                        fillOpacity="0.08"
                      />
                      {/* Pixel L-Corners */}
                      <rect x={px + 4} y={py + 4} width={10} height={3} fill="#a5f3fc" />
                      <rect x={px + 4} y={py + 4} width={3} height={10} fill="#a5f3fc" />
                      <rect x={px + cell - 14} y={py + 4} width={10} height={3} fill="#a5f3fc" />
                      <rect x={px + cell - 7} y={py + 4} width={3} height={10} fill="#a5f3fc" />
                      <rect x={px + 4} y={py + cell - 7} width={10} height={3} fill="#a5f3fc" />
                      <rect x={px + 4} y={py + cell - 14} width={3} height={10} fill="#a5f3fc" />
                      <rect x={px + cell - 14} y={py + cell - 7} width={10} height={3} fill="#a5f3fc" />
                      <rect x={px + cell - 7} y={py + cell - 14} width={3} height={10} fill="#a5f3fc" />
                    </g>
                  )}

                  {/* First-Move Pulsing Pixel Guide */}
                  {pulseTile &&
                    samePoint(pulseTile, p) &&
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
                        <rect x={px + 8} y={py + 8} width={14} height={3} fill="#fde68a" />
                        <rect x={px + 8} y={py + 8} width={3} height={14} fill="#fde68a" />
                        <rect x={px + cell - 22} y={py + 8} width={14} height={3} fill="#fde68a" />
                        <rect x={px + cell - 11} y={py + 8} width={3} height={14} fill="#fde68a" />
                        <rect x={px + 8} y={py + cell - 11} width={14} height={3} fill="#fde68a" />
                        <rect x={px + 8} y={py + cell - 22} width={3} height={14} fill="#fde68a" />
                        <rect x={px + cell - 22} y={py + cell - 11} width={14} height={3} fill="#fde68a" />
                        <rect x={px + cell - 11} y={py + cell - 22} width={3} height={14} fill="#fde68a" />
                      </g>
                    )}

                  {/* Wait-1-Turn Footing Box */}
                  {canReach && isWaitTile && !highlightSlots && (
                    <rect
                      x={px + 6}
                      y={py + 6}
                      width={cell - 12}
                      height={cell - 12}
                      fill="none"
                      stroke="#fbbf24"
                      strokeOpacity="0.7"
                      strokeWidth="2"
                      strokeDasharray="4 4"
                    />
                  )}
                </g>
              );
            })
          )}

          {/* Pixel Vent Conduit Links */}
          {floor.vents.map((v, i) => (
            <line
              key={`vent-link-${i}`}
              x1={cx(v.a.x)}
              y1={cy(v.a.y)}
              x2={cx(v.b.x)}
              y2={cy(v.b.y)}
              stroke="#2dd4bf"
              strokeOpacity="0.38"
              strokeWidth="2"
              strokeDasharray="4 4"
              className="animate-orbit-dash"
              pointerEvents="none"
            />
          ))}

          {/* Pixel Steel Floor Vents */}
          {floor.vents.map((v, i) => (
            <g key={`vent-${i}`} pointerEvents="none">
              {[v.a, v.b].map((pt, j) => {
                const vx = cx(pt.x);
                const vy = cy(pt.y);
                return (
                  <g key={`vp-${j}`}>
                    <rect x={vx - 18} y={vy - 14} width={36} height={28} fill="#091124" />
                    <rect x={vx - 16} y={vy - 12} width={32} height={24} fill="#0f3d44" stroke="#2dd4bf" strokeWidth="2" />
                    <rect x={vx - 11} y={vy - 7} width={22} height={3} fill="#5eead4" />
                    <rect x={vx - 11} y={vy - 1} width={22} height={3} fill="#5eead4" />
                    <rect x={vx - 11} y={vy + 5} width={22} height={3} fill="#5eead4" />
                  </g>
                );
              })}
            </g>
          ))}

          {/* Player Route Ink Trail */}
          {playerRoute && playerRoute.length > 1 && (
            <g pointerEvents="none">
              {playerRoute.slice(0, -1).map((pt, idx) => {
                const next = playerRoute[idx + 1]!;
                const isJump =
                  Math.abs(pt.x - next.x) + Math.abs(pt.y - next.y) > 1;
                return (
                  <line
                    key={`ink-${idx}`}
                    x1={cx(pt.x)}
                    y1={cy(pt.y)}
                    x2={cx(next.x)}
                    y2={cy(next.y)}
                    stroke={isJump ? '#2dd4bf' : '#f8fafc'}
                    strokeWidth="2.5"
                    strokeOpacity="0.45"
                    strokeDasharray={isJump ? '4 4' : '6 4'}
                  />
                );
              })}
            </g>
          )}

          {/* House Ghost Route */}
          {showGhost && floor.houseGhost.length > 1 && (
            <g pointerEvents="none">
              {floor.houseGhost.slice(0, -1).map((pt, idx) => {
                const next = floor.houseGhost[idx + 1]!;
                const isJump =
                  Math.abs(pt.x - next.x) + Math.abs(pt.y - next.y) > 1;
                return (
                  <line
                    key={`g-${idx}`}
                    x1={cx(pt.x)}
                    y1={cy(pt.y)}
                    x2={cx(next.x)}
                    y2={cy(next.y)}
                    stroke={isJump ? '#2dd4bf' : '#fbbf24'}
                    strokeWidth="3"
                    strokeOpacity="0.88"
                    strokeDasharray={isJump ? '4 4' : '6 4'}
                  />
                );
              })}
            </g>
          )}

          {/* Guard Flashlight Beams */}
          <g pointerEvents="none" className="animate-vision-breathe">
            {coneGeometry.map((cone, i) =>
              cone ? (
                <polygon
                  key={`cone-${i}`}
                  points={`${cone.p1} ${cone.p2} ${cone.p3} ${cone.p4}`}
                  fill={`url(#${id(`cone-${i}`)})`}
                  stroke="#f97316"
                  strokeOpacity={
                    status === 'caught' && caughtBy === 'guard' ? 0.9 : 0.4
                  }
                  strokeWidth={
                    status === 'caught' && caughtBy === 'guard' ? 2 : 1
                  }
                />
              ) : null
            )}
          </g>

          {/* Pixel Lasers */}
          {floor.lasers.map((l, i) => {
            const active = isLaserActive(l, turn);
            const nextActive = isLaserActive(l, turn + 1);
            const x0 = padX + l.x * cell + 5;
            const x1 = padX + (l.x + 1) * cell - 5;
            const yMid = cy(l.y);
            return (
              <g key={`laser-${i}`} pointerEvents="none">
                <rect x={x0 - 2} y={yMid - 5} width={8} height={10} fill="#091124" stroke="#fbbf24" strokeWidth="1.5" />
                <rect x={x1 - 6} y={yMid - 5} width={8} height={10} fill="#091124" stroke="#fbbf24" strokeWidth="1.5" />
                {active && (
                  <rect
                    x={x0 + 6}
                    y={yMid - 5}
                    width={x1 - x0 - 12}
                    height={10}
                    fill="#ef4444"
                    fillOpacity="0.38"
                  />
                )}
                <line
                  x1={x0 + 6}
                  y1={yMid}
                  x2={x1 - 6}
                  y2={yMid}
                  stroke={active ? '#fef08a' : '#94a3b8'}
                  strokeWidth={active ? 3 : 2}
                  strokeOpacity={active ? 1 : 0.45}
                  strokeDasharray={active ? '8 4' : '4 4'}
                  className={active ? 'animate-orbit-dash' : undefined}
                />
                {active && (
                  <g>
                    <rect x={cx(l.x) - 12} y={yMid - 20} width={24} height={12} fill="#7f1d1d" stroke="#fca5a5" strokeWidth="1.5" />
                    <text
                      x={cx(l.x)}
                      y={yMid - 11}
                      textAnchor="middle"
                      fontSize="8.5"
                      fontWeight="bold"
                      fill="#ffffff"
                      fontFamily="monospace"
                    >
                      ON
                    </text>
                  </g>
                )}
                {nextActive && !active && (
                  <g>
                    <rect x={cx(l.x) - 16} y={yMid - 20} width={32} height={12} fill="#451a03" stroke="#fbbf24" strokeWidth="1.5" />
                    <text
                      x={cx(l.x)}
                      y={yMid - 11}
                      textAnchor="middle"
                      fontSize="8.5"
                      fontWeight="bold"
                      fill="#fbbf24"
                      fontFamily="monospace"
                    >
                      NEXT
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Pixel Vault Door / Exit Hatch */}
          <g pointerEvents="none" className={hasLoot ? 'animate-lock-iris' : ''}>
            <rect
              x={cx(floor.exit.x) - 20}
              y={cy(floor.exit.y) - 20}
              width={40}
              height={40}
              fill="#091124"
            />
            <rect
              x={cx(floor.exit.x) - 18}
              y={cy(floor.exit.y) - 18}
              width={36}
              height={36}
              fill={hasLoot ? '#14532d' : '#1e293b'}
              stroke={hasLoot ? '#4ade80' : '#fbbf24'}
              strokeWidth="2.5"
            />
            {hasLoot ? (
              <>
                <rect x={cx(floor.exit.x) - 10} y={cy(floor.exit.y) - 10} width={20} height={3} fill="#4ade80" />
                <rect x={cx(floor.exit.x) - 7} y={cy(floor.exit.y) - 5} width={14} height={3} fill="#86efac" />
                <rect x={cx(floor.exit.x) - 4} y={cy(floor.exit.y)} width={8} height={3} fill="#bbf7d0" />
              </>
            ) : (
              <>
                <rect x={cx(floor.exit.x) - 5} y={cy(floor.exit.y) - 12} width={10} height={6} fill="none" stroke="#fbbf24" strokeWidth="2" />
                <rect x={cx(floor.exit.x) - 7} y={cy(floor.exit.y) - 7} width={14} height={10} fill="#fbbf24" />
                <rect x={cx(floor.exit.x) - 2} y={cy(floor.exit.y) - 4} width={4} height={4} fill="#091124" />
              </>
            )}
            <text
              x={cx(floor.exit.x)}
              y={cy(floor.exit.y) + 14}
              textAnchor="middle"
              fontSize="8.5"
              fontWeight="bold"
              fontFamily="monospace"
              fill={hasLoot ? '#86efac' : '#fbbf24'}
            >
              {hasLoot ? 'EXIT' : 'LOCK'}
            </text>
          </g>

          {/* Police Next-Turn Patrol Direction Arrows */}
          {floor.guards.map((g) => {
            const cur = getGuardFrame(g, turn);
            const nxt = getGuardFrame(g, turn + 1);
            const nd = DIR_DELTA[nxt.dir];
            const nperp = { x: -nd.y, y: nd.x };
            const gx = cx(cur.x);
            const gy = cy(cur.y);
            const nx = cx(nxt.x);
            const ny = cy(nxt.y);
            const movesNext = nxt.x !== cur.x || nxt.y !== cur.y;
            const tipX = nx + nd.x * 26;
            const tipY = ny + nd.y * 26;
            const base1X = nx + nd.x * 18 + nperp.x * 5;
            const base1Y = ny + nd.y * 18 + nperp.y * 5;
            const base2X = nx + nd.x * 18 - nperp.x * 5;
            const base2Y = ny + nd.y * 18 - nperp.y * 5;

            return (
              <g key={`tel-${g.id}`} pointerEvents="none">
                {movesNext && (
                  <>
                    <line
                      x1={gx}
                      y1={gy}
                      x2={nx}
                      y2={ny}
                      stroke="#fbbf24"
                      strokeOpacity="0.65"
                      strokeWidth="2"
                      strokeDasharray="4 3"
                    />
                    <rect
                      x={nx - 10}
                      y={ny - 10}
                      width={20}
                      height={20}
                      fill="#fbbf24"
                      fillOpacity="0.1"
                      stroke="#fbbf24"
                      strokeOpacity="0.6"
                      strokeWidth="2"
                      strokeDasharray="4 2"
                    />
                  </>
                )}
                <line
                  x1={nx}
                  y1={ny}
                  x2={nx + nd.x * 20}
                  y2={ny + nd.y * 20}
                  stroke="#fbbf24"
                  strokeWidth="2.5"
                />
                <polygon
                  points={`${tipX},${tipY} ${base1X},${base1Y} ${base2X},${base2Y}`}
                  fill="#fbbf24"
                />
              </g>
            );
          })}

          {/* Layer 2: 2.5D Painter's-Order Pixel Sprites (Walls, Gems, Police, Thief) */}
          {Array.from({ length: floor.size }).map((_, y) => (
            <g key={`row-${y}`} pointerEvents="none">
              {/* 2.5D Pixel Brick Walls */}
              {Array.from({ length: floor.size }).map((__, x) => {
                const p = { x, y };
                if (!isWall(floor, p)) return null;
                const px = padX + x * cell;
                const py = padTop + y * cell;
                return (
                  <g key={`wall-${x}-${y}`}>
                    {/* Pixel ground shadow */}
                    <rect x={px + 4} y={py + 4} width={cell - 4} height={cell} fill="#040711" fillOpacity="0.65" />
                    {/* Vertical brick face */}
                    <rect x={px + 2} y={py + cell - 18} width={cell - 4} height={16} fill="#1e293b" stroke="#091124" strokeWidth="2" />
                    <rect x={px + 4} y={py + cell - 12} width={cell - 8} height={2} fill="#0f172a" />
                    <rect x={px + 22} y={py + cell - 18} width={2} height={6} fill="#0f172a" />
                    <rect x={px + 42} y={py + cell - 10} width={2} height={8} fill="#0f172a" />
                    {/* Raised Top Stone Cap */}
                    <rect x={px + 2} y={py - 8} width={cell - 4} height={cell - 10} fill="#3b4f6e" stroke="#091124" strokeWidth="2" />
                    <rect x={px + 4} y={py - 6} width={cell - 8} height={3} fill="#64748b" />
                    <rect x={px + 4} y={py - 6} width={3} height={cell - 14} fill="#52688a" />
                    <rect x={px + 8} y={py - 2} width={3} height={3} fill="#94a3b8" />
                    <rect x={px + cell - 11} y={py - 2} width={3} height={3} fill="#94a3b8" />
                    <rect x={px + 8} y={py + cell - 25} width={3} height={3} fill="#1e293b" />
                    <rect x={px + cell - 11} y={py + cell - 25} width={3} height={3} fill="#1e293b" />
                  </g>
                );
              })}

              {/* Pixel Diamond Loot on Row y */}
              {!hasLoot && floor.loot.y === y && (() => {
                const lx = cx(floor.loot.x);
                const ly = cy(floor.loot.y);
                return (
                  <g>
                    <rect x={lx - 14} y={ly + 11} width={28} height={8} fill="#040711" fillOpacity="0.7" />
                    <rect x={lx - 12} y={ly + 10} width={24} height={6} fill="#155e75" stroke="#67e8f9" strokeWidth="1.5" />
                    <g className="animate-gem-float">
                      <PixelSprite
                        grid={DIAMOND_GRID}
                        palette={DIAMOND_PALETTE}
                        cx={lx}
                        cy={ly - 3}
                        px={2.8}
                      />
                    </g>
                    <rect x={lx + 15} y={ly - 18} width={3} height={9} fill="#ffffff" />
                    <rect x={lx + 12} y={ly - 15} width={9} height={3} fill="#ffffff" />
                  </g>
                );
              })()}

              {/* Pixel Bonus Ruby on Row y */}
              {floor.bonus && !hasBonus && floor.bonus.y === y && (() => {
                const rx = cx(floor.bonus.x);
                const ry = cy(floor.bonus.y);
                return (
                  <g>
                    <rect x={rx - 10} y={ry + 11} width={20} height={6} fill="#040711" fillOpacity="0.7" />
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

              {/* Pixel Police Officer Characters on Row y */}
              {(guardsByRow[y] ?? []).map(({ guard: g, x, y: gyIdx }) => {
                const cur = getGuardFrame(g, turn);
                const d = DIR_DELTA[cur.dir];
                const gx = cx(x);
                const gy = cy(gyIdx);
                const spottedPlayer =
                  status === 'caught' &&
                  caughtBy === 'guard' &&
                  getGuardVisionTiles(floor, g, turn).some((t) =>
                    samePoint(t, playerPos)
                  );
                return (
                  <g key={`cop-${g.id}`}>
                    {/* Pixel foot shadow & danger outline */}
                    <rect x={gx - 14} y={gy + 16} width={28} height={7} fill="#040711" fillOpacity="0.75" />
                    <rect x={gx - 16} y={gy + 15} width={32} height={9} fill="none" stroke="#ef4444" strokeOpacity="0.7" strokeWidth="2" />

                    {/* Pixel Police Sprite (matching reference pixel art) */}
                    <PixelSprite
                      grid={COP_GRID}
                      palette={COP_PALETTE}
                      cx={gx}
                      cy={gy - 2}
                      px={3}
                      flipX={cur.dir === 'W'}
                    />

                    {/* Pixel Flashlight Beam Source */}
                    <rect
                      x={gx + d.x * 16 - 3}
                      y={gy + d.y * 12 - 3}
                      width={6}
                      height={6}
                      fill="#fef08a"
                      stroke="#091124"
                      strokeWidth="1.5"
                    />

                    {spottedPlayer && (
                      <g className="animate-alert-pop">
                        <rect x={gx - 10} y={gy - 36} width={20} height={18} fill="#fbbf24" stroke="#091124" strokeWidth="2" />
                        <text
                          x={gx}
                          y={gy - 22}
                          textAnchor="middle"
                          fontSize="14"
                          fontWeight="900"
                          fill="#091124"
                          fontFamily="monospace"
                        >
                          !
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Pixel Masked Thief Character on Row y */}
              {playerPos.y === y && (() => {
                const tx = cx(playerPos.x);
                const ty = cy(playerPos.y);
                return (
                  <g>
                    {status === 'caught' && (
                      <rect
                        x={tx - 24}
                        y={ty - 24}
                        width={48}
                        height={48}
                        fill="#ef4444"
                        fillOpacity="0.28"
                        stroke="#ef4444"
                        strokeWidth="3"
                        className="animate-caught-flare"
                      />
                    )}
                    {/* Pixel foot shadow + bright gold active player box */}
                    <rect x={tx - 14} y={ty + 16} width={28} height={7} fill="#040711" fillOpacity="0.75" />
                    <rect
                      x={tx - 17}
                      y={ty + 14}
                      width={34}
                      height={10}
                      fill="#fbbf24"
                      fillOpacity="0.16"
                      stroke={
                        status === 'caught'
                          ? '#ef4444'
                          : status === 'cleared'
                            ? '#4ade80'
                            : '#fbbf24'
                      }
                      strokeWidth="2"
                    />

                    {/* Pixel Thief Sprite (beanie + domino mask + striped shirt) */}
                    <PixelSprite
                      grid={THIEF_GRID}
                      palette={THIEF_PALETTE}
                      cx={tx}
                      cy={ty - 2}
                      px={3}
                    />

                    {/* Carried Diamond indicator when looted */}
                    {hasLoot && (
                      <PixelSprite
                        grid={DIAMOND_GRID}
                        palette={DIAMOND_PALETTE}
                        cx={tx + 17}
                        cy={ty - 12}
                        px={1.1}
                      />
                    )}
                  </g>
                );
              })()}
            </g>
          ))}

          {/* Layer 3: Full-cell Hit Targets */}
          {interactive &&
            Array.from({ length: floor.size }).map((_, y) =>
              Array.from({ length: floor.size }).map((__, x) => {
                const p = { x, y };
                const wall = isWall(floor, p);
                const canReach =
                  status === 'playing' && !wall && isAdjacentOrSame(playerPos, p);
                const isSlot = slotSet.has(`${x},${y}`);
                return (
                  <rect
                    key={`hit-${x}-${y}`}
                    x={padX + x * cell}
                    y={padTop + y * cell}
                    width={cell}
                    height={cell}
                    fill="transparent"
                    onClick={() => onCellTap(p)}
                    className={
                      canReach || isSlot ? 'cursor-pointer' : 'cursor-default'
                    }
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
        <span className="shrink-0">
          FL-{String(floor.floorIndex).padStart(2, '0')}
        </span>
        <span className="min-w-0 truncate text-[#f5ebd6]/75">
          {floor.title.toUpperCase()}
        </span>
        <span className="shrink-0">
          {floor.size}×{floor.size}
        </span>
      </div>
    </div>
  );
};
