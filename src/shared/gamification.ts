import { computeHeistScore } from './engine';
import type { DailyHeist, DailyModifierId, FloorOutcome, Grade } from './types';

export type RankTier = {
  level: number;
  title: string;
  minXp: number;
  accent: string;
  blurb: string;
};

export const RANKS: RankTier[] = [
  {
    level: 1,
    title: 'Rookie',
    minXp: 0,
    accent: '#9CA3AF',
    blurb: 'Fresh off the street. Everything is still ahead of you.',
  },
  {
    level: 2,
    title: 'Pickpocket',
    minXp: 250,
    accent: '#2AA198',
    blurb: 'Light fingers, steady nerves. The guards are starting to notice.',
  },
  {
    level: 3,
    title: 'Infiltrator',
    minXp: 650,
    accent: '#D4A843',
    blurb: 'You know the patrol routes better than the guards do.',
  },
  {
    level: 4,
    title: 'Ghost',
    minXp: 1200,
    accent: '#67E8F9',
    blurb: 'Cameras see nothing. Lasers miss you. The vault remembers.',
  },
  {
    level: 5,
    title: 'Mastermind',
    minXp: 2100,
    accent: '#E85D3F',
    blurb: 'The blueprint bends to your route. Other thieves study your ghost.',
  },
  {
    level: 6,
    title: 'Legend',
    minXp: 3400,
    accent: '#F5EBD6',
    blurb: 'They tell stories about this run in the debrief thread.',
  },
];

export type RankInfo = {
  level: number;
  title: string;
  accent: string;
  blurb: string;
  xp: number;
  currentLevelXp: number;
  nextLevelXp: number | null;
  nextTitle: string | null;
  nextLevel: number | null;
  xpIntoLevel: number;
  xpForNext: number | null;
  progress: number;
};

export function getRankInfo(xp: number): RankInfo {
  const safeXp = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  let index = 0;
  for (let i = 0; i < RANKS.length; i++) {
    const rank = RANKS[i];
    if (rank && safeXp >= rank.minXp) index = i;
  }
  const current = RANKS[index] ?? RANKS[0]!;
  const next = RANKS[index + 1] ?? null;
  const xpIntoLevel = safeXp - current.minXp;
  const xpForNext = next ? next.minXp - current.minXp : null;
  const progress = next
    ? Math.min(1, Math.max(0, xpIntoLevel / (next.minXp - current.minXp)))
    : 1;

  return {
    level: current.level,
    title: current.title,
    accent: current.accent,
    blurb: current.blurb,
    xp: safeXp,
    currentLevelXp: current.minXp,
    nextLevelXp: next ? next.minXp : null,
    nextTitle: next ? next.title : null,
    nextLevel: next ? next.level : null,
    xpIntoLevel,
    xpForNext,
    progress,
  };
}

export type RunSummary = {
  clearedCount: number;
  escaped: boolean;
  floor1Cleared: boolean;
  totalMoves: number;
  totalPar: number;
  totalHeat: number;
  bonusCount: number;
  anyVent: boolean;
  grade: Grade;
};

export function summarizeRun(
  outcomes: FloorOutcome[],
  grade: Grade
): RunSummary {
  const cleared = outcomes.filter((outcome) => outcome.cleared);
  const last = outcomes[outcomes.length - 1];
  return {
    clearedCount: cleared.length,
    escaped: Boolean(last?.cleared),
    floor1Cleared: outcomes.some(
      (outcome) => outcome.floorIndex === 1 && outcome.cleared
    ),
    totalMoves: cleared.reduce((sum, outcome) => sum + outcome.moves, 0),
    totalPar: cleared.reduce((sum, outcome) => sum + outcome.par, 0),
    totalHeat: cleared.reduce((sum, outcome) => sum + outcome.heatAdded, 0),
    bonusCount: cleared.filter((outcome) => outcome.gotBonus).length,
    anyVent: outcomes.some((outcome) => outcome.usedVent),
    grade,
  };
}

export type XpAward = {
  label: string;
  xp: number;
};

export function sumXp(awards: XpAward[]): number {
  return awards.reduce((sum, award) => sum + award.xp, 0);
}

export function getRunXpAwards(
  outcomes: FloorOutcome[],
  grade: Grade,
  streak: number,
  firstToday: boolean
): XpAward[] {
  const summary = summarizeRun(outcomes, grade);
  const awards: XpAward[] = [];

  if (summary.clearedCount > 0) {
    awards.push({
      label: `${summary.clearedCount} floor${summary.clearedCount === 1 ? '' : 's'} cleared`,
      xp: summary.clearedCount * 30,
    });
    awards.push({
      label: `${grade} grade`,
      xp: grade === 'S' ? 120 : grade === 'A' ? 80 : grade === 'B' ? 40 : 10,
    });
  }
  if (summary.escaped) {
    awards.push({ label: 'Escaped the vault', xp: 50 });
  }
  if (summary.bonusCount > 0) {
    awards.push({
      label: `Ruby bonus ×${summary.bonusCount}`,
      xp: summary.bonusCount * 25,
    });
  }
  if (summary.escaped && !summary.anyVent) {
    awards.push({ label: 'Ventless getaway', xp: 30 });
  }
  if (summary.escaped && summary.totalHeat === 0) {
    awards.push({ label: 'Zero heat', xp: 40 });
  }
  if (summary.escaped && summary.totalMoves <= summary.totalPar) {
    awards.push({ label: 'At or under par', xp: 20 });
  }
  if (streak > 0) {
    awards.push({
      label: `${streak}-day streak`,
      xp: Math.min(streak, 7) * 10,
    });
  }
  if (firstToday) {
    awards.push({ label: 'First heist today', xp: 20 });
  }

  return awards;
}

export type ScoreBreakdown = {
  base: number;
  bonus: number;
  speed: number;
  stealth: number;
  total: number;
  moveDelta: number;
  heat: number;
  bonusCount: number;
};

export function getScoreBreakdown(
  outcomes: FloorOutcome[],
  modifierId: DailyModifierId
): ScoreBreakdown {
  const score = computeHeistScore(outcomes, modifierId);
  const bonusValue = modifierId === 'bonus_rush' ? 350 : 200;
  const moveDelta = Math.max(0, score.totalMoves - score.totalPar);
  return {
    base: outcomes.filter((outcome) => outcome.cleared).length * 500,
    bonus: score.bonusCount * bonusValue,
    speed: -moveDelta * 25,
    stealth: -score.totalHeat * 60,
    total: score.score,
    moveDelta,
    heat: score.totalHeat,
    bonusCount: score.bonusCount,
  };
}

export type DifficultyLabel = 'Routine' | 'Elevated' | 'Severe' | 'Extreme';

export function getHeistDifficulty(heist: DailyHeist): {
  label: DifficultyLabel;
  color: string;
  score: number;
} {
  const hazards = heist.floors.reduce(
    (sum, floor) => sum + floor.lasers.length + floor.guards.length,
    0
  );
  const par = heist.floors.reduce((sum, floor) => sum + floor.par, 0);
  const vents = heist.floors.reduce((sum, floor) => sum + floor.vents.length, 0);
  const raw = hazards * 2 + par / 4 + vents * 2;

  if (raw >= 30) return { label: 'Extreme', color: '#E85D3F', score: raw };
  if (raw >= 23) return { label: 'Severe', color: '#FB7185', score: raw };
  if (raw >= 16) return { label: 'Elevated', color: '#D4A843', score: raw };
  return { label: 'Routine', color: '#2AA198', score: raw };
}

export type MissionId =
  | 'clear_f1'
  | 'escape_all'
  | 'under_par'
  | 'grade_a'
  | 'no_heat'
  | 'use_vent'
  | 'collect_bonus'
  | 'collect_two_bonus'
  | 'grade_s'
  | 'publish_vault'
  | 'plant_trap'
  | 'raid_vault';

export type MissionCategory = 'heist' | 'stealth' | 'community';

export type MissionDef = {
  id: MissionId;
  label: string;
  description: string;
  target: number;
  rewardXp: number;
  category: MissionCategory;
};

export const MISSION_DEFS: MissionDef[] = [
  {
    id: 'clear_f1',
    label: 'Foot in the Door',
    description: 'Clear Floor 1 of today’s vault.',
    target: 1,
    rewardXp: 40,
    category: 'heist',
  },
  {
    id: 'escape_all',
    label: 'Full Extraction',
    description: 'Escape all three floors in one run.',
    target: 1,
    rewardXp: 100,
    category: 'heist',
  },
  {
    id: 'under_par',
    label: 'Ahead of Schedule',
    description: 'Escape with a total move count within 4 of par.',
    target: 1,
    rewardXp: 80,
    category: 'heist',
  },
  {
    id: 'grade_a',
    label: 'Clean Work',
    description: 'Finish a run with an A or S grade.',
    target: 1,
    rewardXp: 70,
    category: 'heist',
  },
  {
    id: 'no_heat',
    label: 'Cold Exit',
    description: 'Escape without taking a vent or raising heat.',
    target: 1,
    rewardXp: 80,
    category: 'stealth',
  },
  {
    id: 'use_vent',
    label: 'Backdoor',
    description: 'Use a vent shortcut at least once.',
    target: 1,
    rewardXp: 40,
    category: 'stealth',
  },
  {
    id: 'collect_bonus',
    label: 'Pocket Change',
    description: 'Collect a bonus ruby.',
    target: 1,
    rewardXp: 50,
    category: 'stealth',
  },
  {
    id: 'collect_two_bonus',
    label: 'Double Dip',
    description: 'Collect two bonus rubies in one run.',
    target: 2,
    rewardXp: 90,
    category: 'stealth',
  },
  {
    id: 'grade_s',
    label: 'Ghost Protocol',
    description: 'Earn an S grade.',
    target: 1,
    rewardXp: 120,
    category: 'stealth',
  },
  {
    id: 'publish_vault',
    label: 'Architect',
    description: 'Publish a vault to the raid queue.',
    target: 1,
    rewardXp: 60,
    category: 'community',
  },
  {
    id: 'plant_trap',
    label: 'Saboteur',
    description: 'Plant a trap for tomorrow’s vault.',
    target: 1,
    rewardXp: 50,
    category: 'community',
  },
  {
    id: 'raid_vault',
    label: 'Raid Runner',
    description: 'Clear a community vault in the raid queue.',
    target: 1,
    rewardXp: 60,
    category: 'community',
  },
];

export type DailyMission = MissionDef & {
  progress: number;
  completed: boolean;
};

function hashDay(dayKey: string): number {
  let hash = 2166136261;
  for (let i = 0; i < dayKey.length; i++) {
    hash ^= dayKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function getDailyMissionDefs(dayKey: string): MissionDef[] {
  const seed = hashDay(dayKey);
  const heist = MISSION_DEFS.filter((mission) => mission.category === 'heist');
  const stealth = MISSION_DEFS.filter(
    (mission) => mission.category === 'stealth'
  );
  const community = MISSION_DEFS.filter(
    (mission) => mission.category === 'community'
  );
  return [
    heist[seed % heist.length]!,
    stealth[(seed >>> 5) % stealth.length]!,
    community[(seed >>> 10) % community.length]!,
  ];
}

export function emptyDailyMissions(dayKey: string): DailyMission[] {
  return getDailyMissionDefs(dayKey).map((mission) => ({
    ...mission,
    progress: 0,
    completed: false,
  }));
}

export type MissionEvent =
  | { type: 'run'; summary: RunSummary }
  | { type: 'publish_vault' }
  | { type: 'plant_trap' }
  | { type: 'raid_vault'; cleared: boolean };

function getMissionDelta(id: MissionId, event: MissionEvent): number {
  if (id === 'publish_vault') {
    return event.type === 'publish_vault' ? 1 : 0;
  }
  if (id === 'plant_trap') {
    return event.type === 'plant_trap' ? 1 : 0;
  }
  if (id === 'raid_vault') {
    return event.type === 'raid_vault' && event.cleared ? 1 : 0;
  }

  if (event.type !== 'run') return 0;
  const summary = event.summary;

  switch (id) {
    case 'clear_f1':
      return summary.floor1Cleared ? 1 : 0;
    case 'escape_all':
      return summary.escaped && summary.clearedCount === 3 ? 1 : 0;
    case 'under_par':
      return summary.escaped &&
        summary.totalMoves <= summary.totalPar + 4
        ? 1
        : 0;
    case 'grade_a':
      return summary.grade === 'A' || summary.grade === 'S' ? 1 : 0;
    case 'no_heat':
      return summary.escaped && summary.totalHeat === 0 ? 1 : 0;
    case 'use_vent':
      return summary.anyVent ? 1 : 0;
    case 'collect_bonus':
      return summary.bonusCount;
    case 'collect_two_bonus':
      return summary.bonusCount;
    case 'grade_s':
      return summary.grade === 'S' ? 1 : 0;
    default:
      return 0;
  }
}

export function applyMissionProgress(
  missions: DailyMission[],
  event: MissionEvent
): {
  missions: DailyMission[];
  newlyCompleted: DailyMission[];
  xpEarned: number;
} {
  const newlyCompleted: DailyMission[] = [];
  let xpEarned = 0;

  const next = missions.map((mission) => {
    if (mission.completed) return mission;
    const delta = getMissionDelta(mission.id, event);
    if (delta <= 0) return mission;

    const progress = Math.min(mission.target, mission.progress + delta);
    const completed = progress >= mission.target;
    const updated: DailyMission = { ...mission, progress, completed };
    if (completed) {
      newlyCompleted.push(updated);
      xpEarned += mission.rewardXp;
    }
    return updated;
  });

  return { missions: next, newlyCompleted, xpEarned };
}

export type AchievementId =
  | 'first_escape'
  | 'ghost_protocol'
  | 'clean_getaway'
  | 'ventriloquist'
  | 'ruby_hunter'
  | 'architect'
  | 'saboteur'
  | 'raider'
  | 'streak_3'
  | 'streak_7'
  | 'streak_14'
  | 'streak_30'
  | 'perfect_heist';

export type AchievementDef = {
  id: AchievementId;
  label: string;
  description: string;
  icon: string;
  xp: number;
};

export const ACHIEVEMENT_DEFS: AchievementDef[] = [
  {
    id: 'first_escape',
    label: 'First Score',
    description: 'Escape a daily vault for the first time.',
    icon: '◆',
    xp: 60,
  },
  {
    id: 'ghost_protocol',
    label: 'Ghost Protocol',
    description: 'Earn an S grade on a daily case.',
    icon: '★',
    xp: 120,
  },
  {
    id: 'clean_getaway',
    label: 'Clean Getaway',
    description: 'Escape all three floors with zero heat.',
    icon: '✧',
    xp: 100,
  },
  {
    id: 'ventriloquist',
    label: 'Ventriloquist',
    description: 'Take a vent shortcut without getting caught.',
    icon: '⌁',
    xp: 50,
  },
  {
    id: 'ruby_hunter',
    label: 'Ruby Hunter',
    description: 'Collect two bonus rubies in one run.',
    icon: '♦',
    xp: 80,
  },
  {
    id: 'architect',
    label: 'Architect',
    description: 'Publish a vault to the community raid queue.',
    icon: '▦',
    xp: 100,
  },
  {
    id: 'saboteur',
    label: 'Saboteur',
    description: 'Plant a trap for tomorrow’s vault.',
    icon: '⌖',
    xp: 70,
  },
  {
    id: 'raider',
    label: 'Raider',
    description: 'Clear a community vault in the raid queue.',
    icon: '⚑',
    xp: 70,
  },
  {
    id: 'streak_3',
    label: 'Three of a Kind',
    description: 'Reach a 3-day escape streak.',
    icon: 'Ⅲ',
    xp: 60,
  },
  {
    id: 'streak_7',
    label: 'Week of Shadows',
    description: 'Reach a 7-day escape streak.',
    icon: 'Ⅶ',
    xp: 150,
  },
  {
    id: 'streak_14',
    label: 'Fortnight Ghost',
    description: 'Reach a 14-day escape streak.',
    icon: 'ⅩⅣ',
    xp: 300,
  },
  {
    id: 'streak_30',
    label: 'Legend of the Vault',
    description: 'Reach a 30-day escape streak.',
    icon: 'ⅩⅩⅩ',
    xp: 750,
  },
  {
    id: 'perfect_heist',
    label: 'Perfect Heist',
    description: 'S grade, all three floors, zero heat, two rubies.',
    icon: '✵',
    xp: 200,
  },
];

export type AchievementState = AchievementDef & {
  unlocked: boolean;
  unlockedAt: string | null;
};

export function getAchievementStates(
  unlocked: Record<string, string>
): AchievementState[] {
  return ACHIEVEMENT_DEFS.map((achievement) => ({
    ...achievement,
    unlocked: Boolean(unlocked[achievement.id]),
    unlockedAt: unlocked[achievement.id] ?? null,
  }));
}

function achievementCondition(
  id: AchievementId,
  params: {
    run?: RunSummary;
    streak?: number;
    event?: 'publish_vault' | 'plant_trap' | 'raid_vault';
    raidCleared?: boolean;
  }
): boolean {
  const run = params.run;
  switch (id) {
    case 'first_escape':
      return Boolean(run?.escaped);
    case 'ghost_protocol':
      return run?.grade === 'S';
    case 'clean_getaway':
      return Boolean(
        run?.escaped && run.clearedCount === 3 && run.totalHeat === 0
      );
    case 'ventriloquist':
      return Boolean(run?.escaped && run.anyVent);
    case 'ruby_hunter':
      return Boolean(run && run.bonusCount >= 2);
    case 'architect':
      return params.event === 'publish_vault';
    case 'saboteur':
      return params.event === 'plant_trap';
    case 'raider':
      return params.event === 'raid_vault' && params.raidCleared === true;
    case 'streak_3':
      return (params.streak ?? 0) >= 3;
    case 'streak_7':
      return (params.streak ?? 0) >= 7;
    case 'streak_14':
      return (params.streak ?? 0) >= 14;
    case 'streak_30':
      return (params.streak ?? 0) >= 30;
    case 'perfect_heist':
      return Boolean(
        run?.grade === 'S' &&
          run.clearedCount === 3 &&
          run.totalHeat === 0 &&
          run.bonusCount >= 2
      );
    default:
      return false;
  }
}

export function evaluateAchievements(params: {
  unlocked: Record<string, string>;
  run?: RunSummary;
  streak?: number;
  event?: 'publish_vault' | 'plant_trap' | 'raid_vault';
  raidCleared?: boolean;
  nowIso?: string;
}): {
  states: AchievementState[];
  newlyUnlocked: AchievementDef[];
  xpEarned: number;
  unlockedMap: Record<string, string>;
} {
  const now = params.nowIso ?? new Date().toISOString();
  const unlockedMap: Record<string, string> = { ...params.unlocked };
  const newlyUnlocked: AchievementDef[] = [];
  let xpEarned = 0;

  for (const achievement of ACHIEVEMENT_DEFS) {
    if (unlockedMap[achievement.id]) continue;
    if (
      !achievementCondition(achievement.id, {
        ...(params.run ? { run: params.run } : {}),
        ...(params.streak !== undefined ? { streak: params.streak } : {}),
        ...(params.event ? { event: params.event } : {}),
        ...(params.raidCleared !== undefined
          ? { raidCleared: params.raidCleared }
          : {}),
      })
    ) {
      continue;
    }
    unlockedMap[achievement.id] = now;
    newlyUnlocked.push(achievement);
    xpEarned += achievement.xp;
  }

  return {
    states: getAchievementStates(unlockedMap),
    newlyUnlocked,
    xpEarned,
    unlockedMap,
  };
}

export type LeaderboardEntry = {
  rank: number;
  username: string;
  score: number;
  grade: Grade;
  moves: number;
  isCurrentUser: boolean;
};

export type LeaderboardRecord = {
  username: string;
  userKey: string;
  score: number;
  grade: Grade;
  moves: number;
  dayKey: string;
};

function isGrade(value: unknown): value is Grade {
  return value === 'S' || value === 'A' || value === 'B' || value === 'C';
}

function isLeaderboardRecord(value: unknown): value is LeaderboardRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (!('username' in value) || typeof value.username !== 'string') return false;
  if (!('userKey' in value) || typeof value.userKey !== 'string') return false;
  if (
    !('score' in value) ||
    typeof value.score !== 'number' ||
    !Number.isFinite(value.score)
  ) {
    return false;
  }
  if (!('grade' in value) || !isGrade(value.grade)) return false;
  if (
    !('moves' in value) ||
    typeof value.moves !== 'number' ||
    !Number.isFinite(value.moves)
  ) {
    return false;
  }
  if (!('dayKey' in value) || typeof value.dayKey !== 'string') return false;
  return true;
}

export function parseLeaderboardRecords(
  raw: string | null | undefined
): LeaderboardRecord[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isLeaderboardRecord);
  } catch {
    return [];
  }
}

function sortLeaderboard(records: LeaderboardRecord[]): LeaderboardRecord[] {
  return [...records].sort(
    (a, b) => b.score - a.score || a.moves - b.moves || a.username.localeCompare(b.username)
  );
}

export function buildLeaderboard(
  records: LeaderboardRecord[],
  currentUserKey: string | null,
  limit = 5
): LeaderboardEntry[] {
  return sortLeaderboard(records)
    .slice(0, limit)
    .map((record, index) => ({
      rank: index + 1,
      username: record.username,
      score: record.score,
      grade: record.grade,
      moves: record.moves,
      isCurrentUser:
        currentUserKey !== null && record.userKey === currentUserKey,
    }));
}

export function upsertLeaderboard(
  records: LeaderboardRecord[],
  record: LeaderboardRecord,
  limit = 10
): LeaderboardRecord[] {
  const existing = records.find(
    (item) => item.userKey === record.userKey && item.dayKey === record.dayKey
  );
  if (
    existing &&
    (existing.score > record.score ||
      (existing.score === record.score && existing.moves <= record.moves))
  ) {
    return sortLeaderboard(records).slice(0, limit);
  }
  const filtered = records.filter(
    (item) =>
      !(item.userKey === record.userKey && item.dayKey === record.dayKey)
  );
  return sortLeaderboard([...filtered, record]).slice(0, limit);
}

export function getStreakMilestone(
  streak: number
): { label: string; xp: number } | null {
  if (streak === 3) return { label: '3-day streak', xp: 50 };
  if (streak === 7) return { label: '7-day streak', xp: 150 };
  if (streak === 14) return { label: '14-day streak', xp: 300 };
  if (streak === 30) return { label: '30-day streak', xp: 750 };
  return null;
}

export type PlayerProfile = {
  xp: number;
  achievements: Record<string, string>;
  missionsDayKey: string;
  missions: DailyMission[];
  bestScore: number;
  bestGrade: Grade | null;
  bestMoves: number | null;
  totalRuns: number;
  totalEscapes: number;
  trapsPlanted: number;
  vaultsPublished: number;
  raidClears: number;
  lastPlayedDayKey: string | null;
  xpDayKey: string | null;
  xpDayBest: number;
};

export function defaultPlayerProfile(dayKey: string): PlayerProfile {
  return {
    xp: 0,
    achievements: {},
    missionsDayKey: dayKey,
    missions: emptyDailyMissions(dayKey),
    bestScore: 0,
    bestGrade: null,
    bestMoves: null,
    totalRuns: 0,
    totalEscapes: 0,
    trapsPlanted: 0,
    vaultsPublished: 0,
    raidClears: 0,
    lastPlayedDayKey: null,
    xpDayKey: null,
    xpDayBest: 0,
  };
}

const GRADE_RANK: Record<Grade, number> = { C: 0, B: 1, A: 2, S: 3 };

export function betterGrade(
  current: Grade | null,
  candidate: Grade
): Grade {
  if (current === null) return candidate;
  return GRADE_RANK[candidate] > GRADE_RANK[current] ? candidate : current;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseMission(raw: unknown): DailyMission | null {
  if (!isRecord(raw) || typeof raw.id !== 'string') return null;
  const def = MISSION_DEFS.find((mission) => mission.id === raw.id);
  if (!def) return null;
  const progressRaw =
    typeof raw.progress === 'number' && Number.isFinite(raw.progress)
      ? Math.floor(raw.progress)
      : 0;
  const progress = Math.min(def.target, Math.max(0, progressRaw));
  return {
    ...def,
    progress,
    completed: progress >= def.target,
  };
}

function parseAchievements(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (
      typeof value === 'string' &&
      ACHIEVEMENT_DEFS.some((achievement) => achievement.id === key)
    ) {
      out[key] = value;
    }
  }
  return out;
}

export function normalizePlayerProfile(
  raw: unknown,
  dayKey: string
): PlayerProfile {
  const base = defaultPlayerProfile(dayKey);
  if (!isRecord(raw)) return base;

  const xp =
    typeof raw.xp === 'number' && Number.isFinite(raw.xp)
      ? Math.max(0, Math.floor(raw.xp))
      : 0;
  const missionsDayKey =
    typeof raw.missionsDayKey === 'string' ? raw.missionsDayKey : dayKey;
  const parsedMissions = Array.isArray(raw.missions)
    ? raw.missions
        .map(parseMission)
        .filter((mission): mission is DailyMission => mission !== null)
    : [];
  const missions =
    missionsDayKey === dayKey && parsedMissions.length > 0
      ? parsedMissions
      : emptyDailyMissions(dayKey);
  const bestGrade =
    raw.bestGrade === 'S' ||
    raw.bestGrade === 'A' ||
    raw.bestGrade === 'B' ||
    raw.bestGrade === 'C'
      ? raw.bestGrade
      : null;
  const bestMoves =
    typeof raw.bestMoves === 'number' &&
    Number.isFinite(raw.bestMoves) &&
    raw.bestMoves > 0
      ? Math.floor(raw.bestMoves)
      : null;

  return {
    xp,
    achievements: parseAchievements(raw.achievements),
    missionsDayKey: dayKey,
    missions,
    bestScore:
      typeof raw.bestScore === 'number' && Number.isFinite(raw.bestScore)
        ? Math.max(0, Math.floor(raw.bestScore))
        : 0,
    bestGrade,
    bestMoves,
    totalRuns:
      typeof raw.totalRuns === 'number' && Number.isFinite(raw.totalRuns)
        ? Math.max(0, Math.floor(raw.totalRuns))
        : 0,
    totalEscapes:
      typeof raw.totalEscapes === 'number' && Number.isFinite(raw.totalEscapes)
        ? Math.max(0, Math.floor(raw.totalEscapes))
        : 0,
    trapsPlanted:
      typeof raw.trapsPlanted === 'number' && Number.isFinite(raw.trapsPlanted)
        ? Math.max(0, Math.floor(raw.trapsPlanted))
        : 0,
    vaultsPublished:
      typeof raw.vaultsPublished === 'number' &&
      Number.isFinite(raw.vaultsPublished)
        ? Math.max(0, Math.floor(raw.vaultsPublished))
        : 0,
    raidClears:
      typeof raw.raidClears === 'number' && Number.isFinite(raw.raidClears)
        ? Math.max(0, Math.floor(raw.raidClears))
        : 0,
    lastPlayedDayKey:
      typeof raw.lastPlayedDayKey === 'string' ? raw.lastPlayedDayKey : null,
    xpDayKey: typeof raw.xpDayKey === 'string' ? raw.xpDayKey : null,
    xpDayBest:
      typeof raw.xpDayBest === 'number' && Number.isFinite(raw.xpDayBest)
        ? Math.max(0, Math.floor(raw.xpDayBest))
        : 0,
  };
}

export function parsePlayerProfile(
  raw: string | null | undefined,
  dayKey: string
): PlayerProfile {
  if (!raw) return defaultPlayerProfile(dayKey);
  try {
    return normalizePlayerProfile(JSON.parse(raw), dayKey);
  } catch {
    return defaultPlayerProfile(dayKey);
  }
}

export type PublicProfile = {
  xp: number;
  rank: RankInfo;
  missions: DailyMission[];
  achievements: AchievementState[];
  bestScore: number;
  bestGrade: Grade | null;
  bestMoves: number | null;
  totalRuns: number;
  totalEscapes: number;
  trapsPlanted: number;
  vaultsPublished: number;
  raidClears: number;
  streak: number;
};

export function buildPublicProfile(
  profile: PlayerProfile,
  streak: number
): PublicProfile {
  return {
    xp: profile.xp,
    rank: getRankInfo(profile.xp),
    missions: profile.missions,
    achievements: getAchievementStates(profile.achievements),
    bestScore: profile.bestScore,
    bestGrade: profile.bestGrade,
    bestMoves: profile.bestMoves,
    totalRuns: profile.totalRuns,
    totalEscapes: profile.totalEscapes,
    trapsPlanted: profile.trapsPlanted,
    vaultsPublished: profile.vaultsPublished,
    raidClears: profile.raidClears,
    streak,
  };
}

/**
 * Rebuilds a persistable profile from the public view so the client can keep
 * awarding rewards when the progress endpoint is unreachable.
 */
export function playerProfileFromPublic(
  profile: PublicProfile,
  dayKey: string
): PlayerProfile {
  const achievements: Record<string, string> = {};
  for (const achievement of profile.achievements) {
    if (achievement.unlocked && achievement.unlockedAt) {
      achievements[achievement.id] = achievement.unlockedAt;
    }
  }
  return {
    xp: profile.xp,
    achievements,
    missionsDayKey: dayKey,
    missions: profile.missions,
    bestScore: profile.bestScore,
    bestGrade: profile.bestGrade,
    bestMoves: profile.bestMoves,
    totalRuns: profile.totalRuns,
    totalEscapes: profile.totalEscapes,
    trapsPlanted: profile.trapsPlanted,
    vaultsPublished: profile.vaultsPublished,
    raidClears: profile.raidClears,
    lastPlayedDayKey: null,
    xpDayKey: null,
    xpDayBest: 0,
  };
}

export type ProgressEvent =
  | {
      type: 'run';
      dayKey: string;
      outcomes: FloorOutcome[];
      grade: Grade;
      streak: number;
      score: number;
      moves: number;
    }
  | { type: 'publish_vault'; dayKey: string }
  | { type: 'plant_trap'; dayKey: string }
  | { type: 'raid_vault'; dayKey: string; cleared: boolean };

export type ProgressReward = {
  xpEarned: number;
  xpAwards: XpAward[];
  missionXp: number;
  achievementXp: number;
  missions: DailyMission[];
  newlyCompletedMissions: DailyMission[];
  newlyUnlockedAchievements: AchievementDef[];
  rankBefore: RankInfo;
  rankAfter: RankInfo;
  leveledUp: boolean;
  isPersonalBest: boolean;
  bestScore: number;
  streakMilestone: { label: string } | null;
  /** True when the client awarded the reward locally because sync failed. */
  offline?: boolean;
};

export type ProgressUpdate = {
  profile: PublicProfile;
  reward: ProgressReward;
};

function toMissionEvent(event: ProgressEvent): MissionEvent {
  switch (event.type) {
    case 'run':
      return {
        type: 'run',
        summary: summarizeRun(event.outcomes, event.grade),
      };
    case 'publish_vault':
      return { type: 'publish_vault' };
    case 'plant_trap':
      return { type: 'plant_trap' };
    case 'raid_vault':
      return { type: 'raid_vault', cleared: event.cleared };
  }
}

export function applyProgressEvent(
  current: PlayerProfile,
  event: ProgressEvent
): { profile: PlayerProfile; reward: ProgressReward } {
  const profile = normalizePlayerProfile(current, event.dayKey);
  const rankBefore = getRankInfo(profile.xp);
  const summary =
    event.type === 'run'
      ? summarizeRun(event.outcomes, event.grade)
      : null;

  const firstToday =
    event.type === 'run' && profile.lastPlayedDayKey !== event.dayKey;

  let rawRunXp = 0;
  let runXp = 0;
  let xpAwards: XpAward[] = [];
  let isPersonalBest = false;
  const dayBest = profile.xpDayKey === event.dayKey ? profile.xpDayBest : 0;

  if (event.type === 'run') {
    const rawAwards = getRunXpAwards(
      event.outcomes,
      event.grade,
      event.streak,
      firstToday
    );
    rawRunXp = sumXp(rawAwards);
    isPersonalBest = event.score > profile.bestScore;
    if (firstToday || isPersonalBest || rawRunXp > dayBest) {
      const improvementBonus = !firstToday && isPersonalBest ? 25 : 0;
      runXp = Math.max(0, rawRunXp - dayBest) + improvementBonus;
      if (firstToday) {
        xpAwards = rawAwards;
      } else if (runXp > 0) {
        xpAwards = [
          {
            label: isPersonalBest ? 'New personal best' : 'Better route today',
            xp: runXp,
          },
        ];
      }
    }
  }

  const missionEvent = toMissionEvent(event);

  const missionResult = applyMissionProgress(profile.missions, missionEvent);

  const achievementResult = evaluateAchievements({
    unlocked: profile.achievements,
    ...(summary ? { run: summary } : {}),
    ...(event.type === 'run' ? { streak: event.streak } : {}),
    ...(event.type === 'publish_vault'
      ? { event: 'publish_vault' as const }
      : {}),
    ...(event.type === 'plant_trap' ? { event: 'plant_trap' as const } : {}),
    ...(event.type === 'raid_vault'
      ? { event: 'raid_vault' as const, raidCleared: event.cleared }
      : {}),
  });

  const xpEarned =
    runXp + missionResult.xpEarned + achievementResult.xpEarned;
  const nextXp = profile.xp + xpEarned;

  const nextProfile: PlayerProfile = {
    ...profile,
    xp: nextXp,
    achievements: achievementResult.unlockedMap,
    missionsDayKey: event.dayKey,
    missions: missionResult.missions,
    trapsPlanted:
      profile.trapsPlanted + (event.type === 'plant_trap' ? 1 : 0),
    vaultsPublished:
      profile.vaultsPublished + (event.type === 'publish_vault' ? 1 : 0),
    raidClears:
      profile.raidClears +
      (event.type === 'raid_vault' && event.cleared ? 1 : 0),
    ...(event.type === 'run'
      ? {
          bestScore: Math.max(profile.bestScore, event.score),
          bestGrade: betterGrade(profile.bestGrade, event.grade),
          bestMoves:
            summary?.escaped && event.moves > 0
              ? profile.bestMoves === null
                ? event.moves
                : Math.min(profile.bestMoves, event.moves)
              : profile.bestMoves,
          totalRuns: profile.totalRuns + 1,
          totalEscapes:
            profile.totalEscapes + (summary?.escaped ? 1 : 0),
          lastPlayedDayKey: event.dayKey,
          xpDayKey: event.dayKey,
          xpDayBest: Math.max(dayBest, rawRunXp),
        }
      : {}),
  };

  const rankAfter = getRankInfo(nextProfile.xp);
  const milestone =
    event.type === 'run' && firstToday
      ? getStreakMilestone(event.streak)
      : null;

  return {
    profile: nextProfile,
    reward: {
      xpEarned,
      xpAwards,
      missionXp: missionResult.xpEarned,
      achievementXp: achievementResult.xpEarned,
      missions: missionResult.missions,
      newlyCompletedMissions: missionResult.newlyCompleted,
      newlyUnlockedAchievements: achievementResult.newlyUnlocked,
      rankBefore,
      rankAfter,
      leveledUp: rankAfter.level > rankBefore.level,
      isPersonalBest,
      bestScore: nextProfile.bestScore,
      streakMilestone: milestone ? { label: milestone.label } : null,
    },
  };
}
