import './index.css';

import { showToast } from '@devvit/web/client';
import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  CompleteRunResponse,
  CreateVaultResponse,
  InitResponse,
  PlantTrapResponse,
  ShareRouteResponse,
  SubscribeResponse,
} from '../shared/api';
import {
  buildHouseRaidVaults,
  generateDailyHeist,
  getUtcDayKey,
  nextUtcDayKey,
} from '../shared/daily';
import {
  computeHeistScore,
  createInitialPlayState,
  stepFloor,
  type PlayState,
} from '../shared/engine';
import type {
  DailyHeist,
  FloorConfig,
  FloorOutcome,
  Grade,
  Point,
  RaidVault,
  TrapPieceKind,
} from '../shared/types';
import { sound } from './audio';
import { EndDossier } from './components/EndDossier';
import { VaultBoard } from './components/VaultBoard';
import { VaultBuilder } from './components/VaultBuilder';

type ScreenMode = 'play' | 'dossier' | 'raid' | 'builder';

function fallbackInit(): InitResponse {
  const dayKey = getUtcDayKey();
  const tomorrowDayKey = nextUtcDayKey(dayKey);
  const heist = generateDailyHeist(dayKey);
  return {
    type: 'init',
    postId: 'local',
    username: 'Thief',
    tomorrowDayKey,
    heist,
    stats: {
      dayKey,
      totalRuns: 24,
      totalClears: 15,
      floor1Clears: 21,
      ventUsers: 9,
      bonusCollectors: 7,
      avgMoves: 19,
      topHotspot: { x: 2, y: 2 },
      topHotspotPct: 36,
      isSeededBaseline: true,
    },
    raidQueue: buildHouseRaidVaults().slice(0, 3),
    streak: 0,
    plantedTomorrow: false,
  };
}

export const App = () => {
  const [initData, setInitData] = useState<InitResponse>(() => fallbackInit());
  const [screen, setScreen] = useState<ScreenMode>('play');
  const [floorIdx, setFloorIdx] = useState<0 | 1 | 2>(0);
  const [playState, setPlayState] = useState<PlayState>(() =>
    createInitialPlayState(initData.heist.floors[0])
  );
  const [outcomes, setOutcomes] = useState<FloorOutcome[]>([]);
  const [heistCompleted, setHeistCompleted] = useState(false);
  const [showGhost, setShowGhost] = useState(false);
  const [muted, setMuted] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [hintDismissed, setHintDismissed] = useState(false);

  // Dossier result summary
  const [dossierSummary, setDossierSummary] = useState<{
    grade: Grade;
    score: number;
    beatPct: number;
    streak: number;
    escaped: boolean;
  }>({ grade: 'B', score: 500, beatPct: 58, streak: 1, escaped: true });

  // Raid Queue state
  const [activeRaid, setActiveRaid] = useState<RaidVault | null>(null);
  const [raidState, setRaidState] = useState<PlayState | null>(null);
  const [raidShowGhost, setRaidShowGhost] = useState(false);
  const [raidAttemptReported, setRaidAttemptReported] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/init')
      .then((r) => (r.ok ? r.json() : null))
      .then((json: unknown) => {
        if (!active || !json || typeof json !== 'object') return;
        if ('type' in json && json.type === 'init') {
          const parsed = json as InitResponse;
          setInitData(parsed);
          setPlayState(createInitialPlayState(parsed.heist.floors[0]));
        }
      })
      .catch(() => {
        // fallback already active
      });
    return () => {
      active = false;
    };
  }, []);

  const heist: DailyHeist = initData.heist;
  const activeFloor: FloorConfig =
    screen === 'raid' && activeRaid
      ? activeRaid.floor
      : heist.floors[floorIdx];

  const currentPlayState =
    screen === 'raid' && raidState ? raidState : playState;

  const triggerShake = () => {
    setShaking(true);
    setTimeout(() => setShaking(false), 300);
  };

  const finishHeist = useCallback(
    async (finalOutcomes: FloorOutcome[]) => {
      const local = computeHeistScore(finalOutcomes, heist.modifier.id);
      const clearedCount = finalOutcomes.filter((o) => o.cleared).length;
      const localEscaped =
        finalOutcomes.length > 0 &&
        finalOutcomes[finalOutcomes.length - 1]!.cleared;
      const localBeatPct =
        clearedCount === 0
          ? 0
          : local.grade === 'S'
            ? 91
            : local.grade === 'A'
              ? 74
              : local.grade === 'B'
                ? 52
                : 28;
      setDossierSummary({
        grade: local.grade,
        score: local.score,
        beatPct: localBeatPct,
        streak: clearedCount > 0 ? Math.max(1, initData.streak) : initData.streak,
        escaped: localEscaped,
      });
      setHeistCompleted(true);
      setScreen('dossier');

      try {
        const res = await fetch('/api/complete-run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dayKey: heist.dayKey,
            outcomes: finalOutcomes,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as CompleteRunResponse;
          setInitData((prev) => ({
            ...prev,
            stats: data.stats,
            streak: data.streak,
          }));
          setDossierSummary({
            grade: data.grade,
            score: data.score,
            beatPct: data.beatPct,
            streak: data.streak,
            escaped: data.escaped ?? localEscaped,
          });
        }
      } catch {
        // local summary already rendered
      }
    },
    [heist.dayKey, heist.modifier.id, initData.streak]
  );

  const reportRaidOutcome = useCallback(
    (vaultId: string, cleared: boolean) => {
      if (raidAttemptReported) return;
      setRaidAttemptReported(true);
      setInitData((prev) => ({
        ...prev,
        raidQueue: prev.raidQueue.map((v) =>
          v.id === vaultId
            ? {
                ...v,
                attempts: v.attempts + 1,
                clears: v.clears + (cleared ? 1 : 0),
              }
            : v
        ),
      }));
      void fetch('/api/raid-result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vaultId, cleared }),
      }).catch(() => {
        // telemetry best-effort
      });
    },
    [raidAttemptReported]
  );

  const handleCellTap = useCallback(
    (target: Point) => {
      if (screen === 'raid' && activeRaid && raidState) {
        if (raidState.status !== 'playing') return;
        const { nextState, event } = stepFloor(
          activeRaid.floor,
          raidState,
          target,
          'standard'
        );
        setRaidState(nextState);
        if (event === 'caught') {
          sound.playCaught();
          triggerShake();
          reportRaidOutcome(activeRaid.id, false);
        } else if (event === 'cleared') {
          sound.playCleared();
          reportRaidOutcome(activeRaid.id, true);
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

      if (screen !== 'play' || playState.status !== 'playing') return;
      const { nextState, event } = stepFloor(
        activeFloor,
        playState,
        target,
        heist.modifier.id
      );
      setPlayState(nextState);
      if (nextState.turn > 0) setHintDismissed(true);

      if (event === 'caught') {
        sound.playCaught();
        triggerShake();
      } else if (event === 'cleared') {
        sound.playCleared();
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
    },
    [
      screen,
      activeRaid,
      raidState,
      playState,
      activeFloor,
      heist.modifier.id,
      reportRaidOutcome,
    ]
  );

  const handleRestartFloor = useCallback(() => {
    if (screen === 'raid' && activeRaid) {
      setRaidState(createInitialPlayState(activeRaid.floor));
      setRaidAttemptReported(false);
      return;
    }
    setPlayState(createInitialPlayState(activeFloor));
  }, [screen, activeRaid, activeFloor]);

  // Keyboard support on desktop
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (screen !== 'play' && !(screen === 'raid' && activeRaid)) return;
      const st = currentPlayState;
      if (e.key === 'r' || e.key === 'R') {
        handleRestartFloor();
        return;
      }
      if (st.status !== 'playing') return;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') dy = -1;
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') dy = 1;
      else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') dx = -1;
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') dx = 1;
      else if (e.key === ' ') {
        e.preventDefault();
        handleCellTap(st.pos);
        return;
      } else {
        return;
      }
      e.preventDefault();
      handleCellTap({ x: st.pos.x + dx, y: st.pos.y + dy });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, activeRaid, currentPlayState, handleCellTap, handleRestartFloor]);

  const buildCurrentOutcome = (): FloorOutcome => ({
    floorIndex: activeFloor.floorIndex,
    cleared: playState.status === 'cleared',
    moves: playState.turn,
    par: activeFloor.par,
    gotBonus: playState.hasBonus,
    heatAdded: playState.heat,
    usedVent: playState.usedVent,
    caughtAt: playState.status === 'caught' ? playState.pos : null,
    route: playState.route,
  });

  const handleAdvanceFloor = () => {
    const updated = [...outcomes, buildCurrentOutcome()];
    setOutcomes(updated);
    if (floorIdx < 2) {
      const nextIdx = (floorIdx + 1) as 1 | 2;
      setFloorIdx(nextIdx);
      setPlayState(createInitialPlayState(heist.floors[nextIdx]));
    } else {
      void finishHeist(updated);
    }
  };

  const handleCashOut = () => {
    const updated = [...outcomes, buildCurrentOutcome()];
    setOutcomes(updated);
    void finishHeist(updated);
  };

  const handleReplayAll = () => {
    setOutcomes([]);
    setHeistCompleted(false);
    setFloorIdx(0);
    setHintDismissed(false);
    setPlayState(createInitialPlayState(heist.floors[0]));
    setScreen('play');
  };

  const handleShareRoute = async (
    glyph: string,
    note: string
  ): Promise<{ ok: boolean; message: string }> => {
    try {
      await navigator.clipboard.writeText(glyph);
    } catch {
      // clipboard optional
    }
    try {
      const res = await fetch('/api/share-route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ glyph, note }),
      });
      const data = (await res.json()) as ShareRouteResponse;
      showToast(data.message);
      return { ok: res.ok && data.ok, message: data.message };
    } catch {
      const msg = 'Could not reach server; glyph copied to clipboard.';
      showToast(msg);
      return { ok: false, message: msg };
    }
  };

  const handleSubscribe = async (): Promise<SubscribeResponse> => {
    try {
      const res = await fetch('/api/subscribe', {
        method: 'POST',
      });
      const data = (await res.json()) as SubscribeResponse;
      showToast(data.message);
      return data;
    } catch {
      const msg = 'Could not reach server to subscribe.';
      showToast(msg);
      return { ok: false, message: msg };
    }
  };

  const handlePlantTrap = async (
    fIdx: 2 | 3,
    slot: Point,
    piece: TrapPieceKind
  ) => {
    try {
      const res = await fetch('/api/plant-trap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          floorIndex: fIdx,
          slot,
          piece,
          targetDayKey: initData.tomorrowDayKey,
        }),
      });
      const data = (await res.json()) as PlantTrapResponse;
      if (data.ok) {
        setInitData((prev) => ({ ...prev, plantedTomorrow: true }));
      }
      return { ok: data.ok, message: data.message };
    } catch {
      return { ok: false, message: 'Could not reach server.' };
    }
  };

  const handlePublishVault = async (
    titlePreset: string,
    floor: FloorConfig
  ) => {
    try {
      const res = await fetch('/api/create-vault', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ titlePreset, floor }),
      });
      const data = (await res.json()) as CreateVaultResponse;
      if (data.ok && data.vault) {
        setInitData((prev) => ({
          ...prev,
          raidQueue: [data.vault!, ...prev.raidQueue].slice(0, 3),
        }));
      }
      return { ok: data.ok, message: data.message };
    } catch {
      return { ok: false, message: 'Failed to publish vault.' };
    }
  };

  const cumulativeHeat =
    outcomes.reduce((s, o) => s + o.heatAdded, 0) + playState.heat;

  return (
    <div className="blueprint-paper min-h-screen w-full text-[#F5EBD6] flex flex-col">
      {/* Compact Header */}
      <header className="w-full max-w-[380px] mx-auto px-3 pt-2.5 pb-1 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-black tracking-widest text-[#D4A843]">
              VAULTLINE
            </span>
            <span className="text-[10px] font-mono text-[#F5EBD6]/60">
              #{String(heist.caseNumber).padStart(3, '0')}
            </span>
          </div>
          <div className="text-[10px] font-mono text-[#2AA198]">
            {screen === 'raid' && activeRaid
              ? `RAID · ${activeRaid.titlePreset}`
              : `${heist.codename} · ${heist.modifier.label}`}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (screen === 'raid') {
                setActiveRaid(null);
                setRaidState(null);
                setScreen(heistCompleted ? 'dossier' : 'play');
              } else {
                setActiveRaid(null);
                setRaidState(null);
                setScreen('raid');
              }
            }}
            className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${
              screen === 'raid'
                ? 'border-[#D4A843] bg-[#D4A843]/20 text-[#D4A843] font-bold'
                : 'border-[#D4A843]/40 bg-[#091828]/80 text-[#D4A843]'
            }`}
            title={screen === 'raid' ? 'Return to Daily Heist' : 'Open Raid Queue'}
          >
            {screen === 'raid' ? 'DAILY' : 'RAID'}
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !muted;
              sound.muted = next;
              setMuted(next);
            }}
            className="px-2 py-1 rounded border border-[#F5EBD6]/20 bg-[#091828]/80 text-[11px] font-mono cursor-pointer"
            title={muted ? 'Unmute audio' : 'Mute audio'}
          >
            {muted ? 'MUTE' : 'SFX'}
          </button>
          {(screen === 'play' || (screen === 'raid' && activeRaid)) && (
            <button
              type="button"
              onClick={handleRestartFloor}
              className="px-2 py-1 rounded border border-[#F5EBD6]/20 bg-[#091828]/80 text-[11px] font-mono cursor-pointer"
              title="Restart floor"
            >
              ↺
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col justify-start">
        {screen === 'play' && (
          <div
            className={`w-full max-w-[380px] mx-auto px-3 py-1 flex flex-col gap-2 ${
              shaking ? 'animate-shake' : ''
            }`}
          >
            {/* Floor HUD */}
            <div className="flex items-center justify-between rounded-md bg-[#091828]/85 border border-[#F5EBD6]/15 px-3 py-1.5 text-xs font-mono">
              <span>
                FLOOR <strong className="text-[#D4A843]">{floorIdx + 1}/3</strong>
              </span>
              <span>
                MOVES{' '}
                <strong className="text-[#F5EBD6]">{playState.turn}</strong>
                <span className="text-[#F5EBD6]/55">/{activeFloor.par}</span>
              </span>
              {(floorIdx > 0 || cumulativeHeat > 0) && (
                <span>
                  HEAT{' '}
                  <strong className="text-[#E85D3F]">{cumulativeHeat}</strong>
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowGhost((g) => !g)}
                className={`px-1.5 py-0.5 rounded text-[10px] border cursor-pointer ${
                  showGhost
                    ? 'border-[#D4A843] text-[#D4A843]'
                    : 'border-[#F5EBD6]/20 text-[#F5EBD6]/60'
                }`}
              >
                GHOST
              </button>
            </div>

            {/* 1-Line Contextual Hint */}
            <div className="min-h-[28px] text-center text-[11px] text-[#F5EBD6]/85 px-1">
              {playState.status === 'playing' &&
                floorIdx === 0 &&
                !hintDismissed &&
                'Tap an adjacent tile to step, or tap self to wait 1 turn. Dodge rotating guard cones & grab the Diamond.'}
              {playState.status === 'playing' &&
                (floorIdx > 0 || hintDismissed) &&
                (playState.hasLoot
                  ? 'Diamond secured — slip into the green EXIT.'
                  : activeFloor.hint)}
            </div>

            {/* 6x6 Blueprint Board */}
            <VaultBoard
              floor={activeFloor}
              playerPos={playState.pos}
              turn={playState.turn}
              hasLoot={playState.hasLoot}
              hasBonus={playState.hasBonus}
              status={playState.status}
              showGhost={showGhost}
              onCellTap={handleCellTap}
            />

            {/* Compact Legend */}
            <div className="flex items-center justify-center gap-3 text-[10px] font-mono text-[#F5EBD6]/60">
              <span>Tap tile = Step</span>
              <span>·</span>
              <span>Tap self = Wait 1</span>
              <span>·</span>
              <span className="text-[#2AA198]">Teal = Vent (+Heat)</span>
            </div>

            {/* Caught Overlay Banner */}
            {playState.status === 'caught' && (
              <div className="rounded-md border border-[#E85D3F] bg-[#2D1114]/95 p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#E85D3F] uppercase">
                    {playState.caughtBy === 'laser'
                      ? 'Tripped Security Laser'
                      : 'Spotted by Guard'}
                  </div>
                  <div className="text-[11px] text-[#F5EBD6]/75">
                    Retry this floor or file your dossier.
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleCashOut}
                    className="px-2.5 py-1.5 rounded border border-[#F5EBD6]/35 bg-[#091828] text-[#F5EBD6] font-semibold text-xs cursor-pointer"
                  >
                    File Dossier
                  </button>
                  <button
                    type="button"
                    onClick={handleRestartFloor}
                    className="px-3 py-1.5 rounded bg-[#E85D3F] text-[#091828] font-bold text-xs uppercase cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              </div>
            )}

            {/* Cleared Overlay Banner */}
            {playState.status === 'cleared' && (
              <div className="rounded-md border border-[#4ADE80] bg-[#0F2C22]/95 p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-[#4ADE80] uppercase">
                      Floor {floorIdx + 1} Cleared!
                    </div>
                    <div className="text-[11px] font-mono text-[#F5EBD6]/80">
                      {playState.turn} moves (Par {activeFloor.par})
                      {playState.hasBonus ? ' · +Bonus Ruby' : ''}
                    </div>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleAdvanceFloor}
                    className="flex-1 py-2 rounded bg-[#D4A843] hover:bg-[#E2B957] text-[#091828] font-bold text-xs uppercase tracking-wider cursor-pointer"
                  >
                    {floorIdx < 2
                      ? `Push to Floor ${floorIdx + 2} →`
                      : 'Open Final Dossier'}
                  </button>
                  {floorIdx < 2 && (
                    <button
                      type="button"
                      onClick={handleCashOut}
                      className="px-3 py-2 rounded border border-[#F5EBD6]/35 bg-[#091828] text-xs font-semibold cursor-pointer"
                    >
                      Cash Out
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {screen === 'dossier' && (
          <EndDossier
            heist={heist}
            tomorrowDayKey={initData.tomorrowDayKey}
            outcomes={outcomes}
            grade={dossierSummary.grade}
            score={dossierSummary.score}
            beatPct={dossierSummary.beatPct}
            streak={dossierSummary.streak}
            escaped={dossierSummary.escaped}
            stats={initData.stats}
            plantedTomorrow={initData.plantedTomorrow}
            onReplay={handleReplayAll}
            onOpenRaidQueue={() => {
              setActiveRaid(null);
              setRaidState(null);
              setRaidAttemptReported(false);
              setScreen('raid');
            }}
            onOpenBuilder={() => setScreen('builder')}
            onShareRoute={handleShareRoute}
            onPlantTrap={handlePlantTrap}
            onSubscribe={handleSubscribe}
          />
        )}

        {screen === 'raid' && (
          <div className="w-full max-w-[380px] mx-auto px-3 py-2 flex flex-col gap-2.5">
            {!activeRaid ? (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-mono tracking-widest text-[#D4A843] uppercase">
                      Curated Queue
                    </p>
                    <h2 className="text-base font-bold">Raid 3 Vaults</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setScreen(heistCompleted ? 'dossier' : 'play')
                    }
                    className="px-2.5 py-1 rounded border border-[#F5EBD6]/25 text-xs font-mono cursor-pointer"
                  >
                    Back
                  </button>
                </div>

                <div className="flex flex-col gap-2">
                  {initData.raidQueue.map((vault) => (
                    <div
                      key={vault.id}
                      className="rounded-lg border border-[#D4A843]/40 bg-[#0D2034] p-3 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-bold text-[#F5EBD6]">
                            {vault.titlePreset}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase border ${
                              vault.isHouse
                                ? 'border-[#D4A843]/50 bg-[#D4A843]/15 text-[#D4A843]'
                                : 'border-[#2AA198]/50 bg-[#2AA198]/15 text-[#2AA198]'
                            }`}
                          >
                            {vault.isHouse ? 'HOUSE VAULT' : 'COMMUNITY'}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-[#F5EBD6]/65 mt-0.5">
                          by {vault.author} · Par {vault.floor.par} ·{' '}
                          {Math.round(
                            (vault.clears / Math.max(1, vault.attempts)) * 100
                          )}
                          % clear
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveRaid(vault);
                          setRaidState(createInitialPlayState(vault.floor));
                          setRaidShowGhost(false);
                          setRaidAttemptReported(false);
                        }}
                        className="px-3 py-1.5 rounded bg-[#D4A843] text-[#091828] font-bold text-xs uppercase cursor-pointer shrink-0"
                      >
                        Raid
                      </button>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between rounded-md bg-[#091828]/85 border border-[#F5EBD6]/15 px-3 py-1.5 text-xs font-mono">
                  <span>
                    MOVES{' '}
                    <strong className="text-[#F5EBD6]">
                      {raidState?.turn ?? 0}
                    </strong>
                    <span className="text-[#F5EBD6]/55">
                      /{activeRaid.floor.par}
                    </span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRaidShowGhost((g) => !g)}
                      className={`px-1.5 py-0.5 rounded text-[10px] border cursor-pointer ${
                        raidShowGhost
                          ? 'border-[#D4A843] text-[#D4A843]'
                          : 'border-[#F5EBD6]/20 text-[#F5EBD6]/60'
                      }`}
                    >
                      GHOST
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveRaid(null);
                        setRaidState(null);
                        setRaidAttemptReported(false);
                      }}
                      className="px-2 py-0.5 rounded border border-[#F5EBD6]/25 cursor-pointer"
                    >
                      Queue
                    </button>
                  </div>
                </div>

                <div className="min-h-[20px] text-center text-[11px] text-[#F5EBD6]/80 px-1">
                  {raidState?.hasLoot
                    ? 'Diamond secured — slip into the green EXIT.'
                    : activeRaid.floor.hint}
                </div>

                {raidState && (
                  <VaultBoard
                    floor={activeRaid.floor}
                    playerPos={raidState.pos}
                    turn={raidState.turn}
                    hasLoot={raidState.hasLoot}
                    hasBonus={raidState.hasBonus}
                    status={raidState.status}
                    showGhost={raidShowGhost}
                    onCellTap={handleCellTap}
                  />
                )}

                {raidState?.status === 'caught' && (
                  <div className="rounded border border-[#E85D3F] bg-[#2D1114] p-2.5 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#E85D3F]">
                      Caught in {activeRaid.titlePreset}!
                    </span>
                    <button
                      type="button"
                      onClick={handleRestartFloor}
                      className="px-3 py-1 rounded bg-[#E85D3F] text-[#091828] font-bold text-xs cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {raidState?.status === 'cleared' && (
                  <div className="rounded border border-[#4ADE80] bg-[#0F2C22] p-2.5 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#4ADE80]">
                      Cracked in {raidState.turn} moves!
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveRaid(null);
                        setRaidState(null);
                        setRaidAttemptReported(false);
                      }}
                      className="px-3 py-1 rounded bg-[#4ADE80] text-[#091828] font-bold text-xs cursor-pointer"
                    >
                      Next Vault
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {screen === 'builder' && (
          <VaultBuilder
            onPublish={handlePublishVault}
            onClose={() => setScreen(heistCompleted ? 'dossier' : 'play')}
          />
        )}
      </main>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
