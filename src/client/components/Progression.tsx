import { useEffect, useState } from 'react';
import type {
  LeaderboardEntry,
  ProgressReward,
  PublicProfile,
} from '../../shared/gamification';
import { PixelFlame } from './PixelSprites';

type ProgressionPanelProps = {
  profile: PublicProfile;
  leaderboard: LeaderboardEntry[];
  onClose: () => void;
};

export const ProgressionPanel = ({
  profile,
  leaderboard,
  onClose,
}: ProgressionPanelProps) => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const unlocked = profile.achievements.filter(
    (achievement) => achievement.unlocked
  ).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#02060B]/85 p-3 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Agent progression"
    >
      <div
        className="px-panel px-panel--gold my-2 w-full max-w-[440px] overflow-hidden"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b-2 border-[#1d3149] px-3 py-2.5">
          <div>
            <p className="px-label text-[9px] text-[#D4A843]">
              AGENT FILE
            </p>
            <h2 className="px-title text-sm font-bold text-[#F5EBD6]">
              PROGRESSION
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-btn px-btn--ghost min-h-[40px] px-3 py-1 text-[10px]"
          >
            CLOSE
          </button>
        </div>

        <div className="border-b-2 border-[#1d3149] p-3">
          <div className="flex items-center gap-3">
            <div
              className="flex h-14 w-14 shrink-0 flex-col items-center justify-center border-[3px] bg-[#091828] shadow-[0_3px_0_#03060c]"
              style={{ borderColor: profile.rank.accent }}
            >
              <span className="text-[10px] font-mono text-[#F5EBD6]/60">
                LVL
              </span>
              <span
                className="text-xl font-black leading-none"
                style={{ color: profile.rank.accent }}
              >
                {profile.rank.level}
              </span>
            </div>
            <div className="min-w-0">
              <div
                className="text-base font-black tracking-wide"
                style={{ color: profile.rank.accent }}
              >
                {profile.rank.title.toUpperCase()}
              </div>
              <p className="text-xs leading-snug text-[#F5EBD6]/75">
                {profile.rank.blurb}
              </p>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs font-mono text-[#F5EBD6]/70">
            <span>{profile.rank.xp} XP</span>
            <span>
              {profile.rank.nextTitle && profile.rank.nextLevelXp !== null
                ? `NEXT: ${profile.rank.nextTitle.toUpperCase()} @ ${profile.rank.nextLevelXp} XP`
                : 'MAX RANK'}
            </span>
          </div>
          <div className="mt-1 px-bar">
            <span
              style={{
                width: `${Math.round(profile.rank.progress * 100)}%`,
                backgroundColor: profile.rank.accent,
              }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-xs font-mono">
            <span className="flex items-center gap-1 text-[#2AA198]">
              {profile.streak > 0 ? (
                <>
                  <PixelFlame size={9} /> {profile.streak}-day streak
                </>
              ) : (
                'Start a streak today'
              )}
            </span>
            <span className="text-[#F5EBD6]/65">
              {profile.totalRuns > 0
                ? `${profile.totalEscapes}/${profile.totalRuns} escapes`
                : 'First run pending'}
            </span>
          </div>
        </div>

        <div className="border-b-2 border-[#1d3149] p-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="px-label text-[9px] font-bold text-[#D4A843]">
              DAILY CONTRACTS
            </h3>
            <span className="text-[11px] font-mono text-[#F5EBD6]/60">
              RESETS 14:00 UTC
            </span>
          </div>
          <div className="space-y-2">
            {profile.missions.map((mission) => (
              <div
                key={mission.id}
                className={`border-2 px-2.5 py-2 ${
                  mission.completed
                    ? 'border-[#4ADE80]/50 bg-[#0F2C22]/60'
                    : 'border-[#314a68] bg-[#091828]/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#F5EBD6]">
                    {mission.completed ? '✓ ' : '◇ '}
                    {mission.label}
                  </span>
                  <span className="shrink-0 text-xs font-mono text-[#D4A843]">
                    +{mission.rewardXp} XP
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-snug text-[#F5EBD6]/70">
                  {mission.description}
                </p>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="px-bar !h-1.5 flex-1">
                    <span
                      className="!bg-[#2AA198]"
                      style={{
                        width: `${Math.round(
                          (mission.progress / Math.max(1, mission.target)) * 100
                        )}%`,
                      }}
                    />
                  </div>
                  <span className="text-[11px] font-mono text-[#F5EBD6]/60">
                    {mission.progress}/{mission.target}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border-b-2 border-[#1d3149] p-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="px-label text-[9px] font-bold text-[#D4A843]">
              BADGES
            </h3>
            <span className="text-[11px] font-mono text-[#F5EBD6]/60">
              {unlocked}/{profile.achievements.length}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {profile.achievements.map((achievement) => (
              <div
                key={achievement.id}
                title={`${achievement.label}: ${achievement.description} (+${achievement.xp} XP)`}
                className={`flex min-h-[54px] flex-col items-center justify-center border-2 px-1.5 py-1.5 text-center ${
                  achievement.unlocked
                    ? 'border-[#a67c2a] bg-[#D4A843]/10 text-[#D4A843]'
                    : 'border-[#243a57] bg-[#091828]/60 text-[#F5EBD6]/35'
                }`}
              >
                <span className="text-base leading-none">
                  {achievement.icon}
                </span>
                <span className="mt-1 text-[11px] font-mono leading-tight">
                  {achievement.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="border-b-2 border-[#1d3149] p-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="px-label text-[9px] font-bold text-[#D4A843]">
              TODAY&apos;S TOP THIEVES
            </h3>
            <span className="text-[11px] font-mono text-[#F5EBD6]/60">
              {leaderboard.length > 0 ? 'TOP 5' : 'NO ESCAPES YET'}
            </span>
          </div>
          {leaderboard.length === 0 ? (
            <p className="text-xs font-mono text-[#F5EBD6]/65">
              Escape today&apos;s vault to claim the first slot.
            </p>
          ) : (
            <div className="space-y-1">
              {leaderboard.map((entry) => (
                <div
                  key={`${entry.rank}-${entry.username}`}
                  className={`flex items-center justify-between border-2 px-2 py-1.5 font-mono text-[9px] ${
                    entry.isCurrentUser
                      ? 'border-[#a67c2a] bg-[#D4A843]/15 text-[#D4A843]'
                      : 'border-[#1d3149] bg-[#091828]/70 text-[#F5EBD6]/80'
                  }`}
                >
                  <span className="w-6 shrink-0">#{entry.rank}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {entry.username}
                    {entry.isCurrentUser ? ' (you)' : ''}
                  </span>
                  <span className="mx-1.5 shrink-0 text-[#2AA198]">
                    {entry.grade}
                  </span>
                  <span className="shrink-0 font-bold">{entry.score}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1.5 p-3 text-center">
          <div className="px-inset p-2">
            <div className="font-mono text-[8px] text-[#F5EBD6]/60">BEST</div>
            <div className="text-xs font-bold text-[#F5EBD6]">
              {profile.bestScore}
            </div>
          </div>
          <div className="px-inset p-2">
            <div className="font-mono text-[8px] text-[#F5EBD6]/60">GRADE</div>
            <div className="text-xs font-bold text-[#D4A843]">
              {profile.bestGrade ?? '—'}
            </div>
          </div>
          <div className="px-inset p-2">
            <div className="font-mono text-[8px] text-[#F5EBD6]/60">MOVES</div>
            <div className="text-xs font-bold text-[#F5EBD6]">
              {profile.bestMoves ?? '—'}
            </div>
          </div>
          <div className="px-inset p-2">
            <div className="font-mono text-[8px] text-[#F5EBD6]/60">RUNS</div>
            <div className="text-xs font-bold text-[#F5EBD6]">
              {profile.totalRuns}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

type RunRewardsCardProps = {
  reward: ProgressReward;
  profile: PublicProfile;
  leaderboard: LeaderboardEntry[];
  onOpenProgress: () => void;
};

export const RunRewardsCard = ({
  reward,
  profile,
  leaderboard,
  onOpenProgress,
}: RunRewardsCardProps) => {
  const me = leaderboard.find((entry) => entry.isCurrentUser);
  return (
    <div className="animate-reward-pop px-panel px-panel--gold p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="px-label text-[9px] text-[#D4A843]">
            RUN REWARDS
          </p>
          <div className="flex items-baseline gap-1">
            <span className="px-title text-2xl font-bold text-[#D4A843]">
              +{reward.xpEarned}
            </span>
            <span className="font-mono text-[10px] text-[#F5EBD6]/70">XP</span>
          </div>
        </div>
        <div className="text-right">
          <div className="font-mono text-[8px] text-[#F5EBD6]/60">RANK</div>
          <div
            className="text-sm font-bold"
            style={{ color: profile.rank.accent }}
          >
            {profile.rank.level} · {profile.rank.title}
          </div>
        </div>
      </div>

      {reward.leveledUp && (
        <div className="mt-2 animate-badge-glow border-2 border-[#D4A843] bg-[#D4A843]/20 px-2 py-1 text-center font-mono text-[9px] font-bold text-[#D4A843]">
          LEVEL UP → {reward.rankAfter.title.toUpperCase()}
        </div>
      )}

      {reward.offline && (
        <div className="mt-2 border-2 border-[#F59E0B]/50 bg-[#F59E0B]/10 px-2.5 py-1.5 font-mono text-[9px] leading-snug text-[#F59E0B]">
          OFFLINE REWARD · progress could not sync. Replay once connected to
          save it.
        </div>
      )}

      <div className="px-bar mt-2">
        <span
          style={{
            width: `${Math.round(profile.rank.progress * 100)}%`,
            backgroundColor: profile.rank.accent,
          }}
        />
      </div>
      <div className="mt-1 flex items-center justify-between text-xs font-mono text-[#F5EBD6]/65">
        <span>{profile.rank.xp} XP</span>
        <span>
          {profile.rank.nextTitle && profile.rank.nextLevelXp !== null
            ? `NEXT: ${profile.rank.nextTitle.toUpperCase()} @ ${profile.rank.nextLevelXp}`
            : 'MAX RANK'}
        </span>
      </div>

      {(reward.isPersonalBest || reward.streakMilestone) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {reward.isPersonalBest && (
            <span className="px-chip text-[#2AA198]">
              NEW PERSONAL BEST · {reward.bestScore}
            </span>
          )}
          {reward.streakMilestone && (
            <span className="px-chip text-[#E85D3F]">
              {reward.streakMilestone.label.toUpperCase()}
            </span>
          )}
        </div>
      )}

      {reward.xpAwards.length > 0 && (
        <div className="px-inset mt-2 space-y-0.5 px-2.5 py-2">
          {reward.xpAwards.map((award, index) => (
            <div
              key={`${award.label}-${index}`}
              className="flex items-center justify-between font-mono text-[9px]"
            >
              <span className="text-[#F5EBD6]/75">{award.label}</span>
              <span className="text-[#D4A843]">+{award.xp}</span>
            </div>
          ))}
        </div>
      )}

      {reward.newlyCompletedMissions.length > 0 && (
        <div className="mt-2 space-y-1">
          {reward.newlyCompletedMissions.map((mission) => (
            <div
              key={mission.id}
              className="flex items-center justify-between border-2 border-[#4ADE80]/40 bg-[#0F2C22]/70 px-2.5 py-1.5 text-[11px]"
            >
              <span className="font-bold text-[#4ADE80]">
                ✓ CONTRACT: {mission.label}
              </span>
              <span className="font-mono text-[8px] text-[#4ADE80]">
                +{mission.rewardXp} XP
              </span>
            </div>
          ))}
        </div>
      )}

      {reward.newlyUnlockedAchievements.length > 0 && (
        <div className="mt-2 space-y-1">
          {reward.newlyUnlockedAchievements.map((achievement) => (
            <div
              key={achievement.id}
              className="animate-badge-glow flex items-center justify-between border-2 border-[#a67c2a] bg-[#D4A843]/10 px-2.5 py-1.5 text-[11px]"
            >
              <span className="font-bold text-[#D4A843]">
                {achievement.icon} BADGE: {achievement.label}
              </span>
              <span className="font-mono text-[8px] text-[#D4A843]">
                +{achievement.xp} XP
              </span>
            </div>
          ))}
        </div>
      )}

      {me && (
        <div className="mt-2 flex items-center justify-between border-2 border-[#1f6d68] bg-[#2AA198]/10 px-2.5 py-1.5 font-mono text-[9px]">
          <span className="text-[#2AA198]">TODAY&apos;S LEADERBOARD</span>
          <span className="font-bold text-[#F5EBD6]">
            #{me.rank} · {me.score} pts
          </span>
        </div>
      )}

      {reward.xpEarned === 0 && (
        <p className="mt-2 font-mono text-[9px] leading-snug text-[#F5EBD6]/65">
          Best run already banked. Beat it for more XP.
        </p>
      )}

      <button
        type="button"
        onClick={onOpenProgress}
        className="px-btn px-btn--ghost mt-2.5 w-full min-h-[44px] py-2 text-[10px] font-bold text-[#D4A843]"
      >
        VIEW AGENT FILE →
      </button>
    </div>
  );
};

function nextCaseTime(now: number): number {
  const date = new Date(now);
  const target = new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      14,
      0,
      0
    )
  );
  if (target.getTime() <= now) {
    target.setUTCDate(target.getUTCDate() + 1);
  }
  return target.getTime();
}

export const NextCaseCountdown = () => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const diff = Math.max(0, nextCaseTime(now) - now);
  const hours = Math.floor(diff / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  return (
    <span>
      Next case in {hours}h {minutes}m
    </span>
  );
};
