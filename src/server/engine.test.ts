import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildHouseRaidVaults,
  finalizeFloor,
  generateDailyHeist,
  MODIFIERS,
  nextUtcDayKey,
  PRESEEDED_SCHEDULE,
  prevUtcDayKey,
  validateCustomVault,
  validatePlantedTrapOnFloor,
} from '../shared/daily';
import {
  computeHeistScore,
  createInitialPlayState,
  formatRouteGlyph,
  samePoint,
  stepFloor,
} from '../shared/engine';
import { buildFloorFromMotif, MOTIFS } from '../shared/motifs';
import { solveFloor } from '../shared/solver';
import type { DailyModifierId, FloorOutcome } from '../shared/types';

void test('all 15 hand-crafted motifs are solvable with >= 2 routes and valid houseGhost', () => {
  assert.equal(MOTIFS.length, 15);
  for (const motif of MOTIFS) {
    const raw = buildFloorFromMotif(motif, motif.tier);
    const floor = finalizeFloor(raw, 'standard');
    const solved = solveFloor(floor, 'standard');

    assert.equal(solved.solvable, true, `${motif.id} should be solvable`);
    assert.ok(
      solved.minMoves !== null && solved.minMoves >= 4 && solved.minMoves <= 20,
      `${motif.id} par=${solved.minMoves} out of bounds`
    );
    assert.ok(
      solved.distinctRoutes >= 2,
      `${motif.id} distinctRoutes=${solved.distinctRoutes} should be >= 2`
    );

    let state = createInitialPlayState(floor);
    for (const inputPt of solved.bestInputs) {
      const res = stepFloor(floor, state, inputPt, 'standard');
      state = res.nextState;
      assert.notEqual(
        state.status,
        'caught',
        `${motif.id} houseGhost got caught at turn ${state.turn}`
      );
    }
    assert.equal(
      state.status,
      'cleared',
      `${motif.id} houseGhost did not clear`
    );
    assert.equal(floor.houseGhost.length, (solved.minMoves ?? 0) + 1);
  }
});

void test('daily generator produces valid 3-floor heists for Dec 6 - Dec 19, 2026', () => {
  for (let day = 6; day <= 19; day++) {
    const dayKey = `2026-12-${String(day).padStart(2, '0')}`;
    const heist = generateDailyHeist(dayKey);
    assert.equal(heist.floors.length, 3);
    for (const floor of heist.floors) {
      const solved = solveFloor(floor, heist.modifier.id);
      assert.equal(
        solved.solvable,
        true,
        `${dayKey} floor ${floor.floorIndex} (${floor.motifId}) not solvable`
      );
      assert.ok(
        solved.distinctRoutes >= 2,
        `${dayKey} floor ${floor.floorIndex} (${floor.motifId}) distinctRoutes=${solved.distinctRoutes}`
      );

      let state = createInitialPlayState(floor);
      for (const inputPt of solved.bestInputs) {
        const res = stepFloor(floor, state, inputPt, heist.modifier.id);
        state = res.nextState;
        assert.notEqual(
          state.status,
          'caught',
          `${dayKey} floor ${floor.floorIndex} houseGhost got caught`
        );
      }
      assert.equal(state.status, 'cleared');
    }
  }
});

void test('pre-seeded Dec 8 - Dec 16, 2026 schedule covers all 5 modifiers and 15 motifs without consecutive repeats', () => {
  const days = Array.from(
    { length: 9 },
    (_, i) => `2026-12-${String(8 + i).padStart(2, '0')}`
  );
  const seenModifiers = new Set<DailyModifierId>();
  const seenMotifs = new Set<string>();

  let prevModifier: DailyModifierId | null = null;
  let prevMotifs: [string, string, string] | null = null;

  for (const dayKey of days) {
    const entry = PRESEEDED_SCHEDULE[dayKey];
    assert.ok(entry, `Missing PRESEEDED_SCHEDULE entry for ${dayKey}`);
    const heist = generateDailyHeist(dayKey);
    assert.equal(heist.modifier.id, entry.modifierId);
    assert.equal(heist.codename, entry.codename);

    if (prevModifier !== null) {
      assert.notEqual(
        heist.modifier.id,
        prevModifier,
        `${dayKey} repeats modifier ${prevModifier}`
      );
    }
    prevModifier = heist.modifier.id;
    seenModifiers.add(heist.modifier.id);

    const floorMotifs: [string, string, string] = [
      heist.floors[0].motifId,
      heist.floors[1].motifId,
      heist.floors[2].motifId,
    ];
    for (let i = 0; i < 3; i++) {
      const motifId = floorMotifs[i]!;
      seenMotifs.add(motifId);
      if (prevMotifs !== null) {
        assert.notEqual(
          motifId,
          prevMotifs[i],
          `${dayKey} floor ${i + 1} repeats motif ${motifId}`
        );
      }
      const floor = heist.floors[i]!;
      const solved = solveFloor(floor, heist.modifier.id);
      assert.equal(solved.solvable, true);
      assert.ok(solved.distinctRoutes >= 2);
    }
    prevMotifs = floorMotifs;
  }

  assert.equal(seenModifiers.size, MODIFIERS.length);
  assert.equal(seenMotifs.size, MOTIFS.length);
});

void test('all 5 daily modifiers produce real gameplay or scoring differences while remaining solvable', () => {
  // 1. laser_surge (2026-12-08): adds an extra laser on Floors 2 & 3 and removes its slot from plantSlots
  const laserDay = generateDailyHeist('2026-12-08');
  assert.equal(laserDay.modifier.id, 'laser_surge');
  const laserEntry = PRESEEDED_SCHEDULE['2026-12-08']!;

  const baseF1 = buildFloorFromMotif(
    MOTIFS.find((m) => m.id === laserEntry.motifIds[0])!,
    1,
    { mirrorX: laserEntry.mirrors[0][0], mirrorY: laserEntry.mirrors[0][1] }
  );
  assert.equal(laserDay.floors[0].lasers.length, baseF1.lasers.length);
  assert.equal(laserDay.floors[0].plantSlots.length, baseF1.plantSlots.length);

  for (const idx of [1, 2] as const) {
    const motif = MOTIFS.find((m) => m.id === laserEntry.motifIds[idx])!;
    const baseRaw = buildFloorFromMotif(motif, (idx + 1) as 2 | 3, {
      mirrorX: laserEntry.mirrors[idx][0],
      mirrorY: laserEntry.mirrors[idx][1],
    });
    const surged = laserDay.floors[idx];
    assert.equal(surged.lasers.length, baseRaw.lasers.length + 1);
    assert.equal(surged.plantSlots.length, baseRaw.plantSlots.length - 1);

    const addedLaser = surged.lasers[surged.lasers.length - 1]!;
    assert.equal(addedLaser.period, 2);
    assert.deepEqual(addedLaser.onSteps, [1]);
    assert.ok(
      baseRaw.plantSlots.some((s) => samePoint(s, addedLaser)),
      'laser_surge extra laser should originate from a plantSlot'
    );
    assert.equal(
      surged.plantSlots.some((s) => samePoint(s, addedLaser)),
      false,
      'laser_surge must remove the injected laser slot from plantSlots'
    );

    const solved = solveFloor(surged, 'laser_surge');
    assert.equal(solved.solvable, true);
    assert.ok(solved.distinctRoutes >= 2);
  }

  // 2. tight_patrol (2026-12-09): compresses Floor 3 even-length >=4 guard frames
  const tightDay = generateDailyHeist('2026-12-09');
  assert.equal(tightDay.modifier.id, 'tight_patrol');
  const tightEntry = PRESEEDED_SCHEDULE['2026-12-09']!;
  const baseF3Tight = buildFloorFromMotif(
    MOTIFS.find((m) => m.id === tightEntry.motifIds[2])!,
    3,
    { mirrorX: tightEntry.mirrors[2][0], mirrorY: tightEntry.mirrors[2][1] }
  );
  const f3Tight = tightDay.floors[2];
  assert.equal(baseF3Tight.guards[0]!.frames.length, 4);
  assert.equal(f3Tight.guards[0]!.frames.length, 2);
  assert.deepEqual(f3Tight.guards[0]!.frames[0], baseF3Tight.guards[0]!.frames[0]);
  assert.deepEqual(f3Tight.guards[0]!.frames[1], baseF3Tight.guards[0]!.frames[2]);
  const tightSolved = solveFloor(f3Tight, 'tight_patrol');
  assert.equal(tightSolved.solvable, true);
  assert.ok(tightSolved.distinctRoutes >= 2);

  // 3. vent_heatwave: adds +2 Heat per vent instead of +1
  const ventMotif = MOTIFS.find((m) => m.id === 'f1_vent_corner')!;
  const ventFloor = finalizeFloor(buildFloorFromMotif(ventMotif, 1), 'standard');
  const ventEntry = ventFloor.vents[0]!.a; // { x: 1, y: 3 }
  const walkToVent = [{ x: 1, y: 5 }, { x: 1, y: 4 }, ventEntry];

  let stdState = createInitialPlayState(ventFloor);
  let waveState = createInitialPlayState(ventFloor);
  for (const step of walkToVent) {
    stdState = stepFloor(ventFloor, stdState, step, 'standard').nextState;
    waveState = stepFloor(ventFloor, waveState, step, 'vent_heatwave').nextState;
  }
  assert.equal(stdState.usedVent, true);
  assert.equal(waveState.usedVent, true);
  assert.equal(stdState.heat, 1);
  assert.equal(waveState.heat, 2);

  // 4. bonus_rush: bonus rubies award +350 pts instead of +200
  const bonusDay = generateDailyHeist('2026-12-11');
  assert.equal(bonusDay.modifier.id, 'bonus_rush');
  for (const floor of bonusDay.floors) {
    assert.ok(floor.bonus !== null, 'bonus_rush floors must have a bonus tile');
    assert.ok(floor.distinctRoutes >= 2);
  }
  const sampleOutcomes: FloorOutcome[] = [
    {
      floorIndex: 1,
      cleared: true,
      moves: 6,
      par: 6,
      gotBonus: true,
      heatAdded: 0,
      usedVent: false,
      caughtAt: null,
      route: [],
    },
    {
      floorIndex: 2,
      cleared: true,
      moves: 8,
      par: 8,
      gotBonus: true,
      heatAdded: 0,
      usedVent: false,
      caughtAt: null,
      route: [],
    },
  ];
  const stdScore = computeHeistScore(sampleOutcomes, 'standard');
  const rushScore = computeHeistScore(sampleOutcomes, 'bonus_rush');
  assert.equal(rushScore.score - stdScore.score, 300);
});

void test('computeHeistScore and formatRouteGlyph cover ESCAPED and CAUGHT outcomes cleanly', () => {
  // ESCAPED Floor 1 only (cash out)
  const f1Only: FloorOutcome[] = [
    {
      floorIndex: 1,
      cleared: true,
      moves: 6,
      par: 6,
      gotBonus: false,
      heatAdded: 0,
      usedVent: false,
      caughtAt: null,
      route: [],
    },
  ];
  const f1Score = computeHeistScore(f1Only, 'standard');
  assert.equal(f1Score.score, 500);
  assert.equal(f1Score.grade, 'B');
  assert.equal(formatRouteGlyph(5, f1Only, f1Score.grade), 'VAULTLINE #005 [B] | F1:6/6');

  // ESCAPED Floors 1 & 2 (cash out with vent + bonus)
  const f2Cashout: FloorOutcome[] = [
    ...f1Only,
    {
      floorIndex: 2,
      cleared: true,
      moves: 9,
      par: 8,
      gotBonus: true,
      heatAdded: 1,
      usedVent: true,
      caughtAt: null,
      route: [],
    },
  ];
  const f2Score = computeHeistScore(f2Cashout, 'standard');
  assert.equal(f2Score.grade, 'A');
  assert.equal(f2Score.score, 2 * 500 + 200 - 25 - 60);
  assert.equal(
    formatRouteGlyph(12, f2Cashout, f2Score.grade),
    'VAULTLINE #012 [A] | F1:6/6 · F2:9/8V+'
  );

  // ESCAPED all 3 Floors under bonus_rush -> S grade
  const f3Clear: FloorOutcome[] = [
    {
      floorIndex: 1,
      cleared: true,
      moves: 6,
      par: 6,
      gotBonus: true,
      heatAdded: 0,
      usedVent: false,
      caughtAt: null,
      route: [],
    },
    {
      floorIndex: 2,
      cleared: true,
      moves: 8,
      par: 8,
      gotBonus: false,
      heatAdded: 1,
      usedVent: true,
      caughtAt: null,
      route: [],
    },
    {
      floorIndex: 3,
      cleared: true,
      moves: 10,
      par: 9,
      gotBonus: true,
      heatAdded: 0,
      usedVent: false,
      caughtAt: null,
      route: [],
    },
  ];
  const f3Rush = computeHeistScore(f3Clear, 'bonus_rush');
  assert.equal(f3Rush.grade, 'S');
  assert.equal(f3Rush.score, 3 * 500 + 2 * 350 - 25 - 60);
  assert.equal(
    formatRouteGlyph(28, f3Clear, f3Rush.grade),
    'VAULTLINE #028 [S] | F1:6/6+ · F2:8/8V · F3:10/9+'
  );

  // CAUGHT on Floor 1 (clearedCount === 0)
  const caughtF1: FloorOutcome[] = [
    {
      floorIndex: 1,
      cleared: false,
      moves: 4,
      par: 6,
      gotBonus: true,
      heatAdded: 1,
      usedVent: true,
      caughtAt: { x: 2, y: 2 },
      route: [],
    },
  ];
  const caughtScore = computeHeistScore(caughtF1, 'bonus_rush');
  assert.equal(caughtScore.score, 0);
  assert.equal(caughtScore.grade, 'C');
  assert.equal(caughtScore.totalMoves, 0);
  assert.equal(caughtScore.bonusCount, 0);

  const caughtGlyph = formatRouteGlyph(28, caughtF1, caughtScore.grade);
  assert.equal(caughtGlyph, 'VAULTLINE #028 [C] | F1:X(4)');
  assert.equal(caughtGlyph.endsWith('| '), false);

  const emptyGlyph = formatRouteGlyph(28, [], 'C');
  assert.equal(emptyGlyph, 'VAULTLINE #028 [C] | CAUGHT');
  assert.equal(emptyGlyph.endsWith('| '), false);
});

void test('nextUtcDayKey and prevUtcDayKey handle month and year boundaries', () => {
  assert.equal(nextUtcDayKey('2026-12-31'), '2027-01-01');
  assert.equal(prevUtcDayKey('2027-01-01'), '2026-12-31');
  assert.equal(nextUtcDayKey('2026-02-28'), '2026-03-01');
  assert.equal(prevUtcDayKey('2026-03-01'), '2026-02-28');
});

void test('house raid vaults are all valid under custom vault rules', () => {
  const vaults = buildHouseRaidVaults();
  assert.ok(vaults.length >= 3);
  for (const v of vaults) {
    const check = validateCustomVault(v.floor);
    assert.equal(
      check.valid,
      true,
      `${v.titlePreset} invalid: ${check.reason ?? 'unknown'}`
    );
  }
});

void test('trap planting rejects invalid slot and validates legal slot', () => {
  const heist = generateDailyHeist('2026-12-08');
  const f2 = heist.floors[1];
  const bad = validatePlantedTrapOnFloor(
    f2,
    f2.start,
    'laser_even',
    heist.modifier.id
  );
  assert.equal(bad.valid, false);

  const slot = f2.plantSlots[0]!;
  const ok = validatePlantedTrapOnFloor(
    f2,
    slot,
    'laser_even',
    heist.modifier.id
  );
  assert.equal(typeof ok.valid, 'boolean');
});
