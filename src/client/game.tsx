import './index.css';

import { showToast } from '@devvit/web/client';
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  CompleteRunResponse,
  CreateVaultResponse,
  HintSeenResponse,
  InitResponse,
  PlantTrapResponse,
  RaidResultResponse,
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
  getRankForClears,
  stepFloor,
  type PlayState,
} from '../shared/engine';
import {
  applyProgressEvent,
  buildPublicProfile,
  defaultPlayerProfile,
  playerProfileFromPublic,
  type LeaderboardEntry,
  type ProgressReward,
  type ProgressUpdate,
  type PublicProfile,
} from '../shared/gamification';
import type {
  DailyHeist,
  FloorConfig,
  FloorOutcome,
  Grade,
  HintKind,
  HintsSeen,
  Point,
  RaidVault,
  RankTitle,
  TrapPieceKind,
} from '../shared/types';
import { sound, type AudioMode } from './audio';
import { EndDossier } from './components/EndDossier';
import { ProgressionPanel } from './components/Progression';
import { RunIntel } from './components/RunIntel';
import { VaultBoard } from './components/VaultBoard';
import { VaultBuilder } from './components/VaultBuilder';
import { computeBoardTension } from './tension';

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
      totalRuns: 0,
      totalClears: 0,
      floor1Clears: 0,
      ventUsers: 0,
      bonusCollectors: 0,
      avgMoves: 0,
      topHotspot: null,
      topHotspotPct: 0,
    },
    raidQueue: buildHouseRaidVaults().slice(0, 3),
    streak: 0,
    cumulativeClears: 0,
    rank: 'Rookie',
    hintsSeen: { cone: false, laser: false, vent: false },
    plantedTomorrow: false,
    yourTrapReport: null,
    deadliestYesterdayTrap: null,
    profile: buildPublicProfile(defaultPlayerProfile(dayKey), 0),
    leaderboard: [],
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
  const [audioMode, setAudioMode] = useState<AudioMode>(() => sound.mode);
  const [shaking, setShaking] = useState(false);
  const [caughtBannerVisible, setCaughtBannerVisible] = useState(false);
  const [hintsSeen, setHintsSeen] = useState<HintsSeen>({
    cone: false,
    laser: false,
    vent: false,
  });
  const [profile, setProfile] = useState<PublicProfile>(
    () =>
      initData.profile ??
      buildPublicProfile(defaultPlayerProfile(initData.heist.dayKey), 0)
  );
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(
    () => initData.leaderboard ?? []
  );
  const [reward, setReward] = useState<ProgressReward | null>(null);
  const [showProgress, setShowProgress] = useState(false);

  // Dossier result summary
  const [dossierSummary, setDossierSummary] = useState<{
    grade: Grade;
    score: number;
    beatPct: number | null;
    streak: number;
    cumulativeClears: number;
    rank: RankTitle;
    escaped: boolean;
  }>({
    grade: 'B',
    score: 500,
    beatPct: null,
    streak: 0,
    cumulativeClears: 0,
    rank: 'Rookie',
    escaped: true,
  });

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
          setHintsSeen(parsed.hintsSeen);
          setPlayState(createInitialPlayState(parsed.heist.floors[0]));
          if (parsed.profile) setProfile(parsed.profile);
          if (parsed.leaderboard) setLeaderboard(parsed.leaderboard);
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

  const tension = useMemo(
    () => computeBoardTension(activeFloor, currentPlayState),
    [activeFloor, currentPlayState]
  );

  const musicTension =
    screen === 'play' || (screen === 'raid' && activeRaid)
      ? tension.value
      : 0.12;

  useEffect(() => {
    sound.setTension(musicTension);
  }, [musicTension]);

  const previousTensionLabel = useRef(tension.label);
  useEffect(() => {
    if (
      tension.label === 'CRITICAL' &&
      previousTensionLabel.current !== 'CRITICAL'
    ) {
      sound.playAlarm();
    }
    previousTensionLabel.current = tension.label;
  }, [tension.label]);

  const applyProgressUpdate = useCallback(
    (update: ProgressUpdate | undefined) => {
      if (!update) return;
      setProfile(update.profile);
      const result = update.reward;
      if (result.leveledUp) {
        sound.playLevelUp();
      } else if (result.newlyUnlockedAchievements.length > 0) {
        sound.playAchievement();
      } else if (result.newlyCompletedMissions.length > 0) {
        sound.playBonus();
      }
      if (result.newlyUnlockedAchievements.length > 0) {
        showToast(
          `Badge unlocked: ${result.newlyUnlockedAchievements[0]!.label}`
        );
      } else if (result.newlyCompletedMissions.length > 0) {
        showToast(
          `Contract complete: ${result.newlyCompletedMissions[0]!.label}`
        );
      }
    },
    []
  );

  const triggerShake = () => {
    setShaking(true);
    setTimeout(() => setShaking(false), 300);
  };

  const revealCaughtBanner = useCallback(() => {
    setCaughtBannerVisible(false);
    setTimeout(() => setCaughtBannerVisible(true), 350);
  }, []);

  const markHintSeen = useCallback(
    (hint: HintKind) => {
      setHintsSeen((prev) => {
        if (prev[hint]) return prev;
        return { ...prev, [hint]: true };
      });
      void fetch('/api/hint-seen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hint }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((json: unknown) => {
          if (json && typeof json === 'object' && 'hintsSeen' in json) {
            const parsed = json as HintSeenResponse;
            if (parsed.ok) setHintsSeen(parsed.hintsSeen);
          }
        })
        .catch(() => {
          // best-effort Redis persistence
        });
    },
    []
  );

  const finishHeist = useCallback(
    async (finalOutcomes: FloorOutcome[]) => {
      const local = computeHeistScore(finalOutcomes, heist.modifier.id);
      const clearedCount = finalOutcomes.filter((o) => o.cleared).length;
      const localEscaped =
        finalOutcomes.length > 0 &&
        finalOutcomes[finalOutcomes.length - 1]!.cleared;
      const nextClears =
        clearedCount > 0
          ? initData.cumulativeClears + 1
          : initData.cumulativeClears;
      const localStreak =
        clearedCount > 0 ? Math.max(1, initData.streak) : initData.streak;
      setDossierSummary({
        grade: local.grade,
        score: local.score,
        beatPct: null,
        streak: localStreak,
        cumulativeClears: nextClears,
        rank: getRankForClears(nextClears),
        escaped: localEscaped,
      });
      setReward(null);
      setHeistCompleted(true);
      setScreen('dossier');

      const bankLocally = () => {
        const totalMoves = finalOutcomes.reduce(
          (sum, outcome) => sum + outcome.moves,
          0
        );
        const { profile: nextProfile, reward: localReward } =
          applyProgressEvent(playerProfileFromPublic(profile, heist.dayKey), {
            type: 'run',
            dayKey: heist.dayKey,
            outcomes: finalOutcomes,
            grade: local.grade,
            streak: localStreak,
            score: local.score,
            moves: totalMoves,
          });
        setProfile(buildPublicProfile(nextProfile, localStreak));
        setReward({ ...localReward, offline: true });
      };

      try {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 8000);
        try {
          const res = await fetch('/api/complete-run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              dayKey: heist.dayKey,
              outcomes: finalOutcomes,
            }),
            signal: controller.signal,
          });
          if (res.ok) {
            const data = (await res.json()) as CompleteRunResponse;
            setInitData((prev) => ({
              ...prev,
              stats: data.stats,
              streak: data.streak,
              cumulativeClears: data.cumulativeClears,
              rank: data.rank,
            }));
            setDossierSummary({
              grade: data.grade,
              score: data.score,
              beatPct: data.beatPct,
              streak: data.streak,
              cumulativeClears: data.cumulativeClears,
              rank: data.rank,
              escaped: data.escaped ?? localEscaped,
            });
            if (data.profile) setProfile(data.profile);
            if (data.leaderboard) setLeaderboard(data.leaderboard);
            if (data.reward) {
              setReward(data.reward);
              if (data.reward.leveledUp) {
                sound.playLevelUp();
              } else if (data.reward.newlyUnlockedAchievements.length > 0) {
                sound.playAchievement();
              } else if (data.reward.newlyCompletedMissions.length > 0) {
                sound.playBonus();
              }
            } else {
              bankLocally();
            }
          } else {
            bankLocally();
          }
        } finally {
          window.clearTimeout(timeout);
        }
      } catch {
        bankLocally();
      }
    },
    [
      heist.dayKey,
      heist.modifier.id,
      initData.streak,
      initData.cumulativeClears,
      profile,
    ]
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
      })
        .then(async (res) => {
          if (!res.ok) return;
          const data = (await res.json()) as RaidResultResponse;
          applyProgressUpdate(data.progress);
        })
        .catch(() => {
          // telemetry best-effort
        });
    },
    [raidAttemptReported, applyProgressUpdate]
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
          revealCaughtBanner();
          reportRaidOutcome(activeRaid.id, false);
        } else if (event === 'cleared') {
          sound.playCleared();
          reportRaidOutcome(activeRaid.id, true);
        } else if (event === 'loot') {
          sound.playLoot(nextState.heat);
        } else if (event === 'bonus') {
          sound.playBonus(nextState.heat);
        } else if (event === 'vent') {
          sound.playVent(nextState.heat);
        } else if (event === 'wait') {
          sound.playWait(nextState.heat);
        } else {
          sound.playStep(nextState.heat);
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
      if (nextState.turn >= 1) {
        if (activeFloor.guards.length > 0 && !hintsSeen.cone) {
          markHintSeen('cone');
        }
        if (activeFloor.lasers.length > 0 && !hintsSeen.laser) {
          markHintSeen('laser');
        }
        if (activeFloor.vents.length > 0 && !hintsSeen.vent) {
          markHintSeen('vent');
        }
      }

      const activeHeat =
        outcomes.reduce((s, o) => s + o.heatAdded, 0) + nextState.heat;
      if (event === 'caught') {
        sound.playCaught();
        triggerShake();
        revealCaughtBanner();
      } else if (event === 'cleared') {
        sound.playCleared();
      } else if (event === 'loot') {
        sound.playLoot(activeHeat);
      } else if (event === 'bonus') {
        sound.playBonus(activeHeat);
      } else if (event === 'vent') {
        sound.playVent(activeHeat);
      } else if (event === 'wait') {
        sound.playWait(activeHeat);
      } else {
        sound.playStep(activeHeat);
      }

      if (nextState.status === 'playing') {
        const nextTension = computeBoardTension(activeFloor, nextState);
        if (nextTension.safeMoves <= 1 && nextTension.label !== 'CRITICAL') {
          sound.playNearMiss();
        }
      }
    },
    [
      screen,
      activeRaid,
      raidState,
      playState,
      activeFloor,
      heist.modifier.id,
      outcomes,
      hintsSeen,
      markHintSeen,
      revealCaughtBanner,
      reportRaidOutcome,
    ]
  );

  const handleRestartFloor = useCallback(() => {
    setCaughtBannerVisible(false);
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
    waitedTurns: playState.waitedTurns,
    caughtAt: playState.status === 'caught' ? playState.pos : null,
    route: playState.route,
  });

  const handleAdvanceFloor = () => {
    const updated = [...outcomes, buildCurrentOutcome()];
    setOutcomes(updated);
    setCaughtBannerVisible(false);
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
    setCaughtBannerVisible(false);
    setFloorIdx(0);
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
        applyProgressUpdate(data.progress);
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
        applyProgressUpdate(data.progress);
      }
      return { ok: data.ok, message: data.message };
    } catch {
      return { ok: false, message: 'Failed to publish vault.' };
    }
  };

  const cumulativeHeat =
    outcomes.reduce((s, o) => s + o.heatAdded, 0) + playState.heat;

  const firstMovePulse =
    screen === 'play' &&
    floorIdx === 0 &&
    playState.turn === 0 &&
    !hintsSeen.cone
      ? (activeFloor.houseGhost[1] ?? null)
      : null;

  let playHintText = activeFloor.hint;
  if (playState.hasLoot) {
    playHintText = 'Diamond secured — slip into the green EXIT.';
  } else if (floorIdx === 0 && playState.turn === 0 && !hintsSeen.cone) {
    playHintText =
      'Tap the pulsing square to make your first move. Avoid guard stripes.';
  } else if (activeFloor.lasers.length > 0 && !hintsSeen.laser) {
    playHintText =
      'Dashed lasers cycle every beat — watch NEXT before crossing.';
  } else if (activeFloor.vents.length > 0 && !hintsSeen.vent) {
    playHintText =
      'Teal vents warp across walls (+1 Heat), or take the clean detour.';
  }

  return (
    <div className="blueprint-paper min-h-screen w-full text-[#F5EBD6] flex flex-col">
      {/* Compact Header */}
      <header className="w-full max-w-[380px] mx-auto px-3 pt-2.5 pb-1 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-black tracking-widest text-[#D4A843]">
              VAULTLINE
            </span>
            <span className="text-xs font-mono text-[#F5EBD6]/70">
              #{String(heist.caseNumber).padStart(3, '0')}
            </span>
          </div>
          <div className="text-[10px] font-mono leading-tight text-[#2AA198]">
            <div className="truncate">
              {screen === 'raid' && activeRaid
                ? `RAID · ${activeRaid.titlePreset}`
                : heist.codename}
            </div>
            {!(screen === 'raid' && activeRaid) && (
              <div className="truncate text-[#F5EBD6]/50">
                {heist.modifier.label}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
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
            className={`min-h-[40px] px-2.5 py-1 rounded border text-xs font-mono cursor-pointer ${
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
              const next = sound.cycleMode();
              setAudioMode(next);
              if (next !== 'muted') sound.playUi();
            }}
            className="min-h-[40px] px-2.5 py-1 rounded border border-[#F5EBD6]/20 bg-[#091828]/80 text-xs font-mono cursor-pointer"
            title="Cycle audio: full score, SFX only, muted"
            aria-label={`Audio mode: ${audioMode}`}
          >
            {audioMode === 'full' ? '♪ ON' : audioMode === 'sfx' ? '♪ SFX' : 'MUTE'}
          </button>
          {(screen === 'play' || (screen === 'raid' && activeRaid)) && (
            <button
              type="button"
              onClick={handleRestartFloor}
              className="min-h-[40px] min-w-[40px] px-2.5 py-1 rounded border border-[#F5EBD6]/20 bg-[#091828]/80 text-sm font-mono cursor-pointer"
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
            key={`unroll-${floorIdx}-${activeFloor.motifId}`}
            className={`animate-blueprint-unroll w-full max-w-[380px] mx-auto px-3 py-1 flex flex-col gap-2 ${
              shaking ? 'animate-shake' : ''
            }`}
          >
            {/* Floor HUD */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-md bg-[#091828]/85 border border-[#F5EBD6]/15 px-3 py-1.5 text-xs font-mono">
              <span>
                FLOOR <strong className="text-[#D4A843]">{floorIdx + 1}/3</strong>
              </span>
              <span>
                MOVES{' '}
                <strong className="text-[#F5EBD6]">{playState.turn}</strong>
                <span className="text-[#F5EBD6]/60">/{activeFloor.par}</span>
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
                className={`min-h-[32px] px-2 py-0.5 rounded text-xs border cursor-pointer ${
                  showGhost
                    ? 'border-[#D4A843] text-[#D4A843] font-bold'
                    : 'border-[#F5EBD6]/25 text-[#F5EBD6]/75'
                }`}
              >
                GHOST
              </button>
            </div>

            {/* 1-Line Contextual Hint */}
            <div className="min-h-[32px] text-center text-xs text-[#F5EBD6]/90 px-1 flex items-center justify-center">
              {playState.status === 'playing' && playHintText}
            </div>

            {/* 6x6 Blueprint Board */}
            <VaultBoard
              floor={activeFloor}
              playerPos={playState.pos}
              playerRoute={playState.route}
              pulseTile={firstMovePulse}
              turn={playState.turn}
              hasLoot={playState.hasLoot}
              hasBonus={playState.hasBonus}
              status={playState.status}
              caughtBy={playState.caughtBy}
              showGhost={showGhost}
              onCellTap={handleCellTap}
            />

            {/* Compact Legend */}
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-mono text-[#F5EBD6]/70">
              <span>Tap tile = Step</span>
              <span>·</span>
              <span>Tap self = Wait</span>
              <span>·</span>
              <span className="text-[#2AA198]">Teal = Vent (+Heat)</span>
            </div>

            {/* Caught Overlay Banner (after brief 350ms alert beat) */}
            {playState.status === 'caught' && caughtBannerVisible && (
              <div className="rounded-md border border-[#E85D3F] bg-[#2D1114]/95 p-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#E85D3F] uppercase">
                    {playState.caughtBy === 'laser'
                      ? 'Tripped Security Laser'
                      : 'Spotted by Guard'}
                  </div>
                  <div className="text-xs text-[#F5EBD6]/80">
                    Retry this floor or file your dossier.
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleCashOut}
                    className="min-h-[44px] px-3 py-1.5 rounded border border-[#F5EBD6]/35 bg-[#091828] text-[#F5EBD6] font-semibold text-xs cursor-pointer"
                  >
                    File Dossier
                  </button>
                  <button
                    type="button"
                    onClick={handleRestartFloor}
                    className="min-h-[44px] px-3.5 py-1.5 rounded bg-[#E85D3F] text-[#091828] font-bold text-xs uppercase cursor-pointer"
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
                    <div className="text-xs font-mono text-[#F5EBD6]/85">
                      {playState.turn} moves (Par {activeFloor.par})
                      {playState.hasBonus ? ' · +Bonus Ruby' : ''}
                    </div>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleAdvanceFloor}
                    className="flex-1 min-h-[44px] py-2 rounded bg-[#D4A843] hover:bg-[#E2B957] text-[#091828] font-bold text-xs uppercase tracking-wider cursor-pointer"
                  >
                    {floorIdx < 2
                      ? `Push to Floor ${floorIdx + 2} →`
                      : 'Open Final Dossier'}
                  </button>
                  {floorIdx < 2 && (
                    <button
                      type="button"
                      onClick={handleCashOut}
                      className="min-h-[44px] px-3.5 py-2 rounded border border-[#F5EBD6]/35 bg-[#091828] text-xs font-semibold cursor-pointer"
                    >
                      Cash Out
                    </button>
                  )}
                </div>
              </div>
            )}

            {playState.status === 'playing' && (
              <RunIntel
                tension={tension}
                profile={profile}
                onOpenAgent={() => {
                  sound.playUi();
                  setShowProgress(true);
                }}
              />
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
            rank={dossierSummary.rank}
            cumulativeClears={dossierSummary.cumulativeClears}
            escaped={dossierSummary.escaped}
            stats={initData.stats}
            plantedTomorrow={initData.plantedTomorrow}
            yourTrapReport={initData.yourTrapReport}
            profile={profile}
            reward={reward}
            leaderboard={leaderboard}
            onOpenProgress={() => {
              sound.playUi();
              setShowProgress(true);
            }}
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
      {showProgress && (
        <ProgressionPanel
          profile={profile}
          leaderboard={leaderboard}
          onClose={() => setShowProgress(false)}
        />
      )}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
