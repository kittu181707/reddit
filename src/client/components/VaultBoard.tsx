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

  return (
    <div className="w-full max-w-[360px] mx-auto select-none">
      <svg
        viewBox={`0 0 ${totalPx} ${totalPx}`}
        className="w-full h-auto rounded-lg border border-[#D4A843]/45 bg-[#0A1A2B] shadow-xl touch-manipulation"
        role="img"
        aria-label={`Vault floor ${floor.floorIndex}: ${floor.title}`}
      >
        <defs>
          <pattern
            id="cone-hatch"
            width="7"
            height="7"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="7" height="7" fill="#E85D3F" fillOpacity="0.16" />
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="7"
              stroke="#E85D3F"
              strokeOpacity="0.65"
              strokeWidth="2"
            />
          </pattern>
        </defs>

        {/* Outer blueprint border ticks */}
        <rect
          x={4}
          y={4}
          width={totalPx - 8}
          height={totalPx - 8}
          rx={6}
          fill="none"
          stroke="#F5EBD6"
          strokeOpacity="0.16"
          strokeDasharray="4 4"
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
                  x={pad + x * cell + 2}
                  y={pad + y * cell + 2}
                  width={cell - 4}
                  height={cell - 4}
                  rx={5}
                  fill={
                    wall
                      ? '#17324D'
                      : inVision
                        ? '#E85D3F'
                        : isSelectedSlot
                          ? '#D4A843'
                          : isSlot
                            ? '#2AA198'
                            : '#0F253C'
                  }
                  fillOpacity={
                    wall
                      ? 1
                      : inVision
                        ? 0.16
                        : isSelectedSlot
                          ? 0.35
                          : isSlot
                            ? 0.24
                            : 0.92
                  }
                  stroke={
                    isSelectedSlot
                      ? '#D4A843'
                      : isSlot
                        ? '#2AA198'
                        : inVision
                          ? '#E85D3F'
                          : '#F5EBD6'
                  }
                  strokeOpacity={
                    isSelectedSlot || isSlot
                      ? 0.95
                      : inVision
                        ? 0.55
                        : wall
                          ? 0.42
                          : 0.14
                  }
                  strokeWidth={isSelectedSlot ? 2.5 : 1.2}
                />

                {/* Wall cross-hatch */}
                {wall && (
                  <path
                    d={`M${pad + x * cell + 8} ${pad + y * cell + 8} L${pad + (x + 1) * cell - 8} ${pad + (y + 1) * cell - 8} M${pad + (x + 1) * cell - 8} ${pad + y * cell + 8} L${pad + x * cell + 8} ${pad + (y + 1) * cell - 8}`}
                    stroke="#F5EBD6"
                    strokeOpacity="0.22"
                    strokeWidth="1.5"
                  />
                )}

                {/* Valid next move high-contrast mobile tap brackets */}
                {canReach && !isWaitTile && !highlightSlots && (
                  <rect
                    x={pad + x * cell + 5}
                    y={pad + y * cell + 5}
                    width={cell - 10}
                    height={cell - 10}
                    rx={4}
                    fill="none"
                    stroke="#F5EBD6"
                    strokeOpacity="0.42"
                    strokeDasharray="6 4"
                    strokeWidth="1.4"
                  />
                )}

                {/* First-move pulsing guide ring */}
                {pulseTile && samePoint(pulseTile, p) && status === 'playing' && (
                  <rect
                    x={pad + x * cell + 4}
                    y={pad + y * cell + 4}
                    width={cell - 8}
                    height={cell - 8}
                    rx={5}
                    fill="#D4A843"
                    fillOpacity="0.18"
                    stroke="#D4A843"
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
                    stroke="#D4A843"
                    strokeOpacity="0.4"
                    strokeDasharray="3 3"
                    strokeWidth="1.3"
                  />
                )}

                {/* Trap placement slot indicator */}
                {isSlot && (
                  <circle
                    cx={cx(x)}
                    cy={cy(y)}
                    r={9}
                    fill="none"
                    stroke={isSelectedSlot ? '#D4A843' : '#2AA198'}
                    strokeWidth="2"
                    strokeDasharray="3 3"
                  />
                )}
              </g>
            );
          })
        )}

        {/* Player Route Ink Trail */}
        {playerRoute && playerRoute.length > 1 && (
          <g pointerEvents="none">
            {playerRoute.slice(0, -1).map((pt, idx) => {
              const next = playerRoute[idx + 1]!;
              const isJump = Math.abs(pt.x - next.x) + Math.abs(pt.y - next.y) > 1;
              return (
                <line
                  key={`ink-${idx}`}
                  x1={cx(pt.x)}
                  y1={cy(pt.y)}
                  x2={cx(next.x)}
                  y2={cy(next.y)}
                  stroke={isJump ? '#2AA198' : '#F5EBD6'}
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
              const isJump = Math.abs(pt.x - next.x) + Math.abs(pt.y - next.y) > 1;
              return (
                <line
                  key={`g-${idx}`}
                  x1={cx(pt.x)}
                  y1={cy(pt.y)}
                  x2={cx(next.x)}
                  y2={cy(next.y)}
                  stroke={isJump ? '#2AA198' : '#D4A843'}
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
                  rx={4}
                  fill="#0B2E36"
                  stroke="#2AA198"
                  strokeWidth="2"
                />
                <line
                  x1={cx(pt.x) - 8}
                  y1={cy(pt.y) - 5}
                  x2={cx(pt.x) + 8}
                  y2={cy(pt.y) - 5}
                  stroke="#2AA198"
                  strokeWidth="2"
                />
                <line
                  x1={cx(pt.x) - 8}
                  y1={cy(pt.y)}
                  x2={cx(pt.x) + 8}
                  y2={cy(pt.y)}
                  stroke="#2AA198"
                  strokeWidth="2"
                />
                <line
                  x1={cx(pt.x) - 8}
                  y1={cy(pt.y) + 5}
                  x2={cx(pt.x) + 8}
                  y2={cy(pt.y) + 5}
                  stroke="#2AA198"
                  strokeWidth="2"
                />
              </g>
            ))}
          </g>
        ))}

        {/* Axial Guard Vision Wedges (1:1 bounded to getGuardVisionTiles) */}
        <g pointerEvents="none">
          {floor.guards.map((g) => {
            const visionTiles = getGuardVisionTiles(floor, g, turn);
            if (visionTiles.length <= 1) return null;
            const cur = getGuardFrame(g, turn);
            const d = DIR_DELTA[cur.dir];
            const perp = { x: -d.y, y: d.x };
            const last = visionTiles[visionTiles.length - 1]!;
            const gx = cx(cur.x);
            const gy = cy(cur.y);
            const ox = gx + d.x * 6;
            const oy = gy + d.y * 6;
            const fx = cx(last.x) + d.x * (cell / 2 - 4);
            const fy = cy(last.y) + d.y * (cell / 2 - 4);
            const p1 = `${ox + perp.x * 6},${oy + perp.y * 6}`;
            const p2 = `${fx + perp.x * 22},${fy + perp.y * 22}`;
            const p3 = `${fx - perp.x * 22},${fy - perp.y * 22}`;
            const p4 = `${ox - perp.x * 6},${oy - perp.y * 6}`;
            return (
              <polygon
                key={`cone-${g.id}`}
                points={`${p1} ${p2} ${p3} ${p4}`}
                fill="url(#cone-hatch)"
                stroke="#E85D3F"
                strokeOpacity={status === 'caught' && caughtBy === 'guard' ? 0.95 : 0.65}
                strokeWidth={status === 'caught' && caughtBy === 'guard' ? 2 : 1.2}
              />
            );
          })}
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
              <circle cx={x0 + 2} cy={yMid} r={3.5} fill="#D4A843" />
              <circle cx={x1 - 2} cy={yMid} r={3.5} fill="#D4A843" />
              {active && (
                <line
                  x1={x0 + 4}
                  y1={yMid}
                  x2={x1 - 4}
                  y2={yMid}
                  stroke="#E85D3F"
                  strokeWidth={7}
                  strokeOpacity={0.22}
                />
              )}
              <line
                x1={x0 + 4}
                y1={yMid}
                x2={x1 - 4}
                y2={yMid}
                stroke={active ? '#E85D3F' : '#F5EBD6'}
                strokeWidth={active ? 3.5 : 1.5}
                strokeOpacity={active ? 0.96 : 0.3}
                strokeDasharray={active ? '6 3' : '3 4'}
              />
              {active && (
                <text
                  x={cx(l.x)}
                  y={yMid - 9}
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="bold"
                  fill="#E85D3F"
                  fontFamily="monospace"
                >
                  ON
                </text>
              )}
              {nextActive && !active && (
                <text
                  x={cx(l.x)}
                  y={yMid - 9}
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="bold"
                  fill="#FBBF24"
                  fontFamily="monospace"
                >
                  NEXT
                </text>
              )}
            </g>
          );
        })}

        {/* Exit Hatch */}
        <g pointerEvents="none" className={hasLoot ? 'animate-lock-iris' : ''}>
          <rect
            x={cx(floor.exit.x) - 16}
            y={cy(floor.exit.y) - 16}
            width={32}
            height={32}
            rx={6}
            fill={hasLoot ? '#193C2D' : '#12263A'}
            stroke={hasLoot ? '#4ADE80' : '#D4A843'}
            strokeWidth={hasLoot ? 2.5 : 1.8}
            strokeDasharray={hasLoot ? 'none' : '4 3'}
          />
          <text
            x={cx(floor.exit.x)}
            y={cy(floor.exit.y) + 4}
            textAnchor="middle"
            fontSize="10"
            fontWeight="bold"
            fontFamily="monospace"
            fill={hasLoot ? '#4ADE80' : '#D4A843'}
          >
            {hasLoot ? 'EXIT' : 'LOCK'}
          </text>
        </g>

        {/* Required Vault Diamond */}
        {!hasLoot && (
          <g pointerEvents="none">
            <polygon
              points={`${cx(floor.loot.x)},${cy(floor.loot.y) - 14} ${cx(floor.loot.x) + 13},${cy(floor.loot.y)} ${cx(floor.loot.x)},${cy(floor.loot.y) + 14} ${cx(floor.loot.x) - 13},${cy(floor.loot.y)}`}
              fill="#67E8F9"
              stroke="#F5EBD6"
              strokeWidth="2"
            />
          </g>
        )}

        {/* Optional Bonus Ruby */}
        {floor.bonus && !hasBonus && (
          <g pointerEvents="none">
            <polygon
              points={`${cx(floor.bonus.x)},${cy(floor.bonus.y) - 10} ${cx(floor.bonus.x) + 10},${cy(floor.bonus.y) - 3} ${cx(floor.bonus.x) + 6},${cy(floor.bonus.y) + 10} ${cx(floor.bonus.x) - 6},${cy(floor.bonus.y) + 10} ${cx(floor.bonus.x) - 10},${cy(floor.bonus.y) - 3}`}
              fill="#FB7185"
              stroke="#F5EBD6"
              strokeWidth="1.6"
            />
          </g>
        )}

        {/* Guards + Next-Turn Preview + Alert ! */}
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
                    stroke="#FBBF24"
                    strokeOpacity="0.55"
                    strokeWidth="1.5"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={nx}
                    cy={ny}
                    r={11}
                    fill="none"
                    stroke="#FBBF24"
                    strokeOpacity="0.45"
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
                stroke="#FBBF24"
                strokeOpacity="0.78"
                strokeWidth="1.8"
              />
              <polygon
                points={`${tipX},${tipY} ${base1X},${base1Y} ${base2X},${base2Y}`}
                fill="#FBBF24"
                fillOpacity="0.88"
              />
              {/* Guard body */}
              <circle
                cx={gx}
                cy={gy}
                r={13}
                fill="#E85D3F"
                stroke="#F5EBD6"
                strokeWidth="2"
              />
              {/* Facing eye visor */}
              <circle
                cx={gx + d.x * 7}
                cy={gy + d.y * 7}
                r={3.5}
                fill="#091828"
              />
              {spottedPlayer && (
                <g className="animate-alert-pop">
                  <circle
                    cx={gx}
                    cy={gy - 21}
                    r={9}
                    fill="#FBBF24"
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

        {/* Player Thief Silhouette */}
        <g pointerEvents="none">
          {status === 'caught' && (
            <circle
              cx={cx(playerPos.x)}
              cy={cy(playerPos.y)}
              r={23}
              fill="#EF4444"
              fillOpacity="0.28"
              stroke="#EF4444"
              strokeWidth="2"
              className="animate-caught-flare"
            />
          )}
          <circle
            cx={cx(playerPos.x)}
            cy={cy(playerPos.y)}
            r={15}
            fill={
              status === 'caught'
                ? '#EF4444'
                : status === 'cleared'
                  ? '#4ADE80'
                  : '#F5EBD6'
            }
            stroke="#091828"
            strokeWidth="2.5"
          />
          <circle
            cx={cx(playerPos.x)}
            cy={cy(playerPos.y)}
            r={7}
            fill="#091828"
          />
          {hasLoot && (
            <circle
              cx={cx(playerPos.x) + 10}
              cy={cy(playerPos.y) - 10}
              r={4.5}
              fill="#67E8F9"
              stroke="#091828"
              strokeWidth="1.5"
            />
          )}
        </g>
      </svg>
    </div>
  );
};
