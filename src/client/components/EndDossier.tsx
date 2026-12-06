import { useEffect, useMemo, useState } from 'react';
import type { SubscribeResponse } from '../../shared/api';
import { generateDailyHeist } from '../../shared/daily';
import { evaluateDailyObjectives, formatRouteGlyph } from '../../shared/engine';
import type {
  LeaderboardEntry,
  ProgressReward,
  PublicProfile,
} from '../../shared/gamification';
import type {
  DailyHeist,
  DayStats,
  FloorOutcome,
  Grade,
  Point,
  RankTitle,
  TrapPieceKind,
  TrapReport,
} from '../../shared/types';
import { sound } from '../audio';
import { NextCaseCountdown, RunRewardsCard } from './Progression';
import { VaultBoard } from './VaultBoard';

type EndDossierProps = {
  heist: DailyHeist;
  tomorrowDayKey: string;
  outcomes: FloorOutcome[];
  grade: Grade;
  score: number;
  beatPct: number | null;
  streak: number;
  rank: RankTitle;
  cumulativeClears: number;
  escaped: boolean;
  stats: DayStats;
  plantedTomorrow: boolean;
  yourTrapReport: TrapReport | null;
  profile: PublicProfile;
  reward: ProgressReward | null;
  leaderboard: LeaderboardEntry[];
  onOpenProgress: () => void;
  onReplay: () => void;
  onOpenRaidQueue: () => void;
  onOpenBuilder: () => void;
  onShareRoute: (
    glyph: string,
    note: string
  ) => Promise<{ ok: boolean; message: string }>;
  onPlantTrap: (
    floorIndex: 2 | 3,
    slot: Point,
    piece: TrapPieceKind
  ) => Promise<{ ok: boolean; message: string }>;
  onSubscribe: () => Promise<SubscribeResponse>;
};

export const EndDossier = ({
  heist,
  tomorrowDayKey,
  outcomes,
  grade,
  score,
  beatPct,
  streak,
  rank,
  cumulativeClears,
  escaped,
  stats,
  plantedTomorrow,
  yourTrapReport,
  profile,
  reward,
  leaderboard,
  onOpenProgress,
  onReplay,
  onOpenRaidQueue,
  onOpenBuilder,
  onShareRoute,
  onPlantTrap,
  onSubscribe,
}: EndDossierProps) => {
  const tomorrowHeist = useMemo(
    () => generateDailyHeist(tomorrowDayKey),
    [tomorrowDayKey]
  );

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [animatedScore, setAnimatedScore] = useState(() =>
    score <= 0 || prefersReduced ? score : 0
  );
  const displayScore = score <= 0 || prefersReduced ? score : animatedScore;
  const [plantingOpen, setPlantingOpen] = useState(false);
  const [plantFloorIdx, setPlantFloorIdx] = useState<2 | 3>(2);
  const [selectedSlot, setSelectedSlot] = useState<Point | null>(
    tomorrowHeist.floors[1].plantSlots[0] ?? null
  );
  const [piece, setPiece] = useState<TrapPieceKind>('laser_even');
  const [plantMsg, setPlantMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [shareStatus, setShareStatus] = useState<
    'idle' | 'pending' | 'shared' | 'error'
  >('idle');
  const [shareMsg, setShareMsg] = useState<string | null>(null);

  const [subStatus, setSubStatus] = useState<
    'idle' | 'pending' | 'subscribed' | 'error'
  >('idle');
  const [subMsg, setSubMsg] = useState<string | null>(null);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewFloorIdx, setPreviewFloorIdx] = useState<0 | 1 | 2>(() => {
    const lastIdx =
      outcomes.length > 0 ? outcomes[outcomes.length - 1]!.floorIndex - 1 : 0;
    return (lastIdx === 0 || lastIdx === 1 || lastIdx === 2 ? lastIdx : 0) as
      | 0
      | 1
      | 2;
  });
  const [previewGhost, setPreviewGhost] = useState(true);

  useEffect(() => {
    sound.playStamp(grade);
    if (score <= 0 || prefersReduced) {
      return;
    }
    let frameId = 0;
    const start = performance.now();
    const duration = 420;
    const tick = (now: number) => {
      const pct = Math.min(1, (now - start) / duration);
      setAnimatedScore(Math.round(score * pct));
      if (pct < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [score, grade, prefersReduced]);

  const isEscaped =
    escaped && outcomes.length > 0 && outcomes[outcomes.length - 1]!.cleared;
  const caughtOutcome = outcomes.find((o) => !o.cleared);
  const clearedFloors = outcomes.filter((o) => o.cleared);
  const totalMoves = clearedFloors.reduce((s, o) => s + o.moves, 0);
  const totalPar = clearedFloors.reduce((s, o) => s + o.par, 0);
  const totalHeat = clearedFloors.reduce((s, o) => s + o.heatAdded, 0);

  const hasEnoughCrowdData = stats.totalRuns >= 5;
  const ventPct = hasEnoughCrowdData
    ? Math.round((stats.ventUsers / stats.totalRuns) * 100)
    : null;

  const objectives = useMemo(
    () => evaluateDailyObjectives(outcomes),
    [outcomes]
  );
  const glyph = formatRouteGlyph(heist.caseNumber, outcomes, grade);

  const plantTargetFloor = tomorrowHeist.floors[plantFloorIdx - 1]!;
  const previewFloor = heist.floors[previewFloorIdx];

  const handlePlantSubmit = async () => {
    if (!selectedSlot) return;
    setBusy(true);
    setPlantMsg(null);
    const res = await onPlantTrap(plantFloorIdx, selectedSlot, piece);
    setBusy(false);
    if (res.ok) {
      sound.playLatch();
    }
    setPlantMsg(res.message);
  };

  return (
    <div className="w-full max-w-[380px] mx-auto px-3 py-3 flex flex-col gap-3">
      {/* Main Dossier Card */}
      <div className="rounded-lg border-2 border-[#D4A843]/75 bg-[#0D2034] p-3.5 shadow-xl">
        <div className="flex items-start justify-between gap-2 border-b border-[#F5EBD6]/15 pb-3">
          <div className="min-w-0">
            <p className="text-xs font-mono tracking-wider text-[#D4A843] truncate">
              CASE #{String(heist.caseNumber).padStart(3, '0')} · {heist.codename}
            </p>
            <h2
              className={`text-xl font-black tracking-wide mt-0.5 ${
                isEscaped ? 'text-[#4ADE80]' : 'text-[#E85D3F]'
              }`}
            >
              {isEscaped ? 'ESCAPED' : 'CAUGHT'}
            </h2>
            <div className="flex flex-wrap items-center gap-2 mt-1 text-xs font-mono text-[#F5EBD6]/75">
              <span className="text-[#D4A843] font-semibold">
                {rank} ({cumulativeClears} clears)
              </span>
              {streak > 0 && (
                <span className="text-[#FB923C] font-semibold">
                  🔥 {streak}d streak
                </span>
              )}
            </div>
          </div>

          <div className="animate-stamp-slam flex flex-col items-center justify-center w-14 h-14 shrink-0 rounded-md border-2 border-[#D4A843] bg-[#091828] shadow-md">
            <span className="text-[10px] font-mono text-[#F5EBD6]/70">
              GRADE
            </span>
            <span className="text-2xl font-black text-[#D4A843] leading-none">
              {grade}
            </span>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-4 gap-2 my-3 text-center">
          <div className="rounded bg-[#091828]/80 p-2">
            <div className="text-xs font-mono text-[#F5EBD6]/65">SCORE</div>
            <div className="text-sm font-bold text-[#F5EBD6]">
              {displayScore}
            </div>
          </div>
          <div className="rounded bg-[#091828]/80 p-2">
            <div className="text-xs font-mono text-[#F5EBD6]/65">MOVES</div>
            <div className="text-sm font-bold text-[#F5EBD6]">
              {clearedFloors.length > 0
                ? `${totalMoves}/${totalPar}`
                : `${caughtOutcome?.moves ?? 0}/${heist.floors[0].par}`}
            </div>
          </div>
          <div className="rounded bg-[#091828]/80 p-2">
            <div className="text-xs font-mono text-[#F5EBD6]/65">HEAT</div>
            <div className="text-sm font-bold text-[#E85D3F]">{totalHeat}</div>
          </div>
          <div className="rounded bg-[#091828]/80 p-2">
            <div className="text-xs font-mono text-[#F5EBD6]/65">STREAK</div>
            <div className="text-sm font-bold text-[#2AA198]">{streak}d</div>
          </div>
        </div>

        {/* 3 Daily Objective Stamps (Dossier Only) */}
        <div className="grid grid-cols-3 gap-1.5 mb-3">
          {objectives.map((obj) => (
            <div
              key={obj.id}
              className={`rounded border px-2 py-1.5 text-center text-xs font-mono leading-tight ${
                obj.achieved
                  ? 'border-[#4ADE80]/60 bg-[#133224] text-[#4ADE80] font-semibold'
                  : 'border-[#F5EBD6]/15 bg-[#091828]/60 text-[#F5EBD6]/55'
              }`}
            >
              <div>{obj.achieved ? '✓ STAMP' : '○'}</div>
              <div className="mt-0.5 text-[11px]">{obj.label.split(' (')[0]}</div>
            </div>
          ))}
        </div>

        {/* Real Crowd Telemetry (No Fake Counts) */}
        <div className="rounded bg-[#091828]/60 border border-[#F5EBD6]/10 px-3 py-2 text-xs text-[#F5EBD6]/90 space-y-1">
          {hasEnoughCrowdData ? (
            <>
              {isEscaped && beatPct !== null ? (
                <div>
                  Your score beat{' '}
                  <span className="font-bold text-[#D4A843]">{beatPct}%</span>{' '}
                  of thieves today.
                </div>
              ) : !isEscaped ? (
                <div>
                  Apprehended on{' '}
                  <span className="font-bold text-[#E85D3F]">
                    Floor {caughtOutcome?.floorIndex ?? 1}
                  </span>{' '}
                  — retry the vault or inspect the Ghost route.
                </div>
              ) : null}
              <div className="text-xs font-mono text-[#F5EBD6]/70">
                {stats.topHotspot
                  ? `${stats.topHotspotPct}% tripped at (${stats.topHotspot.x + 1}, ${stats.topHotspot.y + 1}) · `
                  : ''}
                {ventPct !== null ? `${ventPct}% took a vent · ` : ''}
                {stats.totalClears}/{stats.totalRuns} escapes
              </div>
            </>
          ) : (
            <div>
              You’re one of the first thieves on today’s case ({stats.totalRuns}{' '}
              {stats.totalRuns === 1 ? 'run' : 'runs'} logged).
            </div>
          )}

          {yourTrapReport && (
            <div className="text-xs font-mono text-[#2AA198] pt-0.5">
              Your Floor {yourTrapReport.floorIndex} trap caught{' '}
              {yourTrapReport.catches}/{yourTrapReport.attempts} thieves!
            </div>
          )}
        </div>

        {/* Route Glyph */}
        <div className="mt-3 rounded bg-[#091828] px-2.5 py-2 font-mono text-xs text-[#2AA198] border border-[#2AA198]/30 break-all">
          {glyph}
        </div>

        {/* Primary & Secondary Actions (min-h 44px touch targets) */}
        <div className="mt-3 flex flex-col gap-2">
          <button
            type="button"
            onClick={onOpenRaidQueue}
            className="w-full min-h-[44px] py-2.5 rounded-md bg-[#D4A843] hover:bg-[#E2B957] text-[#091828] font-bold text-xs tracking-wider uppercase cursor-pointer transition"
          >
            Raid 3 Curated Vaults
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setPlantingOpen((v) => !v);
                setPreviewOpen(false);
              }}
              className="min-h-[44px] py-2 px-2 rounded-md border border-[#2AA198]/70 bg-[#2AA198]/15 hover:bg-[#2AA198]/25 text-[#2AA198] font-semibold text-xs cursor-pointer transition"
            >
              {plantedTomorrow ? 'Update Trap' : 'Plant Trap'}
            </button>
            <button
              type="button"
              disabled={shareStatus === 'pending'}
              onClick={async () => {
                setShareStatus('pending');
                setShareMsg(null);
                const achievedTags = objectives
                  .filter((o) => o.achieved)
                  .map((o) => o.label.split(' (')[0]);
                const note = !isEscaped
                  ? `Caught on Floor ${caughtOutcome?.floorIndex ?? 1}.`
                  : achievedTags.length > 0
                    ? `Stamps: ${achievedTags.join(', ')}.`
                    : 'Zero-vent clean run.';
                const res = await onShareRoute(glyph, note);
                setShareStatus(res.ok ? 'shared' : 'error');
                setShareMsg(res.message);
              }}
              className="min-h-[44px] py-2 px-2 rounded-md border border-[#F5EBD6]/35 bg-[#091828] hover:bg-[#17324D] disabled:opacity-55 text-[#F5EBD6] font-semibold text-xs cursor-pointer transition"
            >
              {shareStatus === 'pending'
                ? 'Sharing...'
                : shareStatus === 'shared'
                  ? 'Shared!'
                  : shareStatus === 'error'
                    ? 'Retry Share'
                    : 'Share Route'}
            </button>
          </div>

          {shareMsg && (
            <p
              className={`text-xs font-mono text-center ${
                shareStatus === 'error' ? 'text-[#E85D3F]' : 'text-[#4ADE80]'
              }`}
            >
              {shareMsg}
            </p>
          )}

          {/* Optional Floor & Ghost Preview + Manual Subscribe */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setPreviewOpen((v) => !v);
                setPlantingOpen(false);
              }}
              className="min-h-[44px] py-2 px-2 rounded border border-[#D4A843]/45 bg-[#091828] hover:bg-[#17324D] text-[#D4A843] text-xs font-mono cursor-pointer transition"
            >
              {previewOpen ? 'Hide Ghost' : 'Inspect Ghost'}
            </button>
            <button
              type="button"
              disabled={subStatus === 'pending' || subStatus === 'subscribed'}
              onClick={async () => {
                setSubStatus('pending');
                setSubMsg(null);
                const res = await onSubscribe();
                setSubStatus(res.ok ? 'subscribed' : 'error');
                setSubMsg(res.message);
              }}
              className="min-h-[44px] py-2 px-2 rounded border border-[#F5EBD6]/25 bg-[#091828] hover:bg-[#17324D] disabled:opacity-65 text-[#F5EBD6]/90 text-xs font-mono cursor-pointer transition"
            >
              {subStatus === 'pending'
                ? 'Joining...'
                : subStatus === 'subscribed'
                  ? 'Subscribed ✓'
                  : 'Subscribe Daily'}
            </button>
          </div>

          {subMsg && (
            <p
              className={`text-xs font-mono text-center ${
                subStatus === 'error' ? 'text-[#E85D3F]' : 'text-[#2AA198]'
              }`}
            >
              {subMsg}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs font-mono text-[#F5EBD6]/75">
            <button
              type="button"
              onClick={onOpenBuilder}
              className="min-h-[44px] underline hover:text-[#D4A843] cursor-pointer"
            >
              Build 6×6 Vault
            </button>
            <button
              type="button"
              onClick={onReplay}
              className="min-h-[44px] underline hover:text-[#F5EBD6] cursor-pointer"
            >
              Replay Today
            </button>
            <span className="text-[#F5EBD6]/65">
              <NextCaseCountdown />
            </span>
          </div>
        </div>
      </div>

      {reward ? (
        <RunRewardsCard
          reward={reward}
          profile={profile}
          leaderboard={leaderboard}
          onOpenProgress={onOpenProgress}
        />
      ) : (
        <div className="rounded-lg border border-[#D4A843]/35 bg-[#0D2034] px-3 py-2.5 text-xs font-mono text-[#F5EBD6]/70">
          Banking run rewards…
        </div>
      )}

      {/* Inline Floor & Ghost Preview */}
      {previewOpen && (
        <div className="rounded-lg border border-[#D4A843]/60 bg-[#0D2034] p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex gap-1.5">
              {([0, 1, 2] as const).map((idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setPreviewFloorIdx(idx)}
                  className={`min-h-[36px] px-2.5 py-1 rounded text-xs font-mono cursor-pointer ${
                    previewFloorIdx === idx
                      ? 'bg-[#D4A843] text-[#091828] font-bold'
                      : 'bg-[#091828] text-[#F5EBD6]/75'
                  }`}
                >
                  F{idx + 1}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPreviewGhost((g) => !g)}
              className={`min-h-[36px] px-2.5 py-1 rounded text-xs font-mono border cursor-pointer ${
                previewGhost
                  ? 'border-[#D4A843] bg-[#D4A843]/20 text-[#D4A843] font-bold'
                  : 'border-[#F5EBD6]/25 bg-[#091828] text-[#F5EBD6]/75'
              }`}
            >
              GHOST {previewGhost ? 'ON' : 'OFF'}
            </button>
          </div>
          <div className="text-xs font-mono text-[#F5EBD6]/80 flex items-center justify-between">
            <span>{previewFloor.title}</span>
            <span>Par {previewFloor.par}</span>
          </div>
          <VaultBoard
            floor={previewFloor}
            playerPos={previewFloor.start}
            turn={0}
            hasLoot={false}
            hasBonus={false}
            status="playing"
            showGhost={previewGhost}
            interactive={false}
            onCellTap={() => {}}
          />
        </div>
      )}

      {/* Inline 20-Second Trap Planter (Previewing Tomorrow's Vault) */}
      {plantingOpen && (
        <div className="rounded-lg border border-[#2AA198]/60 bg-[#0D2034] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wider uppercase text-[#2AA198]">
              Trap · {tomorrowDayKey}
            </span>
            <div className="flex gap-1.5">
              {([2, 3] as const).map((idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setPlantFloorIdx(idx);
                    setSelectedSlot(
                      tomorrowHeist.floors[idx - 1]?.plantSlots[0] ?? null
                    );
                    setPlantMsg(null);
                  }}
                  className={`min-h-[36px] px-2.5 py-1 rounded text-xs font-mono cursor-pointer ${
                    plantFloorIdx === idx
                      ? 'bg-[#2AA198] text-[#091828] font-bold'
                      : 'bg-[#091828] text-[#F5EBD6]/75'
                  }`}
                >
                  Floor {idx}
                </button>
              ))}
            </div>
          </div>

          <p className="text-xs text-[#F5EBD6]/80">
            Tap a teal slot on tomorrow’s blueprint, choose a trap, and our
            solver verifies the vault stays fair.
          </p>

          <VaultBoard
            floor={plantTargetFloor}
            playerPos={plantTargetFloor.start}
            turn={0}
            hasLoot={false}
            hasBonus={false}
            status="playing"
            showGhost={false}
            highlightSlots={plantTargetFloor.plantSlots}
            selectedSlot={selectedSlot}
            onCellTap={(p) => {
              if (
                plantTargetFloor.plantSlots.some(
                  (s) => s.x === p.x && s.y === p.y
                )
              ) {
                setSelectedSlot(p);
                setPlantMsg(null);
              }
            }}
          />

          {plantTargetFloor.plantSlots.length === 0 && (
            <p className="text-xs font-mono text-[#E85D3F] text-center">
              No open slots on Floor {plantFloorIdx} tomorrow — try the other
              floor.
            </p>
          )}

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['laser_even', 'Laser Even'],
                ['laser_odd', 'Laser Odd'],
                ['sentry_spin', 'Spin Sentry'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPiece(k)}
                className={`min-h-[40px] py-1.5 rounded text-xs font-mono cursor-pointer border ${
                  piece === k
                    ? 'border-[#D4A843] bg-[#D4A843]/20 text-[#D4A843] font-bold'
                    : 'border-[#F5EBD6]/20 bg-[#091828] text-[#F5EBD6]/80'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={busy || !selectedSlot}
            onClick={handlePlantSubmit}
            className="w-full min-h-[44px] py-2 rounded bg-[#2AA198] hover:bg-[#35B8AE] disabled:opacity-50 text-[#091828] font-bold text-xs uppercase tracking-wider cursor-pointer"
          >
            {busy ? 'Verifying with Solver...' : 'Arm Trap for Tomorrow'}
          </button>

          {plantMsg && (
            <p className="text-xs font-mono text-[#D4A843] text-center">
              {plantMsg}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
