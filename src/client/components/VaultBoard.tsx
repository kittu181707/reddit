import {
  memo,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
  type MouseEvent,
} from 'react';
import {
  canStep,
  DIR_DELTA,
  getGuardFrame,
  getGuardVisionTiles,
  isLaserActive,
  isMineArmed,
  samePoint,
  stepFloor,
  type PlayState,
} from '../../shared/engine';
import { securityLabel } from '../../shared/layout';
import type { Direction, FloorConfig, Point } from '../../shared/types';
import { HeistCharacter, PixelSprite } from './PixelSprites';
import {
  DIAMOND_GRID,
  DIAMOND_PALETTE,
  RUBY_GRID,
  RUBY_PALETTE,
} from './pixelData';
import { ExitDoorArt, SecurityTileArt, VentGrateArt } from './SecurityTileArt';

type VaultBoardProps = {
  floor: FloorConfig;
  playerPos: Point;
  playerRoute?: Point[] | undefined;
  turn: number;
  hasLoot: boolean;
  hasBonus: boolean;
  status: PlayState['status'];
  caughtBy?: PlayState['caughtBy'] | undefined;
  highlightSlots?: Point[] | undefined;
  selectedSlot?: Point | null;
  interactive?: boolean;
  requiredStep?: Point | null;
  editorMode?: boolean;
  onCellTap: (p: Point) => void;
  onKeyStep?: (delta: Point) => void;
};

const CELL = 64;
const EDGE = 12;
const ACTOR_PIXEL = 2;
const WAIT: Point = { x: 0, y: 0 };
const NEXT_STEPS = [...Object.values(DIR_DELTA), WAIT];
const KEY_STEPS: Partial<Record<string, Point>> = {
  arrowup: DIR_DELTA.N,
  w: DIR_DELTA.N,
  arrowdown: DIR_DELTA.S,
  s: DIR_DELTA.S,
  arrowleft: DIR_DELTA.W,
  a: DIR_DELTA.W,
  arrowright: DIR_DELTA.E,
  d: DIR_DELTA.E,
  ' ': WAIT,
};
const BEAM_ANGLE: Record<Direction, number> = { E: 0, S: 90, W: 180, N: 270 };
const keyOf = ({ x, y }: Point) => `${x},${y}`;
const edge = (value: number) => EDGE + value * CELL;
const center = (value: number) => edge(value) + CELL / 2;
const actorPosition = ({ x, y }: Point) =>
  `translate(${center(x)}px, ${center(y)}px)`;
const distance = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

const VaultTerrain = memo(function VaultTerrain({
  id,
  span,
  cells,
  walls,
}: {
  id: string;
  span: number;
  cells: Point[];
  walls: ReadonlySet<string>;
}) {
  return (
    <g pointerEvents="none">
      <defs>
        <g id={`${id}-floor`}>
          <rect x="1" y="1" width="62" height="62" fill="currentColor" />
          <path d="M3 61V3h58" fill="none" stroke="#35384b" strokeWidth="2" />
          <path
            d="M3 60h57V3M9 23l12-8m8 34 12-8m5 6 8-5"
            fill="none"
            stroke="#1e202d"
            strokeWidth="3"
          />
        </g>
        <g id={`${id}-wall`}>
          <rect x="1" y="1" width="62" height="62" fill="#281b2d" />
          <rect x="2" y="2" width="60" height="47" fill="#533247" />
          <path d="M2 3h60M2 47h60" stroke="#86516a" strokeWidth="3" />
          <path
            d="M2 18h60M2 33h60M18 4v14m29 0v15M18 33v13M6 55h52"
            stroke="#372539"
            strokeWidth="3"
          />
          <path d="M5 7h4m46 0h4" stroke="#aa718b" strokeWidth="3" />
        </g>
        <path
          id={`${id}-corners`}
          d="M4 15V4h11m34 0h11v11M4 49v11h11m34 0h11V49"
          fill="none"
          strokeWidth="3"
        />
        <linearGradient id={`${id}-beam`}>
          <stop offset="0" stopColor="#fff4c4" stopOpacity=".92" />
          <stop offset="1" stopColor="#ffb85d" stopOpacity=".48" />
        </linearGradient>
      </defs>
      <rect width={span} height={span} fill="#080811" />
      <rect
        x="3"
        y="3"
        width={span - 6}
        height={span - 6}
        fill="#261a2b"
        stroke="#795066"
        strokeWidth="2"
      />
      {cells.map(({ x, y }) => (
        <use
          key={`${x},${y}`}
          href={`#${id}-${walls.has(`${x},${y}`) ? 'wall' : 'floor'}`}
          x={edge(x)}
          y={edge(y)}
          color={(x + y) % 2 === 0 ? '#2b2e3a' : '#282a36'}
        />
      ))}
      <path
        d={`M7 18V7h11m${span - 36} 0h11v11M7 ${span - 18}v11h11m${span - 36} 0h11v-11`}
        fill="none"
        stroke="#e1af62"
        strokeWidth="3"
      />
    </g>
  );
});

export function VaultBoard({
  floor,
  playerPos,
  playerRoute,
  turn,
  hasLoot,
  hasBonus,
  status,
  caughtBy,
  highlightSlots,
  selectedSlot,
  requiredStep = null,
  interactive = true,
  editorMode = false,
  onCellTap,
  onKeyStep,
}: VaultBoardProps) {
  const id = `vault-${useId().replace(/[^\w-]/g, '')}`;
  const [inspected, setInspected] = useState<Point | null>(null);
  const { size } = floor;
  const span = size * CELL + EDGE * 2;
  const cells = useMemo(
    () =>
      Array.from({ length: size * size }, (_, i) => ({
        x: i % size,
        y: Math.floor(i / size),
      })),
    [size]
  );
  const walls = useMemo(() => new Set(floor.walls.map(keyOf)), [floor.walls]);
  const hazardTurn = status === 'playing' ? turn + 1 : turn;
  const occupiedSafely = (point: Point, hazard: 'mine' | 'laser') =>
    !editorMode && samePoint(point, playerPos) && caughtBy !== hazard;
  const laserActive = (laser: FloorConfig['lasers'][number]) =>
    !occupiedSafely(laser, 'laser') && isLaserActive(laser, hazardTurn);
  const playable = interactive && status === 'playing';
  const moves = NEXT_STEPS.map(({ x, y }) => ({
    x: playerPos.x + x,
    y: playerPos.y + y,
  })).filter(
    (point) =>
      playable &&
      !editorMode &&
      (!requiredStep || samePoint(point, requiredStep)) &&
      canStep(floor, playerPos, point, hasLoot)
  );
  const allowed = new Set(moves.map(keyOf));
  const probe: PlayState = {
    pos: playerPos,
    turn,
    hasLoot,
    hasBonus,
    status,
    caughtBy: caughtBy ?? null,
    inputs: [],
    route: [],
  };
  const safeSteps = moves.filter(
    (point) =>
      !samePoint(point, playerPos) &&
      stepFloor(floor, probe, point).nextState.status !== 'caught'
  );
  const slots = new Set((highlightSlots ?? []).map(keyOf));

  useLayoutEffect(() => {
    if (editorMode || !playable) return;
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
      if (onKeyStep) {
        onKeyStep(delta);
        return;
      }
      const target = { x: playerPos.x + delta.x, y: playerPos.y + delta.y };
      if (
        (!requiredStep || samePoint(target, requiredStep)) &&
        canStep(floor, playerPos, target, hasLoot)
      )
        onCellTap(target);
    };
    window.addEventListener('keydown', moveWithKey);
    return () => window.removeEventListener('keydown', moveWithKey);
  }, [
    editorMode,
    playable,
    onKeyStep,
    playerPos,
    requiredStep,
    floor,
    hasLoot,
    onCellTap,
  ]);

  const facing: Direction = (() => {
    if (!playerRoute) return 'N';
    for (let i = playerRoute.length - 1; i > 0; i--) {
      const previous = playerRoute[i - 1]!;
      const next = playerRoute[i]!;
      if (samePoint(previous, next)) continue;
      const vent = floor.vents.find(
        ({ a, b }) => samePoint(a, next) || samePoint(b, next)
      );
      const entry = vent ? (samePoint(vent.a, next) ? vent.b : vent.a) : next;
      const dx = entry.x - previous.x;
      const dy = entry.y - previous.y;
      if (dx || dy)
        return Math.abs(dx) >= Math.abs(dy)
          ? dx > 0
            ? 'E'
            : 'W'
          : dy > 0
            ? 'S'
            : 'N';
    }
    return 'N';
  })();
  const previous = playerRoute?.at(-2);
  const warp = previous && distance(previous, playerPos) > 1;
  const trail = useMemo(
    () =>
      playerRoute
        ?.slice(1)
        .map((point, index) => {
          const from = playerRoute[index]!;
          return distance(from, point) === 1
            ? `M${center(from.x)} ${center(from.y)}L${center(point.x)} ${center(point.y)}`
            : '';
        })
        .join(''),
    [playerRoute]
  );
  const patrols = floor.guards.map((guard) => ({
    guard,
    frame: getGuardFrame(guard, turn),
    next: getGuardFrame(guard, hazardTurn),
    lit: getGuardVisionTiles(floor, guard, hazardTurn)[1],
  }));

  const tileLabel = (point: Point) => {
    if (walls.has(keyOf(point))) return 'Wall · blocked';
    const security = floor.security?.find((tile) => samePoint(tile, point));
    if (security?.kind === 'mine')
      return !occupiedSafely(point, 'mine') && isMineArmed(security, hazardTurn)
        ? 'Mine · red light, armed'
        : 'Mine · green light, disarmed';
    if (security) return securityLabel(security, hasLoot);
    const laser = floor.lasers.find((tile) => samePoint(tile, point));
    if (laser)
      return laserActive(laser) ? 'Laser · active on entry' : 'Laser · off';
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
    const patrol = patrols.find(({ next }) => samePoint(next, point));
    if (patrol)
      return `${patrol.guard.kind === 'dog' ? 'Police dog' : 'Police'} · next patrol tile`;
    if (patrols.some(({ lit }) => lit && samePoint(lit, point)))
      return 'Flashlight · avoid on your next move';
    const current = patrols.find(({ frame }) => samePoint(frame, point));
    if (current) return current.guard.kind === 'dog' ? 'Police dog' : 'Police';
    return samePoint(floor.start, point) ? 'Start' : 'Floor';
  };

  const tapTile = (point: Point, event: MouseEvent<SVGRectElement>) => {
    if (!interactive) return;
    if (editorMode || allowed.has(keyOf(point))) {
      onCellTap(point);
      return;
    }
    const { x, y } = point;
    const square = event.currentTarget.getBoundingClientRect();
    const snap = [
      { point: { x: x - 1, y }, distance: event.clientX - square.left },
      { point: { x: x + 1, y }, distance: square.right - event.clientX },
      { point: { x, y: y - 1 }, distance: event.clientY - square.top },
      { point: { x, y: y + 1 }, distance: square.bottom - event.clientY },
    ]
      .filter(
        ({ point, distance }) =>
          distance >= 0 &&
          distance <= 5 &&
          !samePoint(point, playerPos) &&
          allowed.has(keyOf(point))
      )
      .sort((a, b) => a.distance - b.distance)[0];
    if (snap) onCellTap(snap.point);
    else setInspected(point);
  };

  return (
    <div className="vault-surround pixel-frame w-full select-none">
      <div className="relative overflow-hidden bg-[#08070d]">
        <svg
          viewBox={`0 0 ${span} ${span}`}
          className="block h-auto w-full touch-manipulation"
          shapeRendering="crispEdges"
          role="group"
          aria-label={`${floor.title}, 8 by 8 vault`}
          tabIndex={editorMode ? -1 : 0}
          onPointerLeave={() => setInspected(null)}
        >
          <VaultTerrain id={id} span={span} cells={cells} walls={walls} />
          <g pointerEvents="none">
            {trail && (
              <path
                d={trail}
                fill="none"
                stroke="#a5b3c8"
                strokeWidth="2"
                strokeOpacity=".28"
              />
            )}
            {patrols.map(
              ({ guard, next, lit }) =>
                lit && (
                  <path
                    key={guard.id}
                    d="M-31-6 31-28v56L-31 6Z"
                    transform={`translate(${center(lit.x)} ${center(lit.y)}) rotate(${BEAM_ANGLE[next.dir]})`}
                    fill={`url(#${id}-beam)`}
                    data-patrol-beam="next"
                    data-beam-tile={keyOf(lit)}
                  />
                )
            )}
            {editorMode &&
              floor.guards.map(({ id, frames }) => (
                <polyline
                  key={id}
                  points={[...frames, frames[0]!]
                    .map(({ x, y }) => `${center(x)},${center(y)}`)
                    .join(' ')}
                  fill="none"
                  stroke="#b5a0d9"
                  strokeOpacity=".45"
                  strokeWidth="2"
                />
              ))}
            {safeSteps.map(({ x, y }) => (
              <use
                key={`${x},${y}`}
                href={`#${id}-corners`}
                x={edge(x)}
                y={edge(y)}
                stroke="#9deddf"
                data-safe-step={`${x},${y}`}
              />
            ))}
            {requiredStep && playable && (
              <use
                href={`#${id}-corners`}
                x={edge(requiredStep.x)}
                y={edge(requiredStep.y)}
                stroke="#ffdd8e"
              />
            )}
            {highlightSlots?.map((slot) => (
              <use
                key={keyOf(slot)}
                href={`#${id}-corners`}
                x={edge(slot.x)}
                y={edge(slot.y)}
                stroke={
                  selectedSlot && samePoint(slot, selectedSlot)
                    ? '#f4c86b'
                    : '#74e0df'
                }
              />
            ))}
            {floor.lasers.map((laser) => {
              const active = laserActive(laser);
              return (
                <g
                  key={keyOf(laser)}
                  transform={`translate(${center(laser.x)} ${center(laser.y)})`}
                  data-laser-tile={keyOf(laser)}
                  data-laser-active={active}
                >
                  {active && (
                    <>
                      <path d="M-22 0h44" stroke="#e85957" strokeWidth="9" />
                      <path d="M-22 0h44" stroke="#fff0da" strokeWidth="2" />
                      <path
                        d="M-29-5h8V5h-8zM21-5h8V5h-8z"
                        fill="#e98263"
                        stroke="#121521"
                        strokeWidth="2"
                      />
                    </>
                  )}
                </g>
              );
            })}
            {floor.security?.map((tile) => (
              <SecurityTileArt
                key={keyOf(tile)}
                tile={tile}
                x={center(tile.x)}
                y={center(tile.y)}
                size={CELL}
                hasLoot={hasLoot}
                hazardTurn={hazardTurn}
                occupiedSafely={occupiedSafely(tile, 'mine')}
              />
            ))}
            <ExitDoorArt
              x={center(floor.exit.x)}
              y={center(floor.exit.y)}
              size={CELL}
              open={hasLoot}
            />
            {floor.vents.flatMap(({ a, b }, i) =>
              [a, b].map(({ x, y }) => (
                <VentGrateArt
                  key={`${x},${y}`}
                  x={center(x)}
                  y={center(y)}
                  size={CELL}
                  pair={i + 1}
                />
              ))
            )}
            {!hasLoot && (
              <PixelSprite
                grid={DIAMOND_GRID}
                palette={DIAMOND_PALETTE}
                cx={center(floor.loot.x)}
                cy={center(floor.loot.y)}
                px={3.5}
              />
            )}
            {floor.bonus && !hasBonus && (
              <PixelSprite
                grid={RUBY_GRID}
                palette={RUBY_PALETTE}
                cx={center(floor.bonus.x)}
                cy={center(floor.bonus.y)}
                px={3.2}
              />
            )}
            {patrols.map(({ guard, frame }) => (
              <g
                key={guard.id}
                className="board-character"
                data-patrol-tile={keyOf(frame)}
                style={{ transform: actorPosition(frame) }}
              >
                <ellipse
                  cy={guard.kind === 'dog' ? 14 : 24}
                  rx="15"
                  ry="3"
                  fill="#0a0a13"
                />
                <HeistCharacter
                  kind={guard.kind === 'dog' ? 'dog' : 'cop'}
                  facing={frame.dir}
                  cx={0}
                  cy={0}
                  px={ACTOR_PIXEL}
                />
              </g>
            ))}
            <g
              className={
                warp
                  ? 'board-character board-character--warp'
                  : 'board-character'
              }
              data-thief-tile={keyOf(playerPos)}
              style={{ transform: actorPosition(playerPos) }}
            >
              <rect
                x="-26"
                y="-27"
                width="52"
                height="54"
                fill="none"
                stroke={
                  status === 'caught'
                    ? '#f87171'
                    : status === 'cleared'
                      ? '#5eeb97'
                      : '#f4c86b'
                }
                strokeWidth="2"
              />
              <HeistCharacter
                kind="thief"
                facing={facing}
                cx={0}
                cy={0}
                px={ACTOR_PIXEL}
              />
              {hasLoot && (
                <PixelSprite
                  grid={DIAMOND_GRID}
                  palette={DIAMOND_PALETTE}
                  cx={18}
                  cy={-14}
                  px={1.1}
                />
              )}
            </g>
            {patrols.map(({ guard, frame, next }) => {
              if (samePoint(frame, next)) return null;
              const placement = `translate(${center(next.x) + 17} ${center(next.y) - 17})`;
              return guard.kind === 'dog' ? (
                <path
                  key={guard.id}
                  transform={placement}
                  d="M-7 4c0-4 4-8 7-8s7 4 7 8-4 3-7 3-7 1-7-3ZM-10-5h4v4h-4zm6-6h4v5h-4zm5 0h4v5H1zm6 6h4v4H7z"
                  fill="#e4c7fa"
                  data-next-dog-tile={keyOf(next)}
                />
              ) : (
                <path
                  key={guard.id}
                  transform={placement}
                  d="M-6-7h4v9h-4zm7 4h4v9H1Z"
                  fill="#b4c7d8"
                  data-next-police-tile={keyOf(next)}
                />
              );
            })}
          </g>
          {cells.map((point) => {
            const { x, y } = point;
            const key = keyOf(point);
            const canTap = interactive && (editorMode || allowed.has(key));
            return (
              <rect
                key={key}
                x={edge(x)}
                y={edge(y)}
                width={CELL}
                height={CELL}
                fill="transparent"
                role="button"
                aria-label={
                  !editorMode && canTap && samePoint(point, playerPos)
                    ? 'Wait on your tile'
                    : `Tile ${x + 1}, ${y + 1}, ${tileLabel(point)}`
                }
                aria-disabled={!canTap}
                data-cell={key}
                tabIndex={canTap ? 0 : -1}
                onPointerEnter={(event) => {
                  if (event.pointerType !== 'touch') setInspected(point);
                }}
                onFocus={() => setInspected(point)}
                onClick={(event) => tapTile(point, event)}
                onKeyDown={(event) => {
                  if (canTap && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault();
                    onCellTap(point);
                  }
                }}
                className={`tile-target ${canTap || (interactive && slots.has(key)) ? 'cursor-pointer' : 'cursor-default'}`}
              />
            );
          })}
        </svg>
      </div>
      <div className="flex items-center justify-between gap-2 px-2 pt-1.5 pb-0.5 font-mono text-xs tracking-[0.12em] text-[#fbbf24]/85">
        <span className="shrink-0">VAULT</span>
        <span className="min-w-0 truncate text-[#f5ebd6]/75">
          {floor.title.toUpperCase()}
        </span>
        <span className="shrink-0">
          {size}×{size}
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
}
