import { useMemo, useState } from 'react';
import type { SubscribeResponse } from '../../shared/api';
import { generateDailyHeist } from '../../shared/daily';
import { formatRouteGlyph } from '../../shared/engine';
import type {
  DailyHeist,
  DayStats,
  FloorOutcome,
  Grade,
  Point,
  TrapPieceKind,
} from '../../shared/types';
import { sound } from '../audio';
import { VaultBoard } from './VaultBoard';

type EndDossierProps = {
  heist: DailyHeist;
  tomorrowDayKey: string;
  outcomes: FloorOutcome[];
  grade: Grade;
  score: number;
  beatPct: number;
  streak: number;
  escaped: boolean;
  stats: DayStats;
  plantedTomorrow: boolean;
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
  escaped,
  stats,
  plantedTomorrow,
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
    const lastIdx = outcomes.length > 0 ? outcomes[outcomes.length - 1]!.floorIndex - 1 : 0;
    return (lastIdx === 0 || lastIdx === 1 || lastIdx === 2 ? lastIdx : 0) as 0 | 1 | 2;
  });
  const [previewGhost, setPreviewGhost] = useState(true);

  const isEscaped =
    escaped && outcomes.length > 0 && outcomes[outcomes.length - 1]!.cleared;
  const caughtOutcome = outcomes.find((o) => !o.cleared);
  const clearedFloors = outcomes.filter((o) => o.cleared);
  const totalMoves = clearedFloors.reduce((s, o) => s + o.moves, 0);
  const totalPar = clearedFloors.reduce((s, o) => s + o.par, 0);
  const totalHeat = clearedFloors.reduce((s, o) => s + o.heatAdded, 0);
  const ventPct = Math.round(
    (stats.ventUsers / Math.max(1, stats.totalRuns)) * 100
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
      <div className="rounded-lg border-2 border-[#D4A843]/75 bg-[#0D2034] p-4 shadow-xl">
        <div className="flex items-start justify-between border-b border-[#F5EBD6]/15 pb-3">
          <div>
            <p className="text-[11px] font-mono tracking-widest text-[#D4A843]">
              CASE #{String(heist.caseNumber).padStart(3, '0')} · {heist.codename}
            </p>
            <h2
              className={`text-xl font-black tracking-wide mt-0.5 ${
                isEscaped ? 'text-[#4ADE80]' : 'text-[#E85D3F]'
              }`}
            >
              {isEscaped ? 'ESCAPED' : 'CAUGHT'}
            </h2>
          </div>
          <div className="flex flex-col items-center justify-center w-12 h-12 rounded-md border-2 border-[#D4A843] bg-[#091828]">
            <span className="text-[9px] font-mono text-[#F5EBD6]/60">GRADE</span>
            <span className="text-xl font-black text-[#D4A843] leading-none">
              {grade}
            </span>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-4 gap-2 my-3 text-center">
          <div className="rounded bg-[#091828]/80 p-2">
            <div className="text-[10px] font-mono text-[#F5EBD6]/60">SCORE</div>
            <div className="text-sm font-bold text-[#F5EBD6]">{score}</div>
          </div>
          <div className="rounded bg-[#091828]/80 p-2">
            <div className="text-[10px] font-mono text-[#F5EBD6]/60">MOVES</div>
            <div className="text-sm font-bold text-[#F5EBD6]">
              {clearedFloors.length > 0
                ? `${totalMoves}/${totalPar}`
                : `${caughtOutcome?.moves ?? 0}/${heist.floors[0].par}`}
            </div>
          </div>
          <div className="rounded bg-[#091828]/80 p-2">
            <div className="text-[10px] font-mono text-[#F5EBD6]/60">HEAT</div>
            <div className="text-sm font-bold text-[#E85D3F]">{totalHeat}</div>
          </div>
          <div className="rounded bg-[#091828]/80 p-2">
            <div className="text-[10px] font-mono text-[#F5EBD6]/60">STREAK</div>
            <div className="text-sm font-bold text-[#2AA198]">{streak}d</div>
          </div>
        </div>

        {/* Crowd Telemetry */}
        <div className="rounded bg-[#091828]/60 border border-[#F5EBD6]/10 px-3 py-2 text-xs text-[#F5EBD6]/85 space-y-1">
          {isEscaped ? (
            <div>
              Your route beat{' '}
              <span className="font-bold text-[#D4A843]">{beatPct}%</span> of
              thieves today.
            </div>
          ) : (
            <div>
              Apprehended on{' '}
              <span className="font-bold text-[#E85D3F]">
                Floor {caughtOutcome?.floorIndex ?? 1}
              </span>{' '}
              — retry the vault or study the Ghost route.
            </div>
          )}
          <div className="text-[11px] font-mono text-[#F5EBD6]/65">
            {stats.topHotspot
              ? `${stats.topHotspotPct}% tripped at (${stats.topHotspot.x + 1}, ${stats.topHotspot.y + 1}) · `
              : ''}
            {ventPct}% took a vent · {stats.totalClears}/{stats.totalRuns}{' '}
            escapes
            {stats.isSeededBaseline ? ' (includes house baseline)' : ''}
          </div>
        </div>

        {/* Route Glyph */}
        <div className="mt-3 rounded bg-[#091828] px-2.5 py-2 font-mono text-[11px] text-[#2AA198] border border-[#2AA198]/30 break-all">
          {glyph}
        </div>

        {/* Primary & Secondary Actions */}
        <div className="mt-3 flex flex-col gap-2">
          <button
            type="button"
            onClick={onOpenRaidQueue}
            className="w-full py-2.5 rounded-md bg-[#D4A843] hover:bg-[#E2B957] text-[#091828] font-bold text-xs tracking-wider uppercase cursor-pointer transition"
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
              className="py-2 rounded-md border border-[#2AA198]/70 bg-[#2AA198]/15 hover:bg-[#2AA198]/25 text-[#2AA198] font-semibold text-xs cursor-pointer transition"
            >
              {plantedTomorrow ? 'Update Trap' : 'Plant Tomorrow Trap'}
            </button>
            <button
              type="button"
              disabled={shareStatus === 'pending'}
              onClick={async () => {
                setShareStatus('pending');
                setShareMsg(null);
                const note = !isEscaped
                  ? `Caught on Floor ${caughtOutcome?.floorIndex ?? 1}.`
                  : outcomes.some((o) => o.usedVent)
                    ? 'Took the risky vent shortcut.'
                    : 'Zero-vent clean run.';
                const res = await onShareRoute(glyph, note);
                setShareStatus(res.ok ? 'shared' : 'error');
                setShareMsg(res.message);
              }}
              className="py-2 rounded-md border border-[#F5EBD6]/35 bg-[#091828] hover:bg-[#17324D] disabled:opacity-55 text-[#F5EBD6] font-semibold text-xs cursor-pointer transition"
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
              className={`text-[11px] font-mono text-center ${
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
              className="py-1.5 rounded border border-[#D4A843]/45 bg-[#091828] hover:bg-[#17324D] text-[#D4A843] text-[11px] font-mono cursor-pointer transition"
            >
              {previewOpen ? 'Hide Floor Ghost' : 'Inspect Ghost Route'}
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
              className="py-1.5 rounded border border-[#F5EBD6]/25 bg-[#091828] hover:bg-[#17324D] disabled:opacity-65 text-[#F5EBD6]/85 text-[11px] font-mono cursor-pointer transition"
            >
              {subStatus === 'pending'
                ? 'Subscribing...'
                : subStatus === 'subscribed'
                  ? 'Subscribed ✓'
                  : 'Subscribe Daily'}
            </button>
          </div>

          {subMsg && (
            <p
              className={`text-[11px] font-mono text-center ${
                subStatus === 'error' ? 'text-[#E85D3F]' : 'text-[#2AA198]'
              }`}
            >
              {subMsg}
            </p>
          )}

          <div className="flex items-center justify-between pt-1 text-[11px] font-mono text-[#F5EBD6]/65">
            <button
              type="button"
              onClick={onOpenBuilder}
              className="underline hover:text-[#D4A843] cursor-pointer"
            >
              Build a 6×6 Vault
            </button>
            <button
              type="button"
              onClick={onReplay}
              className="underline hover:text-[#F5EBD6] cursor-pointer"
            >
              Replay Today
            </button>
            <span>New vault 14:00 UTC</span>
          </div>
        </div>
      </div>

      {/* Inline Floor & Ghost Preview */}
      {previewOpen && (
        <div className="rounded-lg border border-[#D4A843]/60 bg-[#0D2034] p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex gap-1">
              {([0, 1, 2] as const).map((idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setPreviewFloorIdx(idx)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer ${
                    previewFloorIdx === idx
                      ? 'bg-[#D4A843] text-[#091828] font-bold'
                      : 'bg-[#091828] text-[#F5EBD6]/70'
                  }`}
                >
                  F{idx + 1}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPreviewGhost((g) => !g)}
              className={`px-2 py-0.5 rounded text-[11px] font-mono border cursor-pointer ${
                previewGhost
                  ? 'border-[#D4A843] bg-[#D4A843]/20 text-[#D4A843] font-bold'
                  : 'border-[#F5EBD6]/25 bg-[#091828] text-[#F5EBD6]/70'
              }`}
            >
              GHOST {previewGhost ? 'ON' : 'OFF'}
            </button>
          </div>
          <div className="text-[11px] font-mono text-[#F5EBD6]/75 flex items-center justify-between">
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
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wider uppercase text-[#2AA198]">
              Plant Trap · {tomorrowDayKey}
            </span>
            <div className="flex gap-1">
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
                  className={`px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer ${
                    plantFloorIdx === idx
                      ? 'bg-[#2AA198] text-[#091828] font-bold'
                      : 'bg-[#091828] text-[#F5EBD6]/70'
                  }`}
                >
                  Floor {idx}
                </button>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-[#F5EBD6]/75">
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
            <p className="text-[11px] font-mono text-[#E85D3F] text-center">
              No open slots on Floor {plantFloorIdx} tomorrow — try the other
              floor.
            </p>
          )}

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['laser_even', 'Laser (Even)'],
                ['laser_odd', 'Laser (Odd)'],
                ['sentry_spin', 'Spin Sentry'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPiece(k)}
                className={`py-1.5 rounded text-[11px] font-mono cursor-pointer border ${
                  piece === k
                    ? 'border-[#D4A843] bg-[#D4A843]/20 text-[#D4A843] font-bold'
                    : 'border-[#F5EBD6]/20 bg-[#091828] text-[#F5EBD6]/75'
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
            className="w-full py-2 rounded bg-[#2AA198] hover:bg-[#35B8AE] disabled:opacity-50 text-[#091828] font-bold text-xs uppercase tracking-wider cursor-pointer"
          >
            {busy ? 'Verifying with Solver...' : 'Arm Trap for Tomorrow'}
          </button>

          {plantMsg && (
            <p className="text-[11px] font-mono text-[#D4A843] text-center">
              {plantMsg}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
