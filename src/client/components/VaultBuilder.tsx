import { useCallback, useMemo, useRef, useState } from 'react';
import {
  asFloor,
  emptyLayout,
  normalizeVaultTitle,
  parseLayout,
  PRESET_VAULT_TITLES,
  securityLabel,
  VAULT_LIMITS,
  VAULT_TITLE_HELP,
  VAULT_TITLE_MAX,
  vaultContents,
  type VaultLayout,
} from '../../shared/layout';
import {
  createInitialPlayState,
  directionBetween,
  DIR_DELTA,
  inBounds,
  isAdjacentOrSame,
  samePoint,
  stepFloor,
  type PlayState,
} from '../../shared/engine';
import { validateVaultForPublish } from '../../shared/race';
import type { BuilderDraft } from '../../shared/raceApi';
import type { Direction, GuardFrame, Point } from '../../shared/types';
import { sound } from '../audio';
import { MissionBriefing } from './MissionBriefing';
import { VaultBoard } from './VaultBoard';

type Brush =
  | 'select'
  | 'start'
  | 'loot'
  | 'exit'
  | 'wall'
  | 'vent'
  | 'laser'
  | 'guard'
  | 'dog'
  | 'shutter'
  | 'turnstile'
  | 'plate'
  | 'hole'
  | 'mine'
  | 'ruby'
  | 'erase';
type Props = {
  draft: BuilderDraft | null;
  caseLabel: string;
  canPublish: boolean;
  onSave: (title: string, layout: VaultLayout) => Promise<string>;
  onPublish: (
    title: string,
    layout: VaultLayout,
    solution: Point[]
  ) => Promise<void>;
};
const directions: Direction[] = ['N', 'E', 'S', 'W'];
const toolbar: Array<[Brush, string]> = [
  ['select', 'Select'],
  ['wall', 'Wall'],
  ['start', 'Start'],
  ['loot', 'Diamond'],
  ['exit', 'Exit'],
  ['vent', 'Vent'],
  ['laser', 'Laser'],
  ['guard', 'Patrol'],
  ['dog', 'Police dog'],
  ['shutter', 'Gate'],
  ['turnstile', 'One-way'],
  ['plate', 'Plate'],
  ['hole', 'Hole'],
  ['mine', 'Landmine'],
  ['ruby', 'Ruby'],
  ['erase', 'Erase'],
];

const templates = ['Switchback', 'Gallery'];
function templateLayout(name: string): VaultLayout {
  const layout = emptyLayout();
  if (name === 'Switchback' || name === 'Gallery') {
    const gallery = name === 'Gallery';
    const masks = gallery
      ? ['#######.', '.##.####', '.######.']
      : ['###.###.', '.#######', '.######.'];
    return {
      ...layout,
      start: { x: 1, y: 0 },
      loot: { x: 1, y: 2 },
      exit: { x: 6, y: 4 },
      walls: masks.flatMap((row, i) =>
        [...row].flatMap((tile, x) =>
          tile === '#' ? [{ x, y: 1 + i * 2 }] : []
        )
      ),
      lasers: [{ x: 4, y: 2, period: 3, onSteps: [1] }],
      security: [
        { x: 5, y: 4, kind: 'shutter' },
        { x: 2, y: 0, kind: 'turnstile', dir: 'E' },
        { x: 3, y: 2, kind: 'plate' },
        { x: 4, y: 4, kind: 'mine', armedOn: 1 },
        { x: 2, y: 6, kind: 'hole' },
      ],
      guards: [
        {
          id: 'guard_1',
          range: 1,
          frames: [
            { x: 6, y: 6, dir: 'E' },
            { x: 7, y: 6, dir: 'S' },
            { x: 7, y: 7, dir: 'W' },
            { x: 6, y: 7, dir: 'N' },
          ],
        },
      ],
    };
  }
  return layout;
}

function starterPatrol(
  start: Point,
  isFreeTile: (tile: Point) => boolean
): GuardFrame[] | null {
  const extend = (path: Point[]): Point[] | null => {
    if (path.length === 4) return path;
    const last = path[path.length - 1]!;
    for (const { x, y } of Object.values(DIR_DELTA)) {
      const next = { x: last.x + x, y: last.y + y };
      if (!isFreeTile(next) || path.some((tile) => samePoint(tile, next)))
        continue;
      const candidate = extend([...path, next]);
      if (candidate) return candidate;
    }
    return null;
  };
  const path = extend([start]);
  if (!path) return null;
  const track = isAdjacentOrSame(path[3]!, start)
    ? path
    : [...path, ...path.slice(1, -1).reverse()];
  return track.map((tile, index) => ({
    ...tile,
    dir: directionBetween(tile, track[(index + 1) % track.length]!),
  }));
}

export const VaultBuilder = ({
  draft,
  caseLabel,
  canPublish,
  onSave,
  onPublish,
}: Props) => {
  const [layout, setLayout] = useState<VaultLayout>(
    draft?.layout ?? emptyLayout
  );
  const [title, setTitle] = useState(draft?.title ?? PRESET_VAULT_TITLES[0]);
  const validTitle = normalizeVaultTitle(title);
  const [history, setHistory] = useState<VaultLayout[]>([]);
  const [redoHistory, setRedoHistory] = useState<VaultLayout[]>([]);
  const [brush, setBrush] = useState<Brush>('wall');
  const [selected, setSelected] = useState<Point | null>(null);
  const [ventStart, setVentStart] = useState<Point | null>(null);
  const [patrol, setPatrol] = useState<number | null>(null);
  const [testState, setTestState] = useState<PlayState | null>(null);
  const [briefing, setBriefing] = useState(false);
  const [proof, setProof] = useState<Point[] | null>(null);
  const [message, setMessage] = useState(
    'Choose an object, then tap a free tile.'
  );
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const moveFrom = useRef<Point | null>(null);
  const floor = asFloor(layout, title);
  const validation = useMemo(() => {
    const parsed = parseLayout(layout);
    return {
      parsed,
      verified: parsed.ok ? validateVaultForPublish(parsed.layout) : null,
    };
  }, [layout]);
  const { parsed, verified } = validation;

  const editLayout = (next: VaultLayout) => {
    setHistory((prev) => [...prev.slice(-29), layout]);
    setRedoHistory([]);
    setLayout(next);
    setProof(null);
    setConfirmReset(false);
  };
  const clearSelection = () => {
    setVentStart(null);
    setSelected(null);
    setPatrol(null);
    moveFrom.current = null;
  };
  const commit = (next: VaultLayout) => {
    editLayout(next);
    setTestState(null);
    clearSelection();
    setMessage('Layout changed. Prove the new escape before publishing.');
  };
  const free = (p: Point) => {
    return ![
      layout.start,
      layout.loot,
      layout.exit,
      ...(layout.bonus ? [layout.bonus] : []),
      ...layout.walls,
      ...layout.lasers,
      ...(layout.security ?? []),
      ...layout.vents.flatMap((v) => [v.a, v.b]),
      ...layout.guards.flatMap((g) => g.frames),
    ].some((q) => samePoint(q, p));
  };
  const act = useCallback(
    (point: Point) => {
      if (!testState || testState.status !== 'playing') return;
      const result = stepFloor(asFloor(layout), testState, point);
      if (result.nextState.turn === testState.turn) return;
      setTestState(result.nextState);
      if (result.nextState.status === 'cleared') {
        setProof(result.nextState.inputs);
        sound.playCleared();
        setMessage('Escape proven. You can publish this exact layout.');
      } else if (result.nextState.status === 'caught') {
        sound.playCaught();
        setMessage(
          'Caught in playtest. Adjust your timing or edit the layout.'
        );
      } else if (result.event === 'loot') sound.playLoot();
      else if (result.event === 'vent') sound.playVent();
      else if (result.event === 'wait') sound.playWait();
      else sound.playStep();
    },
    [testState, layout]
  );
  const tap = (p: Point) => {
    if (busy) return;
    if (testState) {
      act(p);
      return;
    }
    if (patrol !== null) {
      const guard = layout.guards[patrol];
      if (!guard) return;
      const last = guard.frames[guard.frames.length - 1]!;
      const belongs = guard.frames.some((f) => samePoint(f, p));
      if (
        (!free(p) && !belongs) ||
        Math.abs(last.x - p.x) + Math.abs(last.y - p.y) > 1 ||
        guard.frames.length >= VAULT_LIMITS.frames
      ) {
        setMessage(
          'Patrol: choose an adjacent free tile (8 frames max). End beside its first tile.'
        );
        return;
      }
      const frames = [...guard.frames, { ...p, dir: last.dir }];
      editLayout({
        ...layout,
        guards: layout.guards.map((g, i) =>
          i === patrol ? { ...g, frames } : g
        ),
      });
      return;
    }
    if (brush === 'select') {
      if (moveFrom.current) {
        const from = moveFrom.current;
        moveFrom.current = null;
        if (!free(p)) {
          setMessage('Move onto a free tile.');
          return;
        }
        const shift = (point: Point) => ({
          x: point.x + p.x - from.x,
          y: point.y + p.y - from.y,
        });
        const next: VaultLayout = {
          ...layout,
          start: samePoint(layout.start, from) ? p : layout.start,
          loot: samePoint(layout.loot, from) ? p : layout.loot,
          exit: samePoint(layout.exit, from) ? p : layout.exit,
          bonus:
            layout.bonus && samePoint(layout.bonus, from) ? p : layout.bonus,
          walls: layout.walls.map((w) => (samePoint(w, from) ? p : w)),
          lasers: layout.lasers.map((l) =>
            samePoint(l, from) ? { ...l, ...p } : l
          ),
          security: (layout.security ?? []).map((tile) =>
            samePoint(tile, from) ? { ...tile, ...p } : tile
          ),
          vents: layout.vents.map((v) => ({
            a: samePoint(v.a, from) ? p : v.a,
            b: samePoint(v.b, from) ? p : v.b,
          })),
          guards: layout.guards.map((g) =>
            g.frames.some((frame) => samePoint(frame, from))
              ? {
                  ...g,
                  frames: g.frames.map((f) => ({ ...shift(f), dir: f.dir })),
                }
              : g
          ),
        };
        const check = parseLayout(next);
        if (!check.ok) {
          setMessage(check.message);
          return;
        }
        commit(next);
        return;
      }
      setSelected(p);
      setMessage('Selected. Use Move or change its settings below.');
      return;
    }
    if (brush === 'erase') {
      if (
        [layout.start, layout.loot, layout.exit].some((q) => samePoint(q, p))
      ) {
        setMessage(
          'Move objectives with their toolbar tools; they cannot be removed.'
        );
        return;
      }
      commit({
        ...layout,
        bonus: layout.bonus && samePoint(layout.bonus, p) ? null : layout.bonus,
        walls: layout.walls.filter((w) => !samePoint(w, p)),
        lasers: layout.lasers.filter((l) => !samePoint(l, p)),
        security: (layout.security ?? []).filter((tile) => !samePoint(tile, p)),
        vents: layout.vents.filter(
          (v) => !samePoint(v.a, p) && !samePoint(v.b, p)
        ),
        guards: layout.guards.filter(
          (g) => !g.frames.some((f) => samePoint(f, p))
        ),
      });
      return;
    }
    if (!free(p)) {
      setMessage(
        'That tile is occupied. Select it to move it, or erase first.'
      );
      return;
    }
    if (brush === 'vent') {
      if (layout.vents.length >= VAULT_LIMITS.vents) {
        setMessage('All 3 vent pairs are placed.');
        return;
      }
      if (!ventStart) {
        setVentStart(p);
        setMessage('Tap the other end of this vent connection.');
        return;
      }
      if (samePoint(ventStart, p)) {
        setMessage('Choose a different tile for the other end.');
        return;
      }
      commit({ ...layout, vents: [...layout.vents, { a: ventStart, b: p }] });
      setVentStart(null);
      return;
    }
    let next = layout;
    if (brush === 'start') next = { ...layout, start: p };
    if (brush === 'loot') next = { ...layout, loot: p };
    if (brush === 'exit') next = { ...layout, exit: p };
    if (brush === 'ruby') next = { ...layout, bonus: p };
    if (brush === 'wall') next = { ...layout, walls: [...layout.walls, p] };
    if (brush === 'laser')
      next = {
        ...layout,
        lasers: [...layout.lasers, { ...p, period: 2, onSteps: [0] }],
      };
    if (brush === 'plate' || brush === 'shutter' || brush === 'hole')
      next = {
        ...layout,
        security: [...(layout.security ?? []), { ...p, kind: brush }],
      };
    if (brush === 'turnstile')
      next = {
        ...layout,
        security: [
          ...(layout.security ?? []),
          { ...p, kind: 'turnstile', dir: 'E' },
        ],
      };
    if (brush === 'mine')
      next = {
        ...layout,
        security: [
          ...(layout.security ?? []),
          { ...p, kind: 'mine', armedOn: 1 },
        ],
      };
    if (brush === 'guard' || brush === 'dog') {
      const frames = starterPatrol(
        p,
        (tile) => inBounds(tile, layout.size) && free(tile)
      );
      if (!frames) {
        setMessage('Leave four connected free tiles for a patrol.');
        return;
      }
      next = {
        ...layout,
        guards: [
          ...layout.guards,
          {
            id: `guard_${layout.guards.length + 1}`,
            range: brush === 'dog' ? 1 : 2,
            frames,
            ...(brush === 'dog' ? { kind: brush } : {}),
          },
        ],
      };
    }
    const check = parseLayout(next);
    if (!check.ok) {
      setMessage(check.message);
      return;
    }
    commit(check.layout);
    if (brush === 'turnstile' || brush === 'mine') {
      setSelected(p);
      setBrush('select');
      setMessage(
        brush === 'mine'
          ? 'Choose the beats that arm this mine.'
          : 'Choose which way players must enter the turnstile.'
      );
    }
  };
  const selectedSecurity =
    selected && layout.security?.find((item) => samePoint(item, selected));
  const laserIndex = selected
    ? layout.lasers.findIndex((l) => samePoint(l, selected))
    : -1;
  const guardIndex = selected
    ? layout.guards.findIndex((g) =>
        g.frames.some((f) => samePoint(f, selected))
      )
    : -1;
  const updateGuard = (frames: GuardFrame[], range: 1 | 2) => {
    if (guardIndex < 0) return;
    const point = selected;
    commit({
      ...layout,
      guards: layout.guards.map((g, i) =>
        i === guardIndex ? { ...g, frames, range } : g
      ),
    });
    setSelected(point);
  };
  const updateLaser = (period: number, onSteps: number[]) => {
    const point = selected;
    commit({
      ...layout,
      lasers: layout.lasers.map((l, i) =>
        i === laserIndex ? { ...l, period, onSteps } : l
      ),
    });
    setSelected(point);
  };
  const saving = async () => {
    if (!validTitle) return;
    setBusy(true);
    try {
      setMessage(await onSave(validTitle, layout));
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Draft could not save.'
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="px-label text-xs text-[#d4a843]">
            Vault architect · {caseLabel}
          </p>
          <h1 className="text-xl">Create your vault</h1>
        </div>
        <span className="text-xs text-[#9cacc1]">One publication / day</span>
      </div>
      <div className="flex gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
          Title
          <input
            type="text"
            aria-label="Vault title"
            aria-invalid={!validTitle}
            aria-describedby="vault-title-help"
            maxLength={VAULT_TITLE_MAX}
            value={title}
            disabled={busy}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Midnight Exchange"
            className="px-inset min-h-[40px] min-w-0 flex-1 px-2"
          />
        </label>
        <button
          type="button"
          disabled={busy || !parsed.ok || !validTitle}
          onClick={() => void saving()}
          className="px-btn px-2 text-xs"
        >
          Save draft
        </button>
      </div>
      <p
        id="vault-title-help"
        className={`text-xs ${validTitle ? 'text-[#9cacc1]' : 'text-[#ffb3a4]'}`}
      >
        {validTitle
          ? `${title.length}/${VAULT_TITLE_MAX} characters`
          : VAULT_TITLE_HELP}
      </p>
      {!testState && (
        <>
          <label className="flex items-center gap-2 text-sm">
            Template
            <select
              className="px-inset min-h-10 flex-1 px-2"
              value=""
              disabled={busy}
              onChange={(event) => {
                if (!event.target.value) return;
                commit(templateLayout(event.target.value));
                setMessage(
                  'Template loaded. Edit it or prove an escape. Undo restores your layout.'
                );
              }}
            >
              <option value="">Choose a starting layout</option>
              {templates.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-4 gap-1 sm:grid-cols-5">
            {toolbar.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={brush === id}
                disabled={busy}
                className={`px-btn min-h-10 px-1 text-xs ${brush === id ? 'px-btn--gold' : ''}`}
                onClick={() => {
                  setBrush(id);
                  clearSelection();
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#a8b8cc]">
            <span>Walls {layout.walls.length}/20</span>
            <span>Vents {layout.vents.length}/3</span>
            <span>Guards {layout.guards.length}/4</span>
            <span>Hazards {layout.lasers.length + layout.guards.length}/8</span>
            <span>
              Security tiles {layout.security?.length ?? 0}/
              {VAULT_LIMITS.security}
            </span>
          </div>
        </>
      )}
      <p
        className="min-h-[30px] text-center text-sm text-[#e5cd91]"
        role="status"
      >
        {message}
      </p>
      <VaultBoard
        floor={floor}
        playerPos={testState?.pos ?? layout.start}
        playerRoute={testState?.route}
        turn={testState?.turn ?? 0}
        hasLoot={testState?.hasLoot ?? false}
        hasBonus={testState?.hasBonus ?? false}
        status={testState?.status ?? 'playing'}
        caughtBy={testState?.caughtBy}
        editorMode={!testState}
        interactive={!busy && !briefing}
        selectedSlot={selected ?? ventStart}
        highlightSlots={
          selected ? [selected] : ventStart ? [ventStart] : undefined
        }
        onCellTap={tap}
      />
      {selected && !testState && (
        <div className="px-panel p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-sm">
              Tile {selected.x + 1}, {selected.y + 1}
            </span>
            <button
              type="button"
              className="px-btn px-2 py-2 text-xs"
              onClick={() => {
                moveFrom.current = selected;
                setMessage(
                  'Tap a free destination to move the selected object.'
                );
              }}
            >
              Move object
            </button>
          </div>
          {selectedSecurity && (
            <p className="text-sm text-[#c7d0de]">
              {securityLabel(selectedSecurity, false)}
            </p>
          )}
          {selectedSecurity?.kind === 'turnstile' && (
            <label className="text-sm">
              Entry direction{' '}
              <select
                className="px-inset p-2"
                value={selectedSecurity.dir}
                onChange={(event) => {
                  const dir = directions.find(
                    (step) => step === event.target.value
                  );
                  if (!dir) return;
                  commit({
                    ...layout,
                    security: (layout.security ?? []).map((tile) =>
                      samePoint(tile, selectedSecurity) &&
                      tile.kind === 'turnstile'
                        ? { ...tile, dir }
                        : tile
                    ),
                  });
                  setSelected(selected);
                }}
              >
                {directions.map((dir) => (
                  <option key={dir}>{dir}</option>
                ))}
              </select>
            </label>
          )}
          {selectedSecurity?.kind === 'mine' && (
            <label className="text-sm">
              Armed on{' '}
              <select
                className="px-inset p-2"
                value={selectedSecurity.armedOn}
                onChange={(event) => {
                  const armedOn = event.target.value === '0' ? 0 : 1;
                  commit({
                    ...layout,
                    security: (layout.security ?? []).map((tile) =>
                      tile.kind === 'mine' && samePoint(tile, selectedSecurity)
                        ? { ...tile, armedOn }
                        : tile
                    ),
                  });
                  setSelected(selected);
                }}
              >
                <option value="0">Even turns</option>
                <option value="1">Odd turns</option>
              </select>
            </label>
          )}
          {laserIndex >= 0 &&
            (() => {
              const laser = layout.lasers[laserIndex]!;
              return (
                <>
                  <label className="text-sm">
                    Laser cycle{' '}
                    <select
                      aria-label="Laser period"
                      value={laser.period}
                      onChange={(e) => updateLaser(Number(e.target.value), [0])}
                      className="px-inset p-2"
                    >
                      {[2, 3, 4, 5, 6].map((n) => (
                        <option key={n} value={n}>
                          {n} beats
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="flex flex-wrap gap-1">
                    {Array.from({ length: laser.period }, (_, beat) => (
                      <button
                        key={beat}
                        type="button"
                        className={`px-btn px-2 py-2 text-xs ${laser.onSteps.includes(beat) ? 'px-btn--gold' : ''}`}
                        onClick={() => {
                          const steps = laser.onSteps.includes(beat)
                            ? laser.onSteps.filter((n) => n !== beat)
                            : [...laser.onSteps, beat];
                          if (steps.length) updateLaser(laser.period, steps);
                        }}
                      >
                        Beat {beat + 1}{' '}
                        {laser.onSteps.includes(beat) ? 'ON' : 'off'}
                      </button>
                    ))}
                  </div>
                </>
              );
            })()}
          {guardIndex >= 0 &&
            (() => {
              const guard = layout.guards[guardIndex]!;
              return (
                <>
                  {guard.kind === 'dog' ? (
                    <p className="text-sm text-[#dfcafa]">
                      Police dog: it catches the thief only when they end the
                      turn on the same tile.
                    </p>
                  ) : (
                    <label className="text-sm">
                      Guard vision{' '}
                      <select
                        aria-label="Guard range"
                        value={guard.range}
                        onChange={(e) =>
                          updateGuard(
                            guard.frames,
                            e.target.value === '1' ? 1 : 2
                          )
                        }
                        className="px-inset p-2"
                      >
                        <option value="1">1 tile</option>
                        <option value="2">2 tiles</option>
                      </select>
                    </label>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="px-btn px-2 py-2 text-xs"
                      onClick={() => {
                        updateGuard([guard.frames[0]!], guard.range);
                        setPatrol(guardIndex);
                        setMessage(
                          'Tap adjacent tiles to record a loop. Set each frame direction below.'
                        );
                      }}
                    >
                      Record patrol
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {guard.frames.map((frame, i) => (
                      <label key={i} className="text-xs">
                        {i + 1}: {frame.x + 1},{frame.y + 1}
                        <select
                          aria-label={`Patrol frame ${i + 1} direction`}
                          value={frame.dir}
                          className="px-inset w-full p-1"
                          onChange={(e) => {
                            const dir = directions.find(
                              (d) => d === e.target.value
                            );
                            if (dir)
                              updateGuard(
                                guard.frames.map((f, j) =>
                                  j === i ? { ...f, dir } : f
                                ),
                                guard.range
                              );
                          }}
                        >
                          {directions.map((dir) => (
                            <option key={dir}>{dir}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                  {patrol !== null && (
                    <button
                      type="button"
                      className="px-btn py-2 text-xs"
                      onClick={() => {
                        if (
                          new Set(guard.frames.map(({ x, y }) => `${x},${y}`))
                            .size < 3
                        ) {
                          setMessage(
                            'Record at least three different tiles for the patrol.'
                          );
                          return;
                        }
                        if (!parseLayout(layout).ok) {
                          setMessage(
                            'Patrol must loop back beside its first tile.'
                          );
                          return;
                        }
                        setPatrol(null);
                        setMessage('Patrol saved.');
                      }}
                    >
                      Finish patrol
                    </button>
                  )}
                </>
              );
            })()}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {!testState ? (
          <>
            <button
              type="button"
              disabled={!history.length || busy}
              className="px-btn flex-1 px-2 py-2 text-xs"
              onClick={() => {
                const previous = history[history.length - 1];
                if (previous) {
                  setLayout(previous);
                  setRedoHistory([...redoHistory, layout]);
                  setHistory(history.slice(0, -1));
                  setProof(null);
                  setConfirmReset(false);
                  clearSelection();
                  setMessage(
                    'Edit undone. Prove the escape again before publishing.'
                  );
                }
              }}
            >
              Undo
            </button>
            <button
              type="button"
              disabled={!redoHistory.length || busy}
              className="px-btn flex-1 px-2 py-2 text-xs"
              onClick={() => {
                const next = redoHistory.at(-1);
                if (!next) return;
                commit(next);
                setRedoHistory(redoHistory.slice(0, -1));
              }}
            >
              Redo
            </button>
            <button
              type="button"
              disabled={busy}
              className="px-btn flex-1 px-2 py-2 text-xs"
              onClick={() => {
                if (confirmReset) {
                  commit(emptyLayout());
                  setConfirmReset(false);
                } else {
                  setConfirmReset(true);
                  setMessage(
                    'Tap Clear again to remove walls and hazards. Undo can restore them.'
                  );
                }
              }}
            >
              Clear{confirmReset ? ' again' : ''}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="px-btn flex-1 px-2 py-2 text-xs"
            onClick={() => setTestState(null)}
          >
            Edit layout
          </button>
        )}
        <button
          type="button"
          disabled={!parsed.ok || busy || patrol !== null || !!ventStart}
          className="px-btn px-btn--teal min-w-28 flex-1 px-2 py-2 text-xs"
          onClick={() => setBriefing(true)}
        >
          {testState
            ? 'Retry playtest'
            : proof
              ? 'Playtest again'
              : 'Prove escape'}
        </button>
      </div>
      {!parsed.ok && <p className="text-sm text-[#fb997f]">{parsed.message}</p>}
      {verified && (
        <p
          className={`text-sm ${verified.ok ? 'text-[#99f6e4]' : 'text-[#fb997f]'}`}
        >
          {verified.ok
            ? `${verified.metrics.difficulty} · PAR ${verified.metrics.par} · Ready for an escape proof`
            : verified.message}
        </p>
      )}
      <button
        type="button"
        disabled={
          !canPublish ||
          !validTitle ||
          !proof ||
          !verified?.ok ||
          busy ||
          !!ventStart ||
          patrol !== null
        }
        className="px-btn px-btn--gold min-h-[46px] text-xs"
        onClick={async () => {
          if (!proof || !validTitle) return;
          setBusy(true);
          try {
            await onPublish(validTitle, layout, proof);
          } catch (error) {
            setMessage(
              error instanceof Error ? error.message : 'Could not publish.'
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Saving…' : 'Publish proven vault'}
      </button>
      <p className="text-center text-xs text-[#9cacc1]">
        {!canPublish
          ? 'Sign in to Reddit to publish, or return tomorrow if you already published.'
          : proof
            ? 'Publishing freezes the layout for 72 hours of raids. Your solution stays private.'
            : 'A manual escape is required. Editing invalidates the recorded proof.'}
      </p>
      {briefing && (
        <MissionBriefing
          action="Start playtest"
          contents={vaultContents(layout)}
          onCancel={() => setBriefing(false)}
          onStart={() => {
            setBriefing(false);
            setTestState(createInitialPlayState(floor));
            setMessage(
              'Play your solution: collect the diamond and reach the exit.'
            );
          }}
        />
      )}
    </section>
  );
};
