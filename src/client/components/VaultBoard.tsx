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
import type { Direction, FloorConfig, Point } from '../../shared/types';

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

const DIR_OFFSET: Record<Direction, { dx: number; dy: number }> = {
  N: { dx: 0, dy: -1 },
  E: { dx: 1, dy: 0 },
  S: { dx: 0, dy: 1 },
  W: { dx: -1, dy: 0 },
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
  const cell = 56;
  const padX = 10;
  const padTop = 18;
  const padBottom = 10;
  const boardPx = floor.size * cell;
  const totalW = boardPx + padX * 2;
  const totalH = boardPx + padTop + padBottom;

  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const id = (name: string) => `vl-${uid}-${name}`;

  const cx = (x: number) => padX + x * cell + cell / 2;
  const cy = (y: number) => padTop + y * cell + cell / 2;

  // Collect all active guard vision tiles for high-contrast diagonal striping
  const visionSet = new Set<string>();
  for (const g of floor.guards) {
    for (const t of getGuardVisionTiles(floor, g, turn)) {
      visionSet.add(`${t.x},${t.y}`);
    }
  }

  const slotSet = new Set(
    (highlightSlots ?? []).map((s) => `${s.x},${s.y}`)
  );

  // Guard flashlight beam wedges
  const coneGeometry = floor.guards.map((guard) => {
    const visionTiles = getGuardVisionTiles(floor, guard, turn);
    if (visionTiles.length <= 1) return null;
    const cur = getGuardFrame(guard, turn);
    const d = DIR_DELTA[cur.dir];
    const perp = { x: -d.y, y: d.x };
    const last = visionTiles[visionTiles.length - 1]!;
    const gx = cx(cur.x);
    const gy = cy(cur.y);
    const ox = gx + d.x * 7;
    const oy = gy + d.y * 7;
    const fx = cx(last.x) + d.x * (cell / 2 - 4);
    const fy = cy(last.y) + d.y * (cell / 2 - 4);
    return {
      guard,
      gx,
      gy,
      fx,
      fy,
      p1: `${ox + perp.x * 7},${oy + perp.y * 7}`,
      p2: `${fx + perp.x * 23},${fy + perp.y * 23}`,
      p3: `${fx - perp.x * 23},${fy - perp.y * 23}`,
      p4: `${ox - perp.x * 7},${oy - perp.y * 7}`,
    };
  });

  // Index guards by current row for clean 2.5D painter's-order rendering
  const guardsByRow = Array.from({ length: floor.size }, () =>
    [] as Array<{ guard: (typeof floor.guards)[number]; x: number; y: number }>
  );
  for (const g of floor.guards) {
    const cur = getGuardFrame(g, turn);
    const row = guardsByRow[cur.y];
    if (row) row.push({ guard: g, x: cur.x, y: cur.y });
  }

  return (
    <div className="vault-frame w-full max-w-[360px] mx-auto select-none rounded-xl p-[3px]">
      <div className="relative overflow-hidden rounded-[9px]">
        <svg
          viewBox={`0 0 ${totalW} ${totalH}`}
          className="block w-full h-auto touch-manipulation"
          role="img"
          aria-label={`Vault floor ${floor.floorIndex}: ${floor.title}`}
        >
          <defs>
            <radialGradient id={id('backdrop')} cx="50%" cy="35%" r="80%">
              <stop offset="0%" stopColor="#1b2642" />
              <stop offset="60%" stopColor="#0e1526" />
              <stop offset="100%" stopColor="#070b15" />
            </radialGradient>
            <linearGradient id={id('floor-a')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#232f4b" />
              <stop offset="100%" stopColor="#182238" />
            </linearGradient>
            <linearGradient id={id('floor-b')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1d2842" />
              <stop offset="100%" stopColor="#141d31" />
            </linearGradient>
            <linearGradient id={id('wall-top')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#465c7d" />
              <stop offset="100%" stopColor="#2b3d59" />
            </linearGradient>
            <linearGradient id={id('wall-front')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#223047" />
              <stop offset="100%" stopColor="#131c2e" />
            </linearGradient>
            <linearGradient id={id('cop-uniform')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2563eb" />
              <stop offset="100%" stopColor="#1e3a8a" />
            </linearGradient>
            <linearGradient id={id('thief-hood')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#334155" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
            <linearGradient id={id('diamond-crown')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="45%" stopColor="#a5f3fc" />
              <stop offset="100%" stopColor="#22d3ee" />
            </linearGradient>
            <linearGradient id={id('diamond-pavilion')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#67e8f9" />
              <stop offset="55%" stopColor="#06b6d4" />
              <stop offset="100%" stopColor="#0e7490" />
            </linearGradient>
            <linearGradient id={id('ruby-cut')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffe4e6" />
              <stop offset="45%" stopColor="#fb7185" />
              <stop offset="100%" stopColor="#be123c" />
            </linearGradient>

            {/* Bold diagonal red/orange hazard stripes matching stealth-tactics reference */}
            <pattern
              id={id('danger-stripes')}
              width="10"
              height="10"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(-45)"
            >
              <rect width="10" height="10" fill="#ef4444" fillOpacity="0.16" />
              <rect
                x="0"
                y="0"
                width="4.5"
                height="10"
                fill="#f97316"
                fillOpacity="0.48"
              />
            </pattern>

            <pattern
              id={id('wall-brick')}
              width="14"
              height="10"
              patternUnits="userSpaceOnUse"
            >
              <line
                x1="0"
                y1="5"
                x2="14"
                y2="5"
                stroke="#0b1120"
                strokeOpacity="0.4"
                strokeWidth="1"
              />
              <line
                x1="7"
                y1="0"
                x2="7"
                y2="5"
                stroke="#0b1120"
                strokeOpacity="0.35"
                strokeWidth="1"
              />
              <line
                x1="0"
                y1="5"
                x2="0"
                y2="10"
                stroke="#0b1120"
                strokeOpacity="0.35"
                strokeWidth="1"
              />
            </pattern>

            <filter
              id={id('glow-cyan')}
              x="-80%"
              y="-80%"
              width="260%"
              height="260%"
            >
              <feGaussianBlur stdDeviation="3.4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter
              id={id('glow-gold')}
              x="-80%"
              y="-80%"
              width="260%"
              height="260%"
            >
              <feGaussianBlur stdDeviation="2.6" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter
              id={id('glow-red')}
              x="-80%"
              y="-80%"
              width="260%"
              height="260%"
            >
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter
              id={id('glow-green')}
              x="-80%"
              y="-80%"
              width="260%"
              height="260%"
            >
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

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
                  <stop offset="0%" stopColor="#fde047" stopOpacity="0.32" />
                  <stop offset="55%" stopColor="#f97316" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#ef4444" stopOpacity="0.04" />
                </linearGradient>
              ) : null
            )}
          </defs>

          {/* Museum Vault Room Backdrop */}
          <rect
            x="0"
            y="0"
            width={totalW}
            height={totalH}
            fill={`url(#${id('backdrop')})`}
          />

          {/* Outer Blueprint / Gallery Trim */}
          <rect
            x="2.5"
            y="2.5"
            width={totalW - 5}
            height={totalH - 5}
            rx="8"
            fill="none"
            stroke="#d4a843"
            strokeOpacity="0.45"
            strokeWidth="1.3"
          />

          {/* Layer 1: Floor Tiles & Hazard Stripes */}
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

              return (
                <g key={`tile-${x}-${y}`} pointerEvents="none">
                  {/* Flagstone Tile */}
                  <rect
                    x={px + 1.5}
                    y={py + 1.5}
                    width={cell - 3}
                    height={cell - 3}
                    rx={5}
                    fill={`url(#${id(parity ? 'floor-a' : 'floor-b')})`}
                    stroke="#33456b"
                    strokeOpacity="0.55"
                    strokeWidth="1"
                  />
                  {/* Subtle stone inlay bevel & corner studs */}
                  {!wall && (
                    <>
                      <rect
                        x={px + 4.5}
                        y={py + 4.5}
                        width={cell - 9}
                        height={cell - 9}
                        rx={3.5}
                        fill="none"
                        stroke="#94a3b8"
                        strokeOpacity="0.1"
                        strokeWidth="0.8"
                      />
                      <circle cx={px + 6} cy={py + 6} r="0.9" fill="#94a3b8" fillOpacity="0.22" />
                      <circle cx={px + cell - 6} cy={py + 6} r="0.9" fill="#94a3b8" fillOpacity="0.22" />
                    </>
                  )}

                  {/* Police Vision Hazard Stripes */}
                  {inVision && !wall && (
                    <rect
                      x={px + 2}
                      y={py + 2}
                      width={cell - 4}
                      height={cell - 4}
                      rx={4.5}
                      fill={`url(#${id('danger-stripes')})`}
                      stroke="#ef4444"
                      strokeOpacity="0.65"
                      strokeWidth="1.2"
                    />
                  )}

                  {/* Trap Placement Slot */}
                  {isSlot && (
                    <g>
                      <circle
                        cx={cx(x)}
                        cy={cy(y)}
                        r="11"
                        fill="#2aa198"
                        fillOpacity="0.12"
                        stroke={isSelectedSlot ? '#d4a843' : '#2aa198'}
                        strokeOpacity="0.95"
                        strokeWidth="1.6"
                        strokeDasharray="3 3"
                      />
                      <path
                        d={`M${cx(x)} ${cy(y) - 4} L${cx(x) + 4} ${cy(y)} L${cx(x)} ${cy(y) + 4} L${cx(x) - 4} ${cy(y)} Z`}
                        fill={isSelectedSlot ? '#d4a843' : '#2aa198'}
                      />
                      {isSelectedSlot && (
                        <circle
                          cx={cx(x)}
                          cy={cy(y)}
                          r="16"
                          fill="none"
                          stroke="#d4a843"
                          strokeWidth="2"
                        />
                      )}
                    </g>
                  )}

                  {/* Glowing Cyan-White Reachable Tile Brackets (Reference Inspired) */}
                  {canReach && !isWaitTile && !highlightSlots && (
                    <g className="vault-reach">
                      <rect
                        x={px + 4}
                        y={py + 4}
                        width={cell - 8}
                        height={cell - 8}
                        rx={5}
                        fill="#67e8f9"
                        fillOpacity="0.08"
                        stroke="#a5f3fc"
                        strokeOpacity="0.72"
                        strokeWidth="1.6"
                      />
                      {/* Corner bracket accents */}
                      <path
                        d={`M${px + 6} ${py + 12} V${py + 6} H${px + 12} M${px + cell - 12} ${py + 6} H${px + cell - 6} V${py + 12} M${px + 6} ${py + cell - 12} V${py + cell - 6} H${px + 12} M${px + cell - 12} ${py + cell - 6} H${px + cell - 6} V${py + cell - 12}`}
                        fill="none"
                        stroke="#ecfeff"
                        strokeOpacity="0.9"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                      />
                    </g>
                  )}

                  {/* First-Move Pulsing Guide */}
                  {pulseTile &&
                    samePoint(pulseTile, p) &&
                    status === 'playing' && (
                      <rect
                        x={px + 3.5}
                        y={py + 3.5}
                        width={cell - 7}
                        height={cell - 7}
                        rx={5}
                        fill="#fbbf24"
                        fillOpacity="0.2"
                        stroke="#fbbf24"
                        strokeWidth="2.6"
                        className="animate-pulse"
                      />
                    )}

                  {/* Self Wait-1-Turn Ring */}
                  {canReach && isWaitTile && !highlightSlots && (
                    <circle
                      cx={cx(x)}
                      cy={cy(y) + 12}
                      r={16}
                      fill="none"
                      stroke="#fbbf24"
                      strokeOpacity="0.65"
                      strokeDasharray="3 3"
                      strokeWidth="1.5"
                    />
                  )}
                </g>
              );
            })
          )}

          {/* Floor Conduit & Vent Link Lines */}
          {floor.vents.map((v, i) => (
            <line
              key={`vent-link-${i}`}
              x1={cx(v.a.x)}
              y1={cy(v.a.y)}
              x2={cx(v.b.x)}
              y2={cy(v.b.y)}
              stroke="#2dd4bf"
              strokeOpacity="0.34"
              strokeWidth="2"
              strokeDasharray="4 4"
              className="animate-orbit-dash"
              pointerEvents="none"
            />
          ))}

          {/* Vents (Steel Grates on Floor) */}
          {floor.vents.map((v, i) => (
            <g key={`vent-${i}`} pointerEvents="none">
              {[v.a, v.b].map((pt, j) => (
                <g key={`vp-${j}`}>
                  <rect
                    x={cx(pt.x) - 15}
                    y={cy(pt.y) - 12}
                    width={30}
                    height={24}
                    rx={4}
                    fill="#082f3a"
                    stroke="#2dd4bf"
                    strokeWidth="2"
                  />
                  <line x1={cx(pt.x) - 9} y1={cy(pt.y) - 5} x2={cx(pt.x) + 9} y2={cy(pt.y) - 5} stroke="#5eead4" strokeWidth="2" />
                  <line x1={cx(pt.x) - 9} y1={cy(pt.y)} x2={cx(pt.x) + 9} y2={cy(pt.y)} stroke="#5eead4" strokeWidth="2" />
                  <line x1={cx(pt.x) - 9} y1={cy(pt.y) + 5} x2={cx(pt.x) + 9} y2={cy(pt.y) + 5} stroke="#5eead4" strokeWidth="2" />
                </g>
              ))}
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
                    stroke={isJump ? '#2dd4bf' : '#f5ebd6'}
                    strokeWidth="2"
                    strokeOpacity="0.38"
                    strokeDasharray={isJump ? '3 3' : '5 3'}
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
                    strokeWidth="2.8"
                    strokeOpacity="0.82"
                    strokeDasharray={isJump ? '3 3' : '6 4'}
                  />
                );
              })}
            </g>
          )}

          {/* Police Flashlight Beam Cones */}
          <g pointerEvents="none" className="animate-vision-breathe">
            {coneGeometry.map((cone, i) =>
              cone ? (
                <g key={`cone-${i}`}>
                  <polygon
                    points={`${cone.p1} ${cone.p2} ${cone.p3} ${cone.p4}`}
                    fill={`url(#${id(`cone-${i}`)})`}
                    stroke="#f97316"
                    strokeOpacity={
                      status === 'caught' && caughtBy === 'guard' ? 0.95 : 0.45
                    }
                    strokeWidth={
                      status === 'caught' && caughtBy === 'guard' ? 2 : 1
                    }
                  />
                </g>
              ) : null
            )}
          </g>

          {/* Lasers */}
          {floor.lasers.map((l, i) => {
            const active = isLaserActive(l, turn);
            const nextActive = isLaserActive(l, turn + 1);
            const x0 = padX + l.x * cell + 6;
            const x1 = padX + (l.x + 1) * cell - 6;
            const yMid = cy(l.y);
            return (
              <g key={`laser-${i}`} pointerEvents="none">
                <circle cx={x0 + 2} cy={yMid} r={4.5} fill="#0b1324" stroke="#d4a843" strokeWidth="1.6" />
                <circle cx={x0 + 2} cy={yMid} r={1.6} fill="#d4a843" />
                <circle cx={x1 - 2} cy={yMid} r={4.5} fill="#0b1324" stroke="#d4a843" strokeWidth="1.6" />
                <circle cx={x1 - 2} cy={yMid} r={1.6} fill="#d4a843" />
                {active && (
                  <>
                    <line x1={x0 + 5} y1={yMid} x2={x1 - 5} y2={yMid} stroke="#ef4444" strokeWidth={11} strokeOpacity={0.2} />
                    <line x1={x0 + 5} y1={yMid} x2={x1 - 5} y2={yMid} stroke="#f97316" strokeWidth={4} strokeOpacity={0.55} />
                  </>
                )}
                <line
                  x1={x0 + 5}
                  y1={yMid}
                  x2={x1 - 5}
                  y2={yMid}
                  stroke={active ? '#ffedd5' : '#cbd5e1'}
                  strokeWidth={active ? 2.4 : 1.5}
                  strokeOpacity={active ? 0.98 : 0.35}
                  strokeDasharray={active ? '9 4' : '3 4'}
                  className={active ? 'animate-orbit-dash' : undefined}
                  filter={active ? `url(#${id('glow-red')})` : undefined}
                />
                {active && (
                  <g>
                    <rect x={cx(l.x) - 11} y={yMid - 18} width={22} height={11} rx={3} fill="#7f1d1d" stroke="#fca5a5" strokeWidth="0.8" />
                    <text
                      x={cx(l.x)}
                      y={yMid - 10}
                      textAnchor="middle"
                      fontSize="7.5"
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
                    <rect x={cx(l.x) - 15} y={yMid - 18} width={30} height={11} rx={3} fill="#451a03" stroke="#fbbf24" strokeWidth="0.8" />
                    <text
                      x={cx(l.x)}
                      y={yMid - 10}
                      textAnchor="middle"
                      fontSize="7.5"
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

          {/* Escape Door / Vault Hatch */}
          <g pointerEvents="none" className={hasLoot ? 'animate-lock-iris' : ''}>
            {hasLoot && (
              <circle
                cx={cx(floor.exit.x)}
                cy={cy(floor.exit.y)}
                r={24}
                fill="#4ade80"
                fillOpacity="0.18"
                filter={`url(#${id('glow-green')})`}
              />
            )}
            <rect
              x={cx(floor.exit.x) - 17}
              y={cy(floor.exit.y) - 17}
              width={34}
              height={34}
              rx={6}
              fill={hasLoot ? '#14532d' : '#111827'}
              stroke={hasLoot ? '#4ade80' : '#d4a843'}
              strokeWidth={hasLoot ? 2.5 : 1.8}
              strokeDasharray={hasLoot ? 'none' : '4 3'}
            />
            {hasLoot ? (
              <path
                d={`M${cx(floor.exit.x) - 7} ${cy(floor.exit.y) - 5} L${cx(floor.exit.x) + 5} ${cy(floor.exit.y) - 5} M${cx(floor.exit.x) + 1} ${cy(floor.exit.y) - 9} L${cx(floor.exit.x) + 5} ${cy(floor.exit.y) - 5} L${cx(floor.exit.x) + 1} ${cy(floor.exit.y) - 1}`}
                fill="none"
                stroke="#86efac"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : (
              <>
                <path
                  d={`M${cx(floor.exit.x) - 4} ${cy(floor.exit.y) - 6} V${cy(floor.exit.y) - 9} A4 4 0 0 1 ${cx(floor.exit.x) + 4} ${cy(floor.exit.y) - 9} V${cy(floor.exit.y) - 6}`}
                  fill="none"
                  stroke="#d4a843"
                  strokeWidth="1.6"
                />
                <rect
                  x={cx(floor.exit.x) - 6}
                  y={cy(floor.exit.y) - 6}
                  width={12}
                  height={8}
                  rx={1.5}
                  fill="#d4a843"
                />
              </>
            )}
            <text
              x={cx(floor.exit.x)}
              y={cy(floor.exit.y) + 13}
              textAnchor="middle"
              fontSize="7.5"
              fontWeight="bold"
              fontFamily="monospace"
              letterSpacing="1"
              fill={hasLoot ? '#86efac' : '#d4a843'}
            >
              {hasLoot ? 'EXIT' : 'LOCK'}
            </text>
          </g>

          {/* Guard Next-Turn Patrol Telegraphs (Ground Level) */}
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
            const tipX = nx + nd.x * 23;
            const tipY = ny + nd.y * 23;
            const base1X = nx + nd.x * 16 + nperp.x * 4.5;
            const base1Y = ny + nd.y * 16 + nperp.y * 4.5;
            const base2X = nx + nd.x * 16 - nperp.x * 4.5;
            const base2Y = ny + nd.y * 16 - nperp.y * 4.5;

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
                      strokeOpacity="0.6"
                      strokeWidth="1.6"
                      strokeDasharray="3 3"
                    />
                    <circle
                      cx={nx}
                      cy={ny}
                      r={10}
                      fill="#fbbf24"
                      fillOpacity="0.08"
                      stroke="#fbbf24"
                      strokeOpacity="0.55"
                      strokeWidth="1.4"
                      strokeDasharray="3 3"
                    />
                  </>
                )}
                <line
                  x1={nx}
                  y1={ny}
                  x2={nx + nd.x * 18}
                  y2={ny + nd.y * 18}
                  stroke="#fbbf24"
                  strokeOpacity="0.88"
                  strokeWidth="2"
                />
                <polygon
                  points={`${tipX},${tipY} ${base1X},${base1Y} ${base2X},${base2Y}`}
                  fill="#fbbf24"
                />
              </g>
            );
          })}

          {/* Layer 2: 2.5D Painter's-Order Row Rendering (Walls, Gems, Police Officers, Masked Thief) */}
          {Array.from({ length: floor.size }).map((_, y) => (
            <g key={`row-${y}`} pointerEvents="none">
              {/* 2.5D Extruded Stone/Vault Walls on Row y */}
              {Array.from({ length: floor.size }).map((__, x) => {
                const p = { x, y };
                if (!isWall(floor, p)) return null;
                const px = padX + x * cell;
                const py = padTop + y * cell;
                return (
                  <g key={`wall-${x}-${y}`}>
                    {/* Drop shadow onto tile below */}
                    <rect
                      x={px + 4}
                      y={py + 4}
                      width={cell - 4}
                      height={cell - 2}
                      rx={5}
                      fill="#020617"
                      fillOpacity="0.55"
                    />
                    {/* Front Vertical 3D Wall Face */}
                    <rect
                      x={px + 2}
                      y={py + cell - 16}
                      width={cell - 4}
                      height={14}
                      rx={4}
                      fill={`url(#${id('wall-front')})`}
                      stroke="#0f172a"
                      strokeWidth="1"
                    />
                    <rect
                      x={px + 2}
                      y={py + cell - 16}
                      width={cell - 4}
                      height={14}
                      rx={4}
                      fill={`url(#${id('wall-brick')})`}
                    />
                    {/* Raised Top Wall Cap */}
                    <rect
                      x={px + 2}
                      y={py - 7}
                      width={cell - 4}
                      height={cell - 9}
                      rx={5}
                      fill={`url(#${id('wall-top')})`}
                      stroke="#64748b"
                      strokeOpacity="0.7"
                      strokeWidth="1.2"
                    />
                    {/* Top Highlight & Corner Bolts */}
                    <path
                      d={`M${px + 7} ${py - 4} H${px + cell - 7}`}
                      stroke="#cbd5e1"
                      strokeOpacity="0.35"
                      strokeWidth="1.2"
                    />
                    <circle cx={px + 7} cy={py - 1} r="1.3" fill="#94a3b8" fillOpacity="0.55" />
                    <circle cx={px + cell - 7} cy={py - 1} r="1.3" fill="#94a3b8" fillOpacity="0.55" />
                    <circle cx={px + 7} cy={py + cell - 21} r="1.3" fill="#94a3b8" fillOpacity="0.45" />
                    <circle cx={px + cell - 7} cy={py + cell - 21} r="1.3" fill="#94a3b8" fillOpacity="0.45" />
                  </g>
                );
              })}

              {/* Brilliant-Cut Vault Diamond on Row y */}
              {!hasLoot && floor.loot.y === y && (() => {
                const lx = cx(floor.loot.x);
                const ly = cy(floor.loot.y);
                return (
                  <g>
                    {/* Display pedestal shadow */}
                    <ellipse cx={lx} cy={ly + 14} rx={13} ry={4.5} fill="#020617" fillOpacity="0.65" />
                    <ellipse cx={lx} cy={ly + 13} rx={11} ry={3.5} fill="#0e7490" fillOpacity="0.45" stroke="#67e8f9" strokeOpacity="0.6" strokeWidth="1" />
                    <g className="animate-gem-float" filter={`url(#${id('glow-cyan')})`}>
                      {/* Crown top table */}
                      <polygon
                        points={`${lx - 10},${ly - 13} ${lx + 10},${ly - 13} ${lx + 16},${ly - 4} ${lx - 16},${ly - 4}`}
                        fill={`url(#${id('diamond-crown')})`}
                        stroke="#ecfeff"
                        strokeWidth="1.2"
                      />
                      {/* Pavilion bottom point */}
                      <polygon
                        points={`${lx - 16},${ly - 4} ${lx + 16},${ly - 4} ${lx},${ly + 11}`}
                        fill={`url(#${id('diamond-pavilion')})`}
                        stroke="#cffafe"
                        strokeWidth="1.2"
                      />
                      {/* Facet lines */}
                      <polygon
                        points={`${lx - 6},${ly - 13} ${lx + 6},${ly - 13} ${lx + 8},${ly - 4} ${lx - 8},${ly - 4}`}
                        fill="#ffffff"
                        fillOpacity="0.45"
                      />
                      <polygon
                        points={`${lx - 8},${ly - 4} ${lx + 8},${ly - 4} ${lx},${ly + 11}`}
                        fill="#a5f3fc"
                        fillOpacity="0.32"
                      />
                      <line x1={lx - 10} y1={ly - 13} x2={lx - 8} y2={ly - 4} stroke="#ecfeff" strokeWidth="0.9" />
                      <line x1={lx + 10} y1={ly - 13} x2={lx + 8} y2={ly - 4} stroke="#ecfeff" strokeWidth="0.9" />
                    </g>
                    {/* Sparkle glints */}
                    <path
                      d={`M${lx + 14} ${ly - 15} L${lx + 15.5} ${ly - 11.5} L${lx + 19} ${ly - 10} L${lx + 15.5} ${ly - 8.5} L${lx + 14} ${ly - 5} L${lx + 12.5} ${ly - 8.5} L${lx + 9} ${ly - 10} L${lx + 12.5} ${ly - 11.5} Z`}
                      fill="#ffffff"
                    />
                  </g>
                );
              })()}

              {/* Cut Bonus Ruby on Row y */}
              {floor.bonus && !hasBonus && floor.bonus.y === y && (() => {
                const rx = cx(floor.bonus.x);
                const ry = cy(floor.bonus.y);
                return (
                  <g>
                    <ellipse cx={rx} cy={ry + 12} rx={10} ry={3.5} fill="#020617" fillOpacity="0.65" />
                    <g className="animate-gem-float">
                      <polygon
                        points={`${rx - 7},${ry - 11} ${rx + 7},${ry - 11} ${rx + 12},${ry - 3} ${rx},${ry + 10} ${rx - 12},${ry - 3}`}
                        fill={`url(#${id('ruby-cut')})`}
                        stroke="#ffe4e6"
                        strokeWidth="1.2"
                      />
                      <polygon
                        points={`${rx - 5},${ry - 11} ${rx + 5},${ry - 11} ${rx + 7},${ry - 3} ${rx - 7},${ry - 3}`}
                        fill="#fff1f2"
                        fillOpacity="0.42"
                      />
                    </g>
                  </g>
                );
              })()}

              {/* Police Officers on Row y */}
              {(guardsByRow[y] ?? []).map(({ guard: g, x, y: gyIdx }) => {
                const cur = getGuardFrame(g, turn);
                const offset = DIR_OFFSET[cur.dir];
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
                    {/* Ground shadow + warning ring */}
                    <ellipse cx={gx} cy={gy + 15} rx={13} ry={5} fill="#020617" fillOpacity="0.7" />
                    <ellipse
                      cx={gx}
                      cy={gy + 14}
                      rx={15}
                      ry={6}
                      fill="none"
                      stroke="#ef4444"
                      strokeOpacity="0.55"
                      strokeWidth="1.3"
                    />

                    {/* Boots / Trousers */}
                    <rect x={gx - 6} y={gy + 8} width={4.5} height={7} rx={1.5} fill="#0f172a" />
                    <rect x={gx + 1.5} y={gy + 8} width={4.5} height={7} rx={1.5} fill="#0f172a" />

                    {/* Navy Police Uniform Torso */}
                    <rect
                      x={gx - 9}
                      y={gy - 4}
                      width={18}
                      height={14}
                      rx={4}
                      fill={`url(#${id('cop-uniform')})`}
                      stroke="#0f172a"
                      strokeWidth="1.4"
                    />
                    {/* Utility belt & gold buckle */}
                    <rect x={gx - 8.5} y={gy + 5} width={17} height={2.8} fill="#090d16" />
                    <rect x={gx - 2} y={gy + 4.8} width={4} height={3.2} rx={0.6} fill="#fbbf24" />
                    {/* Gold police shield badge */}
                    <polygon
                      points={`${gx + 3.5},${gy - 1.5} ${gx + 6.5},${gy - 1.5} ${gx + 6.5},${gy + 1.5} ${gx + 5},${gy + 3} ${gx + 3.5},${gy + 1.5}`}
                      fill="#fbbf24"
                    />

                    {/* Flashlight pointing in watch direction */}
                    <line
                      x1={gx + offset.dx * 4}
                      y1={gy + 1 + offset.dy * 3}
                      x2={gx + offset.dx * 14}
                      y2={gy + 1 + offset.dy * 11}
                      stroke="#cbd5e1"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                    <circle
                      cx={gx + offset.dx * 14}
                      cy={gy + 1 + offset.dy * 11}
                      r="2.4"
                      fill="#fef08a"
                    />

                    {/* Head */}
                    <circle
                      cx={gx}
                      cy={gy - 10}
                      r={7.5}
                      fill="#fed7aa"
                      stroke="#0f172a"
                      strokeWidth="1.4"
                    />
                    {/* Eyes facing watch direction */}
                    <circle cx={gx - 2.2 + offset.dx * 2} cy={gy - 9.5 + offset.dy * 1.4} r="1.2" fill="#0f172a" />
                    <circle cx={gx + 2.2 + offset.dx * 2} cy={gy - 9.5 + offset.dy * 1.4} r="1.2" fill="#0f172a" />

                    {/* Classic Peaked Police Officer Cap + Visor + Gold Emblem */}
                    <path
                      d={`M${gx - 9.5} ${gy - 14} Q${gx} ${gy - 22} ${gx + 9.5} ${gy - 14} L${gx + 7.5} ${gy - 11.5} H${gx - 7.5} Z`}
                      fill="#1d4ed8"
                      stroke="#0f172a"
                      strokeWidth="1.3"
                    />
                    {/* Glossy black visor brim */}
                    <path
                      d={`M${gx - 8} ${gy - 12} Q${gx + offset.dx * 3} ${gy - 8.5 + offset.dy * 1.5} ${gx + 8} ${gy - 12} Z`}
                      fill="#090d16"
                    />
                    {/* Cap gold badge */}
                    <circle cx={gx + offset.dx * 1.5} cy={gy - 15.5} r="2.1" fill="#fbbf24" />

                    {spottedPlayer && (
                      <g className="animate-alert-pop">
                        <circle
                          cx={gx}
                          cy={gy - 26}
                          r={9.5}
                          fill="#fbbf24"
                          stroke="#091828"
                          strokeWidth="1.8"
                        />
                        <text
                          x={gx}
                          y={gy - 22}
                          textAnchor="middle"
                          fontSize="12"
                          fontWeight="900"
                          fill="#091828"
                        >
                          !
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Masked Thief Character on Row y */}
              {playerPos.y === y && (() => {
                const tx = cx(playerPos.x);
                const ty = cy(playerPos.y);
                return (
                  <g>
                    {status === 'caught' && (
                      <circle
                        cx={tx}
                        cy={ty + 2}
                        r={24}
                        fill="#ef4444"
                        fillOpacity="0.28"
                        stroke="#ef4444"
                        strokeWidth="2.2"
                        className="animate-caught-flare"
                      />
                    )}
                    {/* Ground shadow + gold player indicator ring */}
                    <ellipse cx={tx} cy={ty + 15} rx={13} ry={5} fill="#020617" fillOpacity="0.72" />
                    <ellipse
                      cx={tx}
                      cy={ty + 14}
                      rx={16}
                      ry={6.5}
                      fill={status === 'caught' ? '#ef4444' : '#fbbf24'}
                      fillOpacity="0.16"
                      stroke={
                        status === 'caught'
                          ? '#ef4444'
                          : status === 'cleared'
                            ? '#4ade80'
                            : '#fbbf24'
                      }
                      strokeWidth="1.6"
                      filter={`url(#${id('glow-gold')})`}
                    />

                    {/* Loot Duffel / Sack behind thief */}
                    <ellipse
                      cx={tx + 8}
                      cy={ty + 2}
                      rx={5.5}
                      ry={7.5}
                      fill={hasLoot ? '#0e7490' : '#92400e'}
                      stroke={hasLoot ? '#67e8f9' : '#0f172a'}
                      strokeWidth="1.3"
                    />
                    {hasLoot && (
                      <polygon
                        points={`${tx + 8},${ty - 4} ${tx + 12},${ty} ${tx + 8},${ty + 4} ${tx + 4},${ty}`}
                        fill="#a5f3fc"
                      />
                    )}

                    {/* Boots */}
                    <rect x={tx - 6} y={ty + 8} width={4.5} height={7} rx={1.5} fill="#090d16" />
                    <rect x={tx + 1.5} y={ty + 8} width={4.5} height={7} rx={1.5} fill="#090d16" />

                    {/* Thief Stealth Hoodie + Striped Undershirt Accent */}
                    <rect
                      x={tx - 9}
                      y={gyOffset(ty)}
                      width={18}
                      height={14}
                      rx={4.5}
                      fill={`url(#${id('thief-hood')})`}
                      stroke="#020617"
                      strokeWidth="1.4"
                    />
                    {/* Gold scarf/collar trim */}
                    <path
                      d={`M${tx - 6} ${ty - 2} H${tx + 6}`}
                      stroke="#fbbf24"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />

                    {/* Head */}
                    <circle
                      cx={tx}
                      cy={ty - 10}
                      r={7.5}
                      fill="#fde68a"
                      stroke="#090d16"
                      strokeWidth="1.4"
                    />
                    {/* Thief Beanie Cap */}
                    <path
                      d={`M${tx - 7.8} ${ty - 12} Q${tx} ${ty - 21} ${tx + 7.8} ${ty - 12} Z`}
                      fill="#0f172a"
                      stroke="#475569"
                      strokeWidth="1"
                    />
                    {/* Classic Black Domino Eye Mask */}
                    <rect
                      x={tx - 6.8}
                      y={ty - 12.2}
                      width={13.6}
                      height={4.6}
                      rx={2}
                      fill="#020617"
                    />
                    <circle cx={tx - 2.6} cy={ty - 10} r="1.4" fill={status === 'caught' ? '#fca5a5' : '#ffffff'} />
                    <circle cx={tx + 2.6} cy={ty - 10} r="1.4" fill={status === 'caught' ? '#fca5a5' : '#ffffff'} />
                  </g>
                );
              })()}
            </g>
          ))}

          {/* Layer 3: Full-cell Hit Targets (Ensures exact tile click regardless of sprite height) */}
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

          {/* Corner Gallery Brackets */}
          <g
            fill="none"
            stroke="#d4a843"
            strokeOpacity="0.72"
            strokeWidth="2"
            strokeLinecap="round"
            pointerEvents="none"
          >
            <path d="M6 18 V6 H18" />
            <path d={`M${totalW - 18} 6 H${totalW - 6} V18`} />
            <path d={`M6 ${totalH - 18} V${totalH - 6} H18`} />
            <path
              d={`M${totalW - 18} ${totalH - 6} H${totalW - 6} V${totalH - 18}`}
            />
          </g>
        </svg>

        {/* Subtle ambient scan line */}
        <div className="vault-scan pointer-events-none absolute inset-0" />
      </div>

      {/* Frame rail */}
      <div className="flex items-center justify-between gap-2 px-2 pt-1 pb-0.5 font-mono text-[11px] tracking-[0.14em] text-[#d4a843]/80">
        <span className="shrink-0">
          SEC-{String(floor.floorIndex).padStart(2, '0')}
        </span>
        <span className="min-w-0 truncate text-[#f5ebd6]/65">
          {floor.title.toUpperCase()}
        </span>
        <span className="shrink-0">
          {floor.size}×{floor.size}
        </span>
      </div>
    </div>
  );
};

function gyOffset(ty: number): number {
  return ty - 4;
}
