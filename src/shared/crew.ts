import type { VaultLayout } from './layout';
import { PRESET_VAULT_TITLES } from './layout';
import {
  generateDailyVault,
  validateDailyMetrics,
  validateVaultForPublish,
  type Difficulty,
} from './race';
import type { PublicUser } from './raceApi';
import type { Point } from './types';

export type CrewVault = {
  id: string;
  title: string;
  author: PublicUser;
  layout: VaultLayout;
  solution: Point[];
  solutionRoute: Point[];
  difficulty: Difficulty;
  par: number;
  metrics: {
    optimalSolutions: number;
    nearOptimalSolutions: number;
    decoyBranches: number;
  };
  hash: string;
};

const CREW_AUTHOR: PublicUser = {
  id: 'crew_vaultline',
  username: 'VaultlineCrew',
};

const seeds = [
  ['2026-11-01', 1],
  ['2026-11-02', 2],
  ['2026-11-03', 3],
  ['2026-11-04', 4],
  ['2026-11-05', 5],
  ['2026-11-06', 6],
  ['2026-11-07', 7],
  ['2026-11-08', 8],
  ['2026-11-09', 9],
  ['2026-11-10', 10],
] as const;

let cached: CrewVault[] | null = null;

export function crewVaults(): CrewVault[] {
  if (cached) return cached;
  const vaults: CrewVault[] = [];
  for (const [day, salt] of seeds) {
    const generated = generateDailyVault(day, salt);
    if (!generated) continue;
    if (validateDailyMetrics(generated)) continue;
    const publish = validateVaultForPublish(generated.layout);
    if (!publish.ok) continue;
    vaults.push({
      id: `crew_${String(vaults.length + 1).padStart(2, '0')}`,
      title:
        PRESET_VAULT_TITLES[(vaults.length + 2) % PRESET_VAULT_TITLES.length]!,
      author: CREW_AUTHOR,
      layout: generated.layout,
      solution: generated.metrics.bestInputs,
      solutionRoute: generated.metrics.bestRoute,
      difficulty: generated.metrics.difficulty ?? 'Hard',
      par: generated.metrics.par ?? 0,
      metrics: {
        optimalSolutions: generated.metrics.optimalSolutions,
        nearOptimalSolutions: generated.metrics.nearOptimalSolutions,
        decoyBranches: generated.metrics.decoyBranches,
      },
      hash: generated.hash,
    });
  }
  if (vaults.length !== seeds.length)
    throw new Error(
      `Crew vault verification failed: ${vaults.length}/${seeds.length} verified.`
    );
  cached = vaults;
  return vaults;
}

export function crewVault(id: string): CrewVault | null {
  return crewVaults().find((vault) => vault.id === id) ?? null;
}
