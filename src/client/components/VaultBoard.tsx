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
  const cell = 56;
  const pad = 10;
  const boardPx = floor.size * cell;
  const totalPx = boardPx + pad * 2;

  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const id = (name: string) => `vl-${uid}-${name}`;

  const cx = (x: number) => pad + x * cell + cell / 2;
  const cy = (y: number) => pad + y * cell + cell / 2;

  // Collect all active guard vision tiles for shading
  const visionSet = new Set<string>();
  for (const g of floor.guards) {
    for (const t of getGuardVisionTiles(floor, g, turn)) {
      visionSet.add(`${t.x},${t.y}`);
    }
  }

  const slotSet = new Set(
    (highlightSlots ?? []).map((s) => `${s.x},${s.y}`)
  );

  // Pre-compute cone geometry so the defs and the rendered cones line up.
  const coneGeometry = floor.guards.map((guard) => {
    const visionTiles = getGuardVisionTiles(floor, guard, turn);
    if (visionTiles.length <= 1) return null;
    const cur = getGuardFrame(guard, turn);
    const d = DIR_DELTA[cur.dir];
    const perp = { x: -d.y, y: d.x };
    const last = visionTiles[visionTiles.length - 1]!;
    const gx = cx(cur.x);
    const gy = cy(cur.y);
    const ox = gx + d.x * 6;
    const oy = gy + d.y * 6;
    const fx = cx(last.x) + d.x * (cell / 2 - 4);
    const fy = cy(last.y) + d.y * (cell / 2 - 4);
    return {
      guard,
      gx,
      gy,
      fx,
      fy,
      p1: `${ox + perp.x * 6},${oy + perp.y * 6}`,
      p2: `${fx + perp.x * 22},${fy + perp.y * 22}`,
      p3: `${fx - perp.x * 22},${fy - perp.y * 22}`,
      p4: `${ox - perp.x * 6},${oy - perp.y * 6}`,
    };
  });

  return (
    <div className="vault-frame w-full max-w-[360px] mx-auto select-none rounded-xl p-[3px]">
      <div className="relative overflow-hidden rounded-[9px]">
        <svg
          viewBox={`0 0 ${totalPx} ${totalPx}`}
          className="block w-full h-auto touch-manipulation"
          role="img"
          aria-label={`Vault floor ${floor.floorIndex}: ${floor.title}`}
        >
          <defs>
            <radialGradient id={id('backdrop')} cx="50%" cy="40%" r="78%">
              <stop offset="0%" stopColor="#16344f" />
              <stop offset="58%" stopColor="#0a1a2b" />
              <stop offset="100%" stopColor="#05101c" />
            </radialGradient>
            <linearGradient id={id('floor-a')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#17344e" />
              <stop offset="100%" stopColor="#0d2033" />
            </linearGradient>
            <linearGradient id={id('floor-b')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#142e46" />
              <stop offset="100%" stopColor="#0b1d2f" />
            </linearGradient>
            <linearGradient id={id('wall')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#31536f" />
              <stop offset="55%" stopColor="#1b3854" />
              <stop offset="100%" stopColor="#10263c" />
            </linearGradient>
            <linearGradient id={id('player')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fff8e7" />
              <stop offset="55%" stopColor="#f0d48a" />
              <stop offset="100%" stopColor="#c79b35" />
            </linearGradient>
            <radialGradient id={id('guard')} cx="35%" cy="30%" r="80%">
              <stop offset="0%" stopColor="#fdba74" />
              <stop offset="45%" stopColor="#e85d3f" />
              <stop offset="100%" stopColor="#991b1b" />
            </radialGradient>
            <radialGradient id={id('loot')} cx="35%" cy="30%" r="80%">
              <stop offset="0%" stopColor="#ecfeff" />
              <stop offset="45%" stopColor="#67e8f9" />
              <stop offset="100%" stopColor="#0e7490" />
            </radialGradient>
            <radialGradient id={id('ruby')} cx="35%" cy="30%" r="80%">
              <stop offset="0%" stopColor="#ffe4e6" />
              <stop offset="45%" stopColor="#fb7185" />
              <stop offset="100%" stopColor="#9f1239" />
            </radialGradient>
            <pattern
              id={id('hatch')}
              width="9"
              height="9"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="9"
                stroke="#f5ebd6"
                strokeOpacity="0.16"
                strokeWidth="1.8"
              />
            </pattern>
            <pattern
              id={id('scan')}
              width="5"
              height="5"
              patternUnits="userSpaceOnUse"
            >
              <line
                x1="0"
                y1="0.5"
                x2="5"
                y2="0.5"
                stroke="#67e8f9"
                strokeOpacity="0.05"
                strokeWidth="1"
              />
            </pattern>
            <filter
              id={id('glow-gold')}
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
              id={id('glow-cyan')}
              x="-80%"
              y="-80%"
              width="260%"
              height="260%"
            >
              <feGaussianBlur stdDeviation="3.2" result="blur" />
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
                  <stop offset="0%" stopColor="#f97316" stopOpacity="0.48" />
                  <stop offset="58%" stopColor="#e85d3f" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#e85d3f" stopOpacity="0.03" />
                </linearGradient>
              ) : null
            )}
          </defs>

          {/* Backdrop */}
          <rect
            x="0"
            y="0"
            width={totalPx}
            height={totalPx}
            fill={`url(#${id('backdrop')})`}
          />
          <rect
            x="0"
            y="0"
            width={totalPx}
            height={totalPx}
            fill={`url(#${id('scan')})`}
          />

          {/* Frame */}
          <rect
            x="2.5"
            y="2.5"
            width={totalPx - 5}
            height={totalPx - 5}
            rx="8"
            fill="none"
            stroke="#d4a843"
            strokeOpacity="0.4"
            strokeWidth="1.2"
          />
          <rect
            x="7"
            y="7"
            width={totalPx - 14}
            height={totalPx - 14}
            rx="5"
            fill="none"
            stroke="#f5ebd6"
            strokeOpacity="0.1"
            strokeDasharray="4 5"
          />

          {/* Grid cells */}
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

              const px = pad + x * cell;
              const py = pad + y * cell;
              const parity = (x + y) % 2 === 0;

              return (
                <g
                  key={`${x}-${y}`}
                  onClick={() => {
                    if (interactive) onCellTap(p);
                  }}
                  className={
                    interactive && (canReach || isSlot)
                      ? 'cursor-pointer'
                      : 'cursor-default'
                  }
                >
                  <rect
                    x={px + 2}
                    y={py + 2}
                    width={cell - 4}
                    height={cell - 4}
                    rx={6}
                    fill={
                      wall
                        ? `url(#${id('wall')})`
                        : `url(#${id(parity ? 'floor-a' : 'floor-b')})`
                    }
                    stroke={wall ? '#41637f' : '#2c4b68'}
                    strokeOpacity={wall ? 0.6 : 0.4}
                    strokeWidth="1"
                  />

                  {/* Plate bevel */}
                  {!wall && (
                    <path
                      d={`M${px + 7} ${py + 4.5} H${px + cell - 7}`}
                      stroke="#f5ebd6"
                      strokeOpacity="0.09"
                      strokeWidth="1"
                    />
                  )}

                  {/* Wall texture + rivets */}
                  {wall && (
                    <>
                      <rect
                        x={px + 2}
                        y={py + 2}
                        width={cell - 4}
                        height={cell - 4}
                        rx={6}
                        fill={`url(#${id('hatch')})`}
                      />
                      <path
                        d={`M${px + 7} ${py + 5.5} H${px + cell - 7}`}
                        stroke="#f5ebd6"
                        strokeOpacity="0.22"
                        strokeWidth="1.2"
                      />
                      <circle
                        cx={px + 8}
                        cy={py + 9}
                        r="1.3"
                        fill="#f5ebd6"
                        fillOpacity="0.28"
                      />
                      <circle
                        cx={px + cell - 8}
                        cy={py + 9}
                        r="1.3"
                        fill="#f5ebd6"
                        fillOpacity="0.28"
                      />
                    </>
                  )}

                  {/* Guard vision tint */}
                  {inVision && !wall && (
                    <rect
                      x={px + 2}
                      y={py + 2}
                      width={cell - 4}
                      height={cell - 4}
                      rx={6}
                      fill="#e85d3f"
                      fillOpacity="0.12"
                      stroke="#e85d3f"
                      strokeOpacity="0.32"
                      strokeWidth="1"
                    />
                  )}

                  {/* Trap placement slot */}
                  {isSlot && (
                    <g pointerEvents="none">
                      <circle
                        cx={cx(x)}
                        cy={cy(y)}
                        r="10"
                        fill="#2aa198"
                        fillOpacity="0.08"
                        stroke={isSelectedSlot ? '#d4a843' : '#2aa198'}
                        strokeOpacity="0.9"
                        strokeWidth="1.4"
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
                          r="15"
                          fill="none"
                          stroke="#d4a843"
                          strokeWidth="2"
                          strokeOpacity="0.85"
                        />
                      )}
                    </g>
                  )}

                  {/* Valid next move high-contrast mobile tap brackets */}
                  {canReach && !isWaitTile && !highlightSlots && (
                    <g className="vault-reach" pointerEvents="none">
                      <rect
                        x={px + 5}
                        y={py + 5}
                        width={cell - 10}
                        height={cell - 10}
                        rx={5}
                        fill="#d4a843"
                        fillOpacity="0.07"
                        stroke="#d4a843"
                        strokeOpacity="0.62"
                        strokeDasharray="5 4"
                        strokeWidth="1.3"
                      />
                      <circle
                        cx={cx(x)}
                        cy={cy(y)}
                        r="1.8"
                        fill="#d4a843"
                        fillOpacity="0.85"
                      />
                    </g>
                  )}

                  {/* First-move pulsing guide ring */}
                  {pulseTile &&
                    samePoint(pulseTile, p) &&
                    status === 'playing' && (
                      <rect
                        x={px + 4}
                        y={py + 4}
                        width={cell - 8}
                        height={cell - 8}
                        rx={5}
                        fill="#d4a843"
                        fillOpacity="0.18"
                        stroke="#d4a843"
                        strokeWidth="2.4"
                        className="animate-pulse"
                      />
                    )}

                  {/* Self wait-1-turn tap ring */}
                  {canReach && isWaitTile && !highlightSlots && (
                    <circle
                      cx={cx(x)}
                      cy={cy(y)}
                      r={20}
                      fill="none"
                      stroke="#d4a843"
                      strokeOpacity="0.5"
                      strokeDasharray="3 3"
                      strokeWidth="1.3"
                    />
                  )}
                </g>
              );
            })
          )}

          {/* Vent duct link */}
          {floor.vents.map((v, i) => (
            <line
              key={`vent-link-${i}`}
              x1={cx(v.a.x)}
              y1={cy(v.a.y)}
              x2={cx(v.b.x)}
              y2={cy(v.b.y)}
              stroke="#2aa198"
              strokeOpacity="0.28"
              strokeWidth="1.5"
              strokeDasharray="4 5"
              className="animate-orbit-dash"
              pointerEvents="none"
            />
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
                    stroke={isJump ? '#2aa198' : '#f5ebd6'}
                    strokeWidth="2"
                    strokeOpacity="0.34"
                    strokeDasharray={isJump ? '3 3' : '5 3'}
                  />
                );
              })}
            </g>
          )}

          {/* House Ghost Trail */}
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
                    stroke={isJump ? '#2aa198' : '#d4a843'}
                    strokeWidth="2.5"
                    strokeOpacity="0.7"
                    strokeDasharray={isJump ? '3 3' : '6 4'}
                  />
                );
              })}
            </g>
          )}

          {/* Vents */}
          {floor.vents.map((v, i) => (
            <g key={`vent-${i}`} pointerEvents="none">
              {[v.a, v.b].map((pt, j) => (
                <g key={`vp-${j}`}>
                  <rect
                    x={cx(pt.x) - 14}
                    y={cy(pt.y) - 14}
                    width={28}
                    height={28}
                    rx={5}
                    fill="#0b2e36"
                    stroke="#2aa198"
                    strokeWidth="2"
                  />
                  <line
                    x1={cx(pt.x) - 8}
                    y1={cy(pt.y) - 5}
                    x2={cx(pt.x) + 8}
                    y2={cy(pt.y) - 5}
                    stroke="#2aa198"
                    strokeWidth="2"
                  />
                  <line
                    x1={cx(pt.x) - 8}
                    y1={cy(pt.y)}
                    x2={cx(pt.x) + 8}
                    y2={cy(pt.y)}
                    stroke="#2aa198"
                    strokeWidth="2"
                  />
                  <line
                    x1={cx(pt.x) - 8}
                    y1={cy(pt.y) + 5}
                    x2={cx(pt.x) + 8}
                    y2={cy(pt.y) + 5}
                    stroke="#2aa198"
                    strokeWidth="2"
                  />
                </g>
              ))}
            </g>
          ))}

          {/* Axial Guard Vision Wedges */}
          <g pointerEvents="none" className="animate-vision-breathe">
            {coneGeometry.map((cone, i) =>
              cone ? (
                <g key={`cone-${i}`}>
                  <polygon
                    points={`${cone.p1} ${cone.p2} ${cone.p3} ${cone.p4}`}
                    fill={`url(#${id(`cone-${i}`)})`}
                    stroke="#e85d3f"
                    strokeOpacity={
                      status === 'caught' && caughtBy === 'guard' ? 0.95 : 0.5
                    }
                    strokeWidth={
                      status === 'caught' && caughtBy === 'guard' ? 2 : 1
                    }
                  />
                  <line
                    x1={cone.gx}
                    y1={cone.gy}
                    x2={cone.fx}
                    y2={cone.fy}
                    stroke="#f97316"
                    strokeOpacity="0.28"
                    strokeWidth="1"
                    strokeDasharray="5 5"
                  />
                </g>
              ) : null
            )}
          </g>

          {/* Lasers */}
          {floor.lasers.map((l, i) => {
            const active = isLaserActive(l, turn);
            const nextActive = isLaserActive(l, turn + 1);
            const x0 = pad + l.x * cell + 6;
            const x1 = pad + (l.x + 1) * cell - 6;
            const yMid = cy(l.y);
            return (
              <g key={`laser-${i}`} pointerEvents="none">
                <circle
                  cx={x0 + 2}
                  cy={yMid}
                  r={4.5}
                  fill="#0b1b2b"
                  stroke="#d4a843"
                  strokeWidth="1.6"
                />
                <circle cx={x0 + 2} cy={yMid} r={1.6} fill="#d4a843" />
                <circle
                  cx={x1 - 2}
                  cy={yMid}
                  r={4.5}
                  fill="#0b1b2b"
                  stroke="#d4a843"
                  strokeWidth="1.6"
                />
                <circle cx={x1 - 2} cy={yMid} r={1.6} fill="#d4a843" />
                {active && (
                  <>
                    <line
                      x1={x0 + 5}
                      y1={yMid}
                      x2={x1 - 5}
                      y2={yMid}
                      stroke="#e85d3f"
                      strokeWidth={11}
                      strokeOpacity={0.16}
                    />
                    <line
                      x1={x0 + 5}
                      y1={yMid}
                      x2={x1 - 5}
                      y2={yMid}
                      stroke="#e85d3f"
                      strokeWidth={4}
                      strokeOpacity={0.5}
                    />
                  </>
                )}
                <line
                  x1={x0 + 5}
                  y1={yMid}
                  x2={x1 - 5}
                  y2={yMid}
                  stroke={active ? '#ff8a65' : '#f5ebd6'}
                  strokeWidth={active ? 2.4 : 1.5}
                  strokeOpacity={active ? 0.98 : 0.32}
                  strokeDasharray={active ? '9 4' : '3 4'}
                  className={active ? 'animate-orbit-dash' : undefined}
                  filter={active ? `url(#${id('glow-red')})` : undefined}
                />
                {active && (
                  <text
                    x={cx(l.x)}
                    y={yMid - 10}
                    textAnchor="middle"
                    fontSize="7.5"
                    fontWeight="bold"
                    fill="#ff8a65"
                    fontFamily="monospace"
                    letterSpacing="1"
                  >
                    ON
                  </text>
                )}
                {nextActive && !active && (
                  <text
                    x={cx(l.x)}
                    y={yMid - 10}
                    textAnchor="middle"
                    fontSize="7.5"
                    fontWeight="bold"
                    fill="#fbbf24"
                    fontFamily="monospace"
                    letterSpacing="1"
                  >
                    NEXT
                  </text>
                )}
              </g>
            );
          })}

          {/* Exit Hatch */}
          <g pointerEvents="none" className={hasLoot ? 'animate-lock-iris' : ''}>
            {hasLoot && (
              <circle
                cx={cx(floor.exit.x)}
                cy={cy(floor.exit.y)}
                r={23}
                fill="#4ade80"
                fillOpacity="0.14"
                filter={`url(#${id('glow-green')})`}
              />
            )}
            <rect
              x={cx(floor.exit.x) - 16}
              y={cy(floor.exit.y) - 16}
              width={32}
              height={32}
              rx={6}
              fill={hasLoot ? '#123524' : '#0d2237'}
              stroke={hasLoot ? '#4ade80' : '#d4a843'}
              strokeWidth={hasLoot ? 2.4 : 1.8}
              strokeDasharray={hasLoot ? 'none' : '4 3'}
            />
            {hasLoot ? (
              <path
                d={`M${cx(floor.exit.x) - 7} ${cy(floor.exit.y) - 5} L${cx(floor.exit.x) + 5} ${cy(floor.exit.y) - 5} M${cx(floor.exit.x) + 1} ${cy(floor.exit.y) - 9} L${cx(floor.exit.x) + 5} ${cy(floor.exit.y) - 5} L${cx(floor.exit.x) + 1} ${cy(floor.exit.y) - 1}`}
                fill="none"
                stroke="#4ade80"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : (
              <>
                <circle
                  cx={cx(floor.exit.x)}
                  cy={cy(floor.exit.y) - 5}
                  r="2.2"
                  fill="none"
                  stroke="#d4a843"
                  strokeWidth="1.5"
                />
                <line
                  x1={cx(floor.exit.x)}
                  y1={cy(floor.exit.y) - 3}
                  x2={cx(floor.exit.x)}
                  y2={cy(floor.exit.y) + 1}
                  stroke="#d4a843"
                  strokeWidth="1.5"
                />
              </>
            )}
            <text
              x={cx(floor.exit.x)}
              y={cy(floor.exit.y) + 12}
              textAnchor="middle"
              fontSize="7"
              fontWeight="bold"
              fontFamily="monospace"
              letterSpacing="1"
              fill={hasLoot ? '#4ade80' : '#d4a843'}
            >
              {hasLoot ? 'EXIT' : 'LOCK'}
            </text>
          </g>

          {/* Required Vault Diamond */}
          {!hasLoot && (
            <g pointerEvents="none">
              <g className="animate-gem-float">
                <polygon
                  points={`${cx(floor.loot.x)},${cy(floor.loot.y) - 15} ${cx(floor.loot.x) + 14},${cy(floor.loot.y)} ${cx(floor.loot.x)},${cy(floor.loot.y) + 15} ${cx(floor.loot.x) - 14},${cy(floor.loot.y)}`}
                  fill={`url(#${id('loot')})`}
                  stroke="#f5ebd6"
                  strokeWidth="1.6"
                  filter={`url(#${id('glow-cyan')})`}
                />
                <polygon
                  points={`${cx(floor.loot.x)},${cy(floor.loot.y) - 15} ${cx(floor.loot.x) + 6},${cy(floor.loot.y)} ${cx(floor.loot.x) - 6},${cy(floor.loot.y)}`}
                  fill="#ecfeff"
                  fillOpacity="0.55"
                />
                <line
                  x1={cx(floor.loot.x) - 14}
                  y1={cy(floor.loot.y)}
                  x2={cx(floor.loot.x) + 14}
                  y2={cy(floor.loot.y)}
                  stroke="#0e7490"
                  strokeOpacity="0.55"
                  strokeWidth="1"
                />
              </g>
              <g stroke="#67e8f9" strokeOpacity="0.7" strokeWidth="1.2">
                <line
                  x1={cx(floor.loot.x) - 20}
                  y1={cy(floor.loot.y)}
                  x2={cx(floor.loot.x) - 17}
                  y2={cy(floor.loot.y)}
                />
                <line
                  x1={cx(floor.loot.x) + 17}
                  y1={cy(floor.loot.y)}
                  x2={cx(floor.loot.x) + 20}
                  y2={cy(floor.loot.y)}
                />
                <line
                  x1={cx(floor.loot.x)}
                  y1={cy(floor.loot.y) - 20}
                  x2={cx(floor.loot.x)}
                  y2={cy(floor.loot.y) - 17}
                />
                <line
                  x1={cx(floor.loot.x)}
                  y1={cy(floor.loot.y) + 17}
                  x2={cx(floor.loot.x)}
                  y2={cy(floor.loot.y) + 20}
                />
              </g>
            </g>
          )}

          {/* Optional Bonus Ruby */}
          {floor.bonus && !hasBonus && (
            <g pointerEvents="none" className="animate-gem-float">
              <polygon
                points={`${cx(floor.bonus.x)},${cy(floor.bonus.y) - 11} ${cx(floor.bonus.x) + 10},${cy(floor.bonus.y) - 3} ${cx(floor.bonus.x) + 6},${cy(floor.bonus.y) + 10} ${cx(floor.bonus.x) - 6},${cy(floor.bonus.y) + 10} ${cx(floor.bonus.x) - 10},${cy(floor.bonus.y) - 3}`}
                fill={`url(#${id('ruby')})`}
                stroke="#f5ebd6"
                strokeWidth="1.4"
              />
              <polygon
                points={`${cx(floor.bonus.x)},${cy(floor.bonus.y) - 11} ${cx(floor.bonus.x) + 5},${cy(floor.bonus.y) - 3} ${cx(floor.bonus.x) - 5},${cy(floor.bonus.y) - 3}`}
                fill="#ffe4e6"
                fillOpacity="0.5"
              />
            </g>
          )}

          {/* Guards + Next-Turn Preview */}
          {floor.guards.map((g) => {
            const cur = getGuardFrame(g, turn);
            const nxt = getGuardFrame(g, turn + 1);
            const d = DIR_DELTA[cur.dir];
            const nd = DIR_DELTA[nxt.dir];
            const nperp = { x: -nd.y, y: nd.x };
            const gx = cx(cur.x);
            const gy = cy(cur.y);
            const nx = cx(nxt.x);
            const ny = cy(nxt.y);
            const movesNext = nxt.x !== cur.x || nxt.y !== cur.y;
            const spottedPlayer =
              status === 'caught' &&
              caughtBy === 'guard' &&
              getGuardVisionTiles(floor, g, turn).some((t) =>
                samePoint(t, playerPos)
              );
            const tipX = nx + nd.x * 23;
            const tipY = ny + nd.y * 23;
            const base1X = nx + nd.x * 16 + nperp.x * 4.5;
            const base1Y = ny + nd.y * 16 + nperp.y * 4.5;
            const base2X = nx + nd.x * 16 - nperp.x * 4.5;
            const base2Y = ny + nd.y * 16 - nperp.y * 4.5;
            return (
              <g key={g.id} pointerEvents="none">
                {/* Next-turn patrol / rotation preview */}
                {movesNext && (
                  <>
                    <line
                      x1={gx}
                      y1={gy}
                      x2={nx}
                      y2={ny}
                      stroke="#fbbf24"
                      strokeOpacity="0.5"
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                    />
                    <circle
                      cx={nx}
                      cy={ny}
                      r={11}
                      fill="none"
                      stroke="#fbbf24"
                      strokeOpacity="0.42"
                      strokeWidth="1.3"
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
                  strokeOpacity="0.75"
                  strokeWidth="1.8"
                />
                <polygon
                  points={`${tipX},${tipY} ${base1X},${base1Y} ${base2X},${base2Y}`}
                  fill="#fbbf24"
                  fillOpacity="0.85"
                />

                {/* Guard glow + rotating scan ring */}
                <circle
                  cx={gx}
                  cy={gy}
                  r={19}
                  fill="#e85d3f"
                  fillOpacity="0.14"
                  className="animate-halo"
                />
                <circle
                  cx={gx}
                  cy={gy}
                  r={16}
                  fill="none"
                  stroke="#e85d3f"
                  strokeOpacity="0.45"
                  strokeWidth="1.2"
                  strokeDasharray="3 4"
                  className="animate-orbit-dash"
                />

                {/* Guard body */}
                <circle
                  cx={gx}
                  cy={gy}
                  r={12.5}
                  fill={`url(#${id('guard')})`}
                  stroke="#f5ebd6"
                  strokeWidth="1.8"
                />
                {/* Facing eye visor */}
                <circle
                  cx={gx + d.x * 6.5}
                  cy={gy + d.y * 6.5}
                  r={3.6}
                  fill="#091828"
                />
                <circle
                  cx={gx + d.x * 6.5}
                  cy={gy + d.y * 6.5}
                  r={1.4}
                  fill="#fca5a5"
                  fillOpacity="0.85"
                />

                {spottedPlayer && (
                  <g className="animate-alert-pop">
                    <circle
                      cx={gx}
                      cy={gy - 21}
                      r={9}
                      fill="#fbbf24"
                      stroke="#091828"
                      strokeWidth="1.8"
                    />
                    <text
                      x={gx}
                      y={gy - 17}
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

          {/* Player Thief Token */}
          <g pointerEvents="none">
            {status === 'caught' && (
              <circle
                cx={cx(playerPos.x)}
                cy={cy(playerPos.y)}
                r={23}
                fill="#ef4444"
                fillOpacity="0.28"
                stroke="#ef4444"
                strokeWidth="2"
                className="animate-caught-flare"
              />
            )}
            <circle
              cx={cx(playerPos.x)}
              cy={cy(playerPos.y)}
              r={20}
              fill={status === 'caught' ? '#ef4444' : '#d4a843'}
              fillOpacity="0.16"
              className="animate-halo"
            />
            <circle
              cx={cx(playerPos.x)}
              cy={cy(playerPos.y)}
              r={17}
              fill="none"
              stroke={status === 'caught' ? '#ef4444' : '#d4a843'}
              strokeOpacity="0.55"
              strokeWidth="1.2"
              strokeDasharray="2 5"
              className="animate-orbit-dash"
            />
            <circle
              cx={cx(playerPos.x)}
              cy={cy(playerPos.y)}
              r={13.5}
              fill={
                status === 'caught'
                  ? '#ef4444'
                  : status === 'cleared'
                    ? '#4ade80'
                    : `url(#${id('player')})`
              }
              stroke="#091828"
              strokeWidth="2.2"
              filter={`url(#${id('glow-gold')})`}
            />
            <path
              d={`M${cx(playerPos.x) - 8} ${cy(playerPos.y) + 3} Q${cx(playerPos.x) - 9} ${cy(playerPos.y) - 9} ${cx(playerPos.x)} ${cy(playerPos.y) - 10} Q${cx(playerPos.x) + 9} ${cy(playerPos.y) - 9} ${cx(playerPos.x) + 8} ${cy(playerPos.y) + 3} Q${cx(playerPos.x)} ${cy(playerPos.y) + 6} ${cx(playerPos.x) - 8} ${cy(playerPos.y) + 3} Z`}
              fill="#091828"
              fillOpacity="0.94"
            />
            <circle
              cx={cx(playerPos.x) - 3}
              cy={cy(playerPos.y) - 2}
              r={1.4}
              fill={status === 'caught' ? '#fca5a5' : '#f5ebd6'}
            />
            <circle
              cx={cx(playerPos.x) + 3}
              cy={cy(playerPos.y) - 2}
              r={1.4}
              fill={status === 'caught' ? '#fca5a5' : '#f5ebd6'}
            />
            <path
              d={`M${cx(playerPos.x) - 2.5} ${cy(playerPos.y) + 4} H${cx(playerPos.x) + 2.5}`}
              stroke="#d4a843"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            {hasLoot && (
              <>
                <circle
                  cx={cx(playerPos.x) + 11}
                  cy={cy(playerPos.y) - 11}
                  r={5}
                  fill="#67e8f9"
                  stroke="#091828"
                  strokeWidth="1.6"
                />
                <circle
                  cx={cx(playerPos.x) + 9.5}
                  cy={cy(playerPos.y) - 12.5}
                  r={1.6}
                  fill="#ecfeff"
                />
              </>
            )}
          </g>

          {/* Corner brackets */}
          <g
            fill="none"
            stroke="#d4a843"
            strokeOpacity="0.7"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M6 18 V6 H18" />
            <path d={`M${totalPx - 18} 6 H${totalPx - 6} V18`} />
            <path d={`M6 ${totalPx - 18} V${totalPx - 6} H18`} />
            <path
              d={`M${totalPx - 18} ${totalPx - 6} H${totalPx - 6} V${totalPx - 18}`}
            />
          </g>
        </svg>

        {/* Moving CRT scan band */}
        <div className="vault-scan pointer-events-none absolute inset-0" />
      </div>

      {/* Frame rail */}
      <div className="flex items-center justify-between gap-2 px-1.5 pt-1 pb-0.5 font-mono text-[8px] tracking-[0.16em] text-[#d4a843]/70">
        <span className="shrink-0">
          SEC-{String(floor.floorIndex).padStart(2, '0')}
        </span>
        <span className="min-w-0 truncate text-[#f5ebd6]/45">
          {floor.title.toUpperCase()}
        </span>
        <span className="shrink-0">
          {floor.size}×{floor.size}
        </span>
      </div>
    </div>
  );
};
