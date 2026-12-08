import {
  caseNumberFor,
  generateDailyVault,
  validateDailyMetrics,
  type RaceVault,
} from './race';

export const SCHEDULE_START = '2026-12-08';
export const SCHEDULE_END = '2026-12-20';
export const SCHEDULE_DAYS = Array.from({ length: 13 }, (_, i) =>
  new Date(Date.parse(`${SCHEDULE_START}T00:00:00Z`) + i * 86400000)
    .toISOString()
    .slice(0, 10)
);

const cache = new Map<string, RaceVault>();
const used = new Set<string>();
let latest: RaceVault | undefined;

function nextDay(day: string, offset = 1): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + offset * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

function fallbackFrom(dayKey: string, previous: RaceVault): RaceVault {
  return {
    ...previous,
    dayKey,
    caseNumber: caseNumberFor(dayKey),
    fallback: true,
  };
}

function generateUnique(
  dayKey: string,
  hashes?: ReadonlySet<string>
): RaceVault | null {
  for (let salt = 0; salt < 5; salt++) {
    const candidate = generateDailyVault(dayKey, salt);
    if (!candidate) continue;
    if (validateDailyMetrics(candidate)) continue;
    if (hashes?.has(candidate.hash)) continue;
    return candidate;
  }
  return null;
}

export function prevalidateSchedule(): Array<{
  dayKey: string;
  vault: RaceVault;
  error: string | null;
}> {
  return SCHEDULE_DAYS.map((dayKey) => {
    const vault = vaultForDay(dayKey);
    const error = vault.fallback
      ? 'Fell back to the previous verified vault.'
      : validateDailyMetrics(vault);
    return { dayKey, vault, error };
  });
}

export function vaultForDay(dayKey: string): RaceVault {
  if (dayKey < SCHEDULE_START) {
    // Pre-launch previews must also fall back backward, never into the schedule.
    for (let offset = 0; offset >= -7; offset--) {
      const candidate = generateUnique(nextDay(dayKey, offset));
      if (candidate)
        return offset === 0 ? candidate : fallbackFrom(dayKey, candidate);
    }
  } else {
    // Advance in date order so a cold server and a warm server make the same
    // dedupe and fallback decisions regardless of which day is requested first.
    for (
      let day = latest ? nextDay(latest.dayKey) : SCHEDULE_START;
      day <= dayKey;
      day = nextDay(day)
    ) {
      const candidate = generateUnique(day, used);
      if (!candidate && !latest) break;
      const vault: RaceVault = candidate ?? fallbackFrom(day, latest!);
      cache.set(day, vault);
      used.add(vault.hash);
      latest = vault;
    }
    const cached = cache.get(dayKey);
    if (cached) return cached;
  }
  throw new Error(`No verified vault for ${dayKey}`);
}

export function scheduleHashes(): Array<{ dayKey: string; hash: string }> {
  return SCHEDULE_DAYS.map((dayKey) => ({
    dayKey,
    hash: vaultForDay(dayKey).hash,
  }));
}
