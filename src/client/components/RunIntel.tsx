import type { PublicProfile } from '../../shared/gamification';
import type { BoardTension } from '../tension';
import { PixelFlame } from './PixelSprites';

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
    <div className="px-panel flex flex-col gap-2 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <span className="px-label shrink-0 text-[9px] text-[#F5EBD6]/50">
          Tension
        </span>
        <div className="px-bar relative flex-1">
          <span
            style={{
              width: `${Math.round(tension.value * 100)}%`,
              backgroundColor: tension.color,
            }}
          />
          <i className="absolute inset-y-0 left-1/2 w-0.5 bg-[#0b1828]/80" />
          <i className="absolute inset-y-0 left-[82%] w-0.5 bg-[#0b1828]/80" />
        </div>
        <span
          className="w-14 shrink-0 text-right font-mono text-[9px] font-bold"
          style={{ color: tension.color }}
        >
          {tension.label}
        </span>
      </div>

      <div className="flex items-center justify-between font-mono text-[8px] text-[#F5EBD6]/45">
        <span>
          {tension.safeMoves} safe move{tension.safeMoves === 1 ? '' : 's'}
        </span>
        <span>
          {tension.dangerMoves} risky move{tension.dangerMoves === 1 ? '' : 's'}
        </span>
      </div>

      {mission && (
        <div className="border-t-2 border-[#1d3149] pt-2">
          <div className="flex items-center gap-2">
            <span className="shrink-0 font-mono text-[8px] tracking-[0.14em] text-[#D4A843]">
              CONTRACT
            </span>
            <span className="min-w-0 flex-1 truncate text-[12px] leading-none text-[#F5EBD6]/90">
              {mission.label}
            </span>
            <span className="shrink-0 font-mono text-[8px] text-[#F5EBD6]/55">
              {mission.progress}/{mission.target}
            </span>
            <span className="shrink-0 font-mono text-[8px] text-[#D4A843]">
              +{mission.rewardXp} XP
            </span>
          </div>
          <div className="px-bar mt-1.5 !h-1.5">
            <span
              className="!bg-[#D4A843]"
              style={{ width: `${Math.round(missionProgress * 100)}%` }}
            />
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onOpenAgent}
        aria-label="Open agent file"
        className="flex min-h-[34px] cursor-pointer items-center justify-between gap-2 border-t-2 border-[#1d3149] pt-2 text-left font-mono text-[8px] hover:text-[#D4A843]"
      >
        <span className="min-w-0 truncate text-[#F5EBD6]/65">
          RANK {profile.rank.level} · {profile.rank.title.toUpperCase()}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-[#F5EBD6]/45">
          <PixelFlame size={8} /> {profile.streak}d · BEST{' '}
          {profile.bestScore > 0 ? profile.bestScore : '—'}
        </span>
        <span className="shrink-0 text-[#D4A843]">AGENT FILE →</span>
      </button>
    </div>
  );
};
