import { useMemo, useState } from 'react';
import { validateCustomVault } from '../../shared/daily';
import {
  createInitialPlayState,
  samePoint,
  stepFloor,
  type PlayState,
} from '../../shared/engine';
import { PRESET_VAULT_TITLES } from '../../shared/motifs';
import type { FloorConfig, GuardSpec, LaserSpec, Point } from '../../shared/types';
import { sound } from '../audio';
import { VaultBoard } from './VaultBoard';

type Brush = 'wall' | 'laser_even' | 'laser_odd' | 'sentry' | 'erase';

type VaultBuilderProps = {
  onPublish: (
    titlePreset: string,
    floor: FloorConfig
  ) => Promise<{ ok: boolean; message: string }>;
  onClose: () => void;
};

export const VaultBuilder = ({ onPublish, onClose }: VaultBuilderProps) => {
  const [titlePreset, setTitlePreset] = useState<string>(PRESET_VAULT_TITLES[0]);
  const [brush, setBrush] = useState<Brush>('wall');
  const [walls, setWalls] = useState<Point[]>([
    { x: 2, y: 1 },
    { x: 2, y: 2 },
    { x: 3, y: 4 },
  ]);
  const [lasers, setLasers] = useState<LaserSpec[]>([
    { x: 2, y: 3, period: 2, onSteps: [0] },
  ]);
  const [guards, setGuards] = useState<GuardSpec[]>([
    {
      id: 'c1',
      range: 1,
      frames: [
        { x: 3, y: 2, dir: 'N' },
        { x: 3, y: 2, dir: 'E' },
        { x: 3, y: 2, dir: 'S' },
        { x: 3, y: 2, dir: 'W' },
      ],
    },
  ]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [testMode, setTestMode] = useState(false);
  const [testState, setTestState] = useState<PlayState | null>(null);
  const [testShowGhost, setTestShowGhost] = useState(false);
  const [creatorCleared, setCreatorCleared] = useState(false);

  const floor: FloorConfig = useMemo(
    () => ({
      floorIndex: 2,
      motifId: 'custom',
      title: titlePreset,
      hint: 'Community-authored vault.',
      size: 6,
      start: { x: 0, y: 5 },
      exit: { x: 5, y: 0 },
      loot: { x: 4, y: 3 },
      bonus: { x: 1, y: 0 },
      walls,
      vents: [{ a: { x: 0, y: 2 }, b: { x: 5, y: 4 } }],
      lasers,
      guards,
      par: 10,
      minMovesWithBonus: null,
      distinctRoutes: 2,
      plantSlots: [],
      houseGhost: [],
    }),
    [titlePreset, walls, lasers, guards]
  );

  const check = useMemo(() => validateCustomVault(floor), [floor]);

  const playableFloor: FloorConfig = useMemo(() => {
    if (check.valid && check.solved) {
      return {
        ...floor,
        par: check.solved.minMoves ?? floor.par,
        minMovesWithBonus: check.solved.minMovesWithBonus,
        distinctRoutes: check.solved.distinctRoutes,
        houseGhost: check.solved.bestRoute,
      };
    }
    return floor;
  }, [floor, check]);

  const handleCellTap = (p: Point) => {
    if (testMode && testState) {
      if (testState.status !== 'playing') return;
      const { nextState, event } = stepFloor(
        playableFloor,
        testState,
        p,
        'standard'
      );
      setTestState(nextState);
      if (event === 'caught') {
        sound.playCaught();
      } else if (event === 'cleared') {
        sound.playCleared();
        setCreatorCleared(true);
      } else if (event === 'loot') {
        sound.playLoot();
      } else if (event === 'bonus') {
        sound.playBonus();
      } else if (event === 'vent') {
        sound.playVent();
      } else if (event === 'wait') {
        sound.playWait();
      } else {
        sound.playStep();
      }
      return;
    }

    if (
      samePoint(p, floor.start) ||
      samePoint(p, floor.exit) ||
      samePoint(p, floor.loot) ||
      (floor.bonus && samePoint(p, floor.bonus)) ||
      floor.vents.some((v) => samePoint(v.a, p) || samePoint(v.b, p))
    ) {
      setStatusMsg('Tile reserved for Start, Exit, Loot, or Vent.');
      return;
    }

    const nextWalls = walls.filter((w) => !samePoint(w, p));
    const nextLasers = lasers.filter((l) => !samePoint(l, p));
    const nextGuards = guards.filter(
      (g) => !(g.frames[0] && samePoint(g.frames[0], p))
    );

    setStatusMsg(null);
    setCreatorCleared(false);

    if (brush === 'erase') {
      setWalls(nextWalls);
      setLasers(nextLasers);
      setGuards(nextGuards);
      return;
    }

    if (brush === 'wall') {
      if (nextWalls.length >= 10) {
        setStatusMsg('Wall cap reached (10/10). Erase a wall first.');
        return;
      }
      setLasers(nextLasers);
      setGuards(nextGuards);
      setWalls([...nextWalls, p]);
    } else if (brush === 'laser_even' || brush === 'laser_odd') {
      if (nextLasers.length + nextGuards.length >= 6) {
        setStatusMsg('Hazard cap reached (6/6). Erase a laser or sentry first.');
        return;
      }
      setWalls(nextWalls);
      setGuards(nextGuards);
      setLasers([
        ...nextLasers,
        {
          x: p.x,
          y: p.y,
          period: 2,
          onSteps: brush === 'laser_even' ? [0] : [1],
        },
      ]);
    } else if (brush === 'sentry') {
      if (nextGuards.length >= 4) {
        setStatusMsg('Guard cap reached (4/4). Erase a sentry first.');
        return;
      }
      if (nextLasers.length + nextGuards.length >= 6) {
        setStatusMsg('Hazard cap reached (6/6). Erase a laser or sentry first.');
        return;
      }
      setWalls(nextWalls);
      setLasers(nextLasers);
      setGuards([
        ...nextGuards,
        {
          id: `g_${p.x}_${p.y}`,
          range: 1 as const,
          frames: [
            { x: p.x, y: p.y, dir: 'N' as const },
            { x: p.x, y: p.y, dir: 'E' as const },
            { x: p.x, y: p.y, dir: 'S' as const },
            { x: p.x, y: p.y, dir: 'W' as const },
          ],
        },
      ]);
    }
  };

  const hazardCount = lasers.length + guards.length;

  return (
    <div className="w-full max-w-[560px] mx-auto px-3 py-3 flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="px-label text-[9px] text-[#D4A843]">
            Vault Architect
          </p>
          <h2 className="px-title text-base font-bold text-[#F5EBD6]">
            Build a Vault
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!check.valid}
            onClick={() => {
              if (testMode) {
                setTestMode(false);
                setTestState(null);
              } else {
                setTestMode(true);
                setTestState(createInitialPlayState(playableFloor));
              }
            }}
            className={`px-btn min-h-[40px] px-2.5 py-1 text-[9px] disabled:opacity-40 ${
              testMode
                ? 'px-btn--teal font-bold'
                : 'px-btn--ghost text-[#D4A843]'
            }`}
          >
            {testMode ? 'Edit Grid' : 'Test Play'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-btn px-btn--ghost min-h-[40px] px-2.5 py-1 text-[9px] text-[#F5EBD6]/85"
          >
            Back
          </button>
        </div>
      </div>

      {/* Preset Title Selector (No free text) */}
      <div className="flex items-center gap-2">
        <label
          htmlFor="vault-title-select"
          className="text-xs font-mono text-[#F5EBD6]/75"
        >
          TITLE
        </label>
        <select
          id="vault-title-select"
          value={titlePreset}
          onChange={(e) => setTitlePreset(e.target.value)}
          disabled={testMode}
          className="px-inset flex-1 min-h-[40px] px-2 py-1.5 text-[11px] text-[#F5EBD6] disabled:opacity-60"
        >
          {PRESET_VAULT_TITLES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      {/* Counter Badges + Brushes OR Test Play HUD */}
      {!testMode ? (
        <>
          <div className="px-panel flex items-center justify-between px-2.5 py-1.5 font-mono text-[9px] text-[#F5EBD6]/80">
            <span>
              Walls <strong className="text-[#F5EBD6]">{walls.length}/10</strong>
            </span>
            <span>
              Hazards{' '}
              <strong className="text-[#E85D3F]">{hazardCount}/6</strong>
            </span>
            <span>
              Guards <strong className="text-[#D4A843]">{guards.length}/4</strong>
            </span>
          </div>

          <div className="grid grid-cols-5 gap-1">
            {(
              [
                ['wall', 'Wall'],
                ['laser_even', 'Laser E'],
                ['laser_odd', 'Laser O'],
                ['sentry', 'Sentry'],
                ['erase', 'Erase'],
              ] as const
            ).map(([b, label]) => (
              <button
                key={b}
                type="button"
                onClick={() => setBrush(b)}
                className={`px-btn min-h-[40px] py-1.5 text-[8px] ${
                  brush === b
                    ? 'px-btn--gold font-bold'
                    : 'px-btn--ghost text-[#F5EBD6]/80'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="px-panel flex items-center justify-between px-3 py-1.5 font-mono text-[9px]">
          <span>
            TEST MOVES{' '}
            <strong className="text-[#F5EBD6]">{testState?.turn ?? 0}</strong>
            <span className="text-[#F5EBD6]/55">/{playableFloor.par}</span>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTestShowGhost((g) => !g)}
              className={`px-btn min-h-[32px] px-2 py-0.5 text-[8px] ${
                testShowGhost
                  ? 'px-btn--gold'
                  : 'px-btn--ghost text-[#F5EBD6]/70'
              }`}
            >
              GHOST
            </button>
            <button
              type="button"
              onClick={() => setTestState(createInitialPlayState(playableFloor))}
              className="px-btn px-btn--ghost min-h-[32px] px-2 py-0.5 text-[8px]"
            >
              ↺ Reset
            </button>
          </div>
        </div>
      )}

      <VaultBoard
        floor={playableFloor}
        playerPos={testMode && testState ? testState.pos : playableFloor.start}
        {...(testMode && testState ? { playerRoute: testState.route, caughtBy: testState.caughtBy } : {})}
        turn={testMode && testState ? testState.turn : 0}
        hasLoot={testMode && testState ? testState.hasLoot : false}
        hasBonus={testMode && testState ? testState.hasBonus : false}
        status={testMode && testState ? testState.status : 'playing'}
        showGhost={testMode ? testShowGhost : false}
        onCellTap={handleCellTap}
      />

      {testMode && testState?.status === 'caught' && (
        <div className="px-panel px-panel--danger flex items-center justify-between px-3 py-2 text-[11px]">
          <span className="font-bold text-[#E85D3F]">
            Caught during Test Play!
          </span>
          <button
            type="button"
            onClick={() => setTestState(createInitialPlayState(playableFloor))}
            className="px-btn px-btn--danger px-2.5 py-1 text-[9px] font-bold"
          >
            Retry
          </button>
        </div>
      )}

      {testMode && testState?.status === 'cleared' && (
        <div className="px-panel px-panel--green flex items-center justify-between px-3 py-2 text-[11px]">
          <span className="font-bold text-[#4ADE80]">
            Cleared in {testState.turn} moves! Ready to publish.
          </span>
          <button
            type="button"
            onClick={() => {
              setTestMode(false);
              setTestState(null);
            }}
            className="px-btn px-btn--green px-2.5 py-1 text-[9px] font-bold"
          >
            Done
          </button>
        </div>
      )}

      {/* Live Solver Check */}
      <div
        className={`border-2 px-3 py-2 font-mono text-[9px] ${
          check.valid
            ? 'border-[#2c7a4b] bg-[#4ADE80]/10 text-[#4ADE80]'
            : 'border-[#a83a2b] bg-[#E85D3F]/10 text-[#E85D3F]'
        }`}
      >
        {check.valid && check.solved
          ? `Solver Verified · Par ${check.solved.minMoves} · ${check.solved.distinctRoutes} routes${creatorCleared ? ' · Creator Cleared' : ''}`
          : check.reason}
      </div>

      <button
        type="button"
        disabled={!check.valid || busy}
        onClick={async () => {
          setBusy(true);
          const res = await onPublish(titlePreset, playableFloor);
          setBusy(false);
          setStatusMsg(res.message);
        }}
        className="px-btn px-btn--gold w-full min-h-[44px] py-2.5 text-[10px] font-bold disabled:opacity-45"
      >
        {busy ? 'Publishing...' : 'Publish to Raid Queue'}
      </button>

      {statusMsg && (
        <p className="text-xs font-mono text-center text-[#2AA198]">
          {statusMsg}
        </p>
      )}
    </div>
  );
};
