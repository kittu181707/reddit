import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyProgressEvent,
  buildLeaderboard,
  buildPublicProfile,
  defaultPlayerProfile,
  getDailyMissionDefs,
  getRankInfo,
  parsePlayerProfile,
  playerProfileFromPublic,
  upsertLeaderboard,
  type LeaderboardRecord,
} from '../shared/gamification';
import type { FloorOutcome } from '../shared/types';

const DAY_KEY = '2026-12-08';

function cleanOutcomes(): FloorOutcome[] {
  return [
    {
      floorIndex: 1,
      cleared: true,
      moves: 8,
      par: 10,
      gotBonus: true,
      heatAdded: 0,
      usedVent: false,
      caughtAt: null,
      route: [],
    },
    {
      floorIndex: 2,
      cleared: true,
      moves: 9,
      par: 10,
      gotBonus: false,
      heatAdded: 0,
      usedVent: false,
      caughtAt: null,
      route: [],
    },
    {
      floorIndex: 3,
      cleared: true,
      moves: 10,
      par: 10,
      gotBonus: true,
      heatAdded: 0,
      usedVent: false,
      caughtAt: null,
      route: [],
    },
  ];
}

void test('rank thresholds and next-rank hooks stay consistent', () => {
  const rookie = getRankInfo(0);
  assert.equal(rookie.level, 1);
  assert.equal(rookie.title, 'Rookie');
  assert.equal(rookie.nextTitle, 'Pickpocket');
  assert.equal(rookie.nextLevelXp, 250);

  const pickpocket = getRankInfo(300);
  assert.equal(pickpocket.level, 2);
  assert.equal(pickpocket.xpIntoLevel, 50);
  assert.ok(pickpocket.progress > 0 && pickpocket.progress < 1);

  const legend = getRankInfo(99999);
  assert.equal(legend.level, 6);
  assert.equal(legend.nextLevelXp, null);
  assert.equal(legend.progress, 1);
});

void test('a first clean S run banks XP, missions, badges, and a personal best', () => {
  const outcomes = cleanOutcomes();
  const { profile, reward } = applyProgressEvent(
    defaultPlayerProfile(DAY_KEY),
    {
      type: 'run',
      dayKey: DAY_KEY,
      outcomes,
      grade: 'S',
      streak: 3,
      score: 1800,
      moves: 27,
    }
  );

  assert.ok(reward.xpEarned > 0);
  assert.equal(reward.leveledUp, true);
  assert.equal(reward.isPersonalBest, true);
  assert.equal(reward.bestScore, 1800);
  assert.equal(
    reward.xpEarned,
    reward.xpAwards.reduce((sum, award) => sum + award.xp, 0) +
      reward.missionXp +
      reward.achievementXp
  );
  assert.ok(
    reward.newlyUnlockedAchievements.some(
      (achievement) => achievement.id === 'first_escape'
    )
  );
  assert.ok(
    reward.newlyUnlockedAchievements.some(
      (achievement) => achievement.id === 'streak_3'
    )
  );
  assert.ok(reward.newlyCompletedMissions.length >= 1);
  assert.equal(profile.bestGrade, 'S');
  assert.equal(profile.bestMoves, 27);
  assert.equal(profile.totalRuns, 1);
  assert.equal(profile.totalEscapes, 1);
  assert.equal(profile.missionsDayKey, DAY_KEY);
  assert.ok(profile.achievements.first_escape);
});

void test('replaying the same score does not farm XP, but a better run can', () => {
  const outcomes = cleanOutcomes();
  const first = applyProgressEvent(defaultPlayerProfile(DAY_KEY), {
    type: 'run',
    dayKey: DAY_KEY,
    outcomes,
    grade: 'S',
    streak: 3,
    score: 1800,
    moves: 27,
  });

  const replay = applyProgressEvent(first.profile, {
    type: 'run',
    dayKey: DAY_KEY,
    outcomes,
    grade: 'S',
    streak: 3,
    score: 1800,
    moves: 27,
  });
  assert.equal(replay.reward.xpEarned, 0);
  assert.equal(replay.profile.xp, first.profile.xp);

  const betterOutcomes = cleanOutcomes().map((outcome) => ({
    ...outcome,
    moves: Math.max(1, outcome.moves - 2),
  }));
  const better = applyProgressEvent(replay.profile, {
    type: 'run',
    dayKey: DAY_KEY,
    outcomes: betterOutcomes,
    grade: 'S',
    streak: 3,
    score: 1900,
    moves: 21,
  });
  assert.equal(better.reward.isPersonalBest, true);
  assert.ok(better.reward.xpEarned > 0);
  assert.equal(better.profile.bestScore, 1900);
  assert.equal(better.profile.bestMoves, 21);
});

void test('community actions unlock their badges exactly once', () => {
  const published = applyProgressEvent(defaultPlayerProfile(DAY_KEY), {
    type: 'publish_vault',
    dayKey: DAY_KEY,
  });
  assert.ok(
    published.reward.newlyUnlockedAchievements.some(
      (achievement) => achievement.id === 'architect'
    )
  );

  const planted = applyProgressEvent(published.profile, {
    type: 'plant_trap',
    dayKey: DAY_KEY,
  });
  assert.ok(
    planted.reward.newlyUnlockedAchievements.some(
      (achievement) => achievement.id === 'saboteur'
    )
  );

  const raided = applyProgressEvent(planted.profile, {
    type: 'raid_vault',
    dayKey: DAY_KEY,
    cleared: true,
  });
  assert.ok(
    raided.reward.newlyUnlockedAchievements.some(
      (achievement) => achievement.id === 'raider'
    )
  );

  const again = applyProgressEvent(raided.profile, {
    type: 'publish_vault',
    dayKey: DAY_KEY,
  });
  assert.equal(again.reward.xpEarned, 0);
});

void test('daily mission set is deterministic, category-diverse, and resets by day', () => {
  const first = getDailyMissionDefs(DAY_KEY);
  const second = getDailyMissionDefs(DAY_KEY);
  assert.deepEqual(
    first.map((mission) => mission.id),
    second.map((mission) => mission.id)
  );
  assert.equal(first.length, 3);
  assert.equal(new Set(first.map((mission) => mission.category)).size, 3);

  const profile = defaultPlayerProfile(DAY_KEY);
  const nextDay = applyProgressEvent(profile, {
    type: 'publish_vault',
    dayKey: '2026-12-09',
  }).profile;
  assert.equal(nextDay.missionsDayKey, '2026-12-09');
});

void test('profile parsing clamps hostile values and drops unknown badges', () => {
  const parsed = parsePlayerProfile(
    JSON.stringify({
      xp: -50,
      missionsDayKey: '2020-01-01',
      missions: [{ id: 'grade_s', progress: 99 }],
      achievements: { first_escape: '2026-01-01', not_a_badge: 'x' },
      bestGrade: 'Z',
      bestScore: 'nope',
      bestMoves: -2,
      totalRuns: 3.9,
      totalEscapes: 1.2,
      lastPlayedDayKey: 7,
      xpDayKey: '2026-12-08',
      xpDayBest: 400,
    }),
    DAY_KEY
  );

  assert.equal(parsed.xp, 0);
  assert.equal(parsed.missionsDayKey, DAY_KEY);
  assert.equal(parsed.missions.length, 3);
  assert.equal(parsed.bestGrade, null);
  assert.equal(parsed.bestScore, 0);
  assert.equal(parsed.bestMoves, null);
  assert.equal(parsed.totalRuns, 3);
  assert.equal(parsed.totalEscapes, 1);
  assert.equal(parsed.lastPlayedDayKey, null);
  assert.equal(parsed.achievements.first_escape, '2026-01-01');
  assert.equal(parsed.achievements.not_a_badge, undefined);
  assert.equal(parsePlayerProfile('{bad json', DAY_KEY).xp, 0);
});

void test('public profiles rebuild into an offline-capable player profile', () => {
  const first = applyProgressEvent(defaultPlayerProfile(DAY_KEY), {
    type: 'run',
    dayKey: DAY_KEY,
    outcomes: cleanOutcomes(),
    grade: 'S',
    streak: 3,
    score: 1800,
    moves: 27,
  });
  const publicProfile = buildPublicProfile(first.profile, 3);
  const rebuilt = playerProfileFromPublic(publicProfile, DAY_KEY);

  assert.equal(rebuilt.xp, first.profile.xp);
  assert.equal(rebuilt.bestScore, first.profile.bestScore);
  assert.equal(rebuilt.missions.length, 3);
  assert.equal(rebuilt.missionsDayKey, DAY_KEY);
  assert.equal(
    rebuilt.achievements.first_escape,
    first.profile.achievements.first_escape
  );
  assert.equal(
    buildPublicProfile(rebuilt, 3).rank.level,
    publicProfile.rank.level
  );
});

void test('leaderboard sorts by score then moves and keeps the best run', () => {
  const records: LeaderboardRecord[] = [
    {
      username: 'Alpha',
      userKey: 'u1',
      score: 1200,
      grade: 'A',
      moves: 30,
      dayKey: DAY_KEY,
    },
    {
      username: 'Bravo',
      userKey: 'u2',
      score: 1500,
      grade: 'S',
      moves: 26,
      dayKey: DAY_KEY,
    },
    {
      username: 'Charlie',
      userKey: 'u3',
      score: 1500,
      grade: 'S',
      moves: 24,
      dayKey: DAY_KEY,
    },
  ];

  const top = buildLeaderboard(records, 'u2', 2);
  assert.equal(top.length, 2);
  assert.equal(top[0]!.username, 'Charlie');
  assert.equal(top[1]!.username, 'Bravo');
  assert.equal(top[1]!.isCurrentUser, true);

  const best = upsertLeaderboard(records, {
    username: 'Alpha',
    userKey: 'u1',
    score: 900,
    grade: 'B',
    moves: 20,
    dayKey: DAY_KEY,
  });
  assert.equal(
    best.find((record) => record.userKey === 'u1')?.score,
    1200
  );
});
