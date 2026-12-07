import type { PublicProfile } from '../../shared/gamification';
import type { BoardTension } from '../tension';

type RunIntelProps = {
  tension: BoardTension;
  profile: PublicProfile;
  onOpenAgent: () => void;
};

export const RunIntel = ({ tension, profile, onOpenAgent }: RunIntelProps) => {
  const mission =
    profile.missions.find((entry) => !entry.completed) ??
    profile.missions[0] ??
    null;
  const missionProgress = mission
    ? Math.min(1, mission.progress / Math.max(1, mission.target))
    : 0;

  return (
    <div className="flex flex-col gap-2 rounded-md border border-[#F5EBD6]/15 bg-[#091828]/80 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <span className="shrink-0 font-mono text-[10px] tracking-[0.18em] text-[#F5EBD6]/55">
          TENSION
        </span>
        <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-[#F5EBD6]/10">
          <div
            className="h-full rounded-full transition-all duration-500 ease-out"
            style={{
              width: `${Math.round(tension.value * 100)}%`,
              background: tension.color,
              boxShadow: `0 0 8px ${tension.color}`,
            }}
          />
          <span className="absolute inset-y-0 left-1/2 w-px bg-[#091828]/70" />
          <span className="absolute inset-y-0 left-[82%] w-px bg-[#091828]/70" />
        </div>
        <span
          className="w-14 shrink-0 text-right font-mono text-[10px] font-bold tracking-wider"
          style={{ color: tension.color }}
        >
          {tension.label}
        </span>
      </div>

      <div className="flex items-center justify-between font-mono text-[10px] text-[#F5EBD6]/45">
        <span>
          {tension.safeMoves} safe move{tension.safeMoves === 1 ? '' : 's'}
        </span>
        <span>
          {tension.dangerMoves} risky move{tension.dangerMoves === 1 ? '' : 's'}
        </span>
      </div>

      {mission && (
        <div className="border-t border-[#F5EBD6]/10 pt-2">
          <div className="flex items-center gap-2">
            <span className="shrink-0 font-mono text-[10px] tracking-[0.18em] text-[#D4A843]">
              CONTRACT
            </span>
            <span className="min-w-0 flex-1 truncate text-xs text-[#F5EBD6]/90">
              {mission.label}
            </span>
            <span className="shrink-0 font-mono text-[10px] text-[#F5EBD6]/55">
              {mission.progress}/{mission.target}
            </span>
            <span className="shrink-0 font-mono text-[10px] text-[#D4A843]">
              +{mission.rewardXp} XP
            </span>
          </div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[#F5EBD6]/10">
            <div
              className="h-full rounded-full bg-[#D4A843] transition-all duration-500"
              style={{ width: `${Math.round(missionProgress * 100)}%` }}
            />
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onOpenAgent}
        aria-label="Open agent file"
        className="flex min-h-[32px] cursor-pointer items-center justify-between gap-2 border-t border-[#F5EBD6]/10 pt-2 text-left font-mono text-[10px]"
      >
        <span className="min-w-0 truncate text-[#F5EBD6]/65">
          RANK {profile.rank.level} · {profile.rank.title.toUpperCase()}
        </span>
        <span className="shrink-0 text-[#F5EBD6]/45">
          🔥 {profile.streak}d · BEST {profile.bestScore > 0 ? profile.bestScore : '—'}
        </span>
        <span className="shrink-0 text-[#D4A843]">AGENT FILE →</span>
      </button>
    </div>
  );
};
