import type { GameDifficulty } from '../types/globalSettings';
import type { Research } from '../types/data';
import type { GameVersion } from './gameVersions';
import { getDifficultyRulesForVersion } from './versionManifest';

const blockedResearchCache = new WeakMap<readonly Research[], Map<string, Set<string>>>();

export function getResearchDependentsById(researches: readonly Research[]): Map<string, string[]> {
  const researchIds = new Set(researches.map((research) => research.id));
  const dependentsById = new Map<string, string[]>();
  for (const research of researches) dependentsById.set(research.id, []);
  for (const research of researches) {
    for (const prerequisiteId of research.prerequisites) {
      if (!researchIds.has(prerequisiteId)) continue;
      dependentsById.get(prerequisiteId)?.push(research.id);
    }
  }
  return dependentsById;
}

export function getBlockedResearchIds(
  version: GameVersion,
  difficulty: GameDifficulty,
  dependentsById: ReadonlyMap<string, readonly string[]>,
): Set<string> {
  const blocked = new Set<string>();
  const pending = [
    ...getDifficultyRulesForVersion(version, difficulty).research.blockedResearchSeeds,
  ];

  while (pending.length > 0) {
    const researchId = pending.pop();
    if (!researchId || blocked.has(researchId)) continue;
    blocked.add(researchId);
    pending.push(...(dependentsById.get(researchId) ?? []));
  }

  return blocked;
}

export function getBlockedResearchIdsForResearches(
  version: GameVersion,
  difficulty: GameDifficulty,
  researches: readonly Research[],
): Set<string> {
  let rulesByVersion = blockedResearchCache.get(researches);
  if (!rulesByVersion) {
    rulesByVersion = new Map();
    blockedResearchCache.set(researches, rulesByVersion);
  }

  const cacheKey = `${version}:${difficulty}`;
  const cached = rulesByVersion.get(cacheKey);
  if (cached) return cached;

  const blocked = getBlockedResearchIds(version, difficulty, getResearchDependentsById(researches));
  rulesByVersion.set(cacheKey, blocked);
  return blocked;
}

export function getInitialUnlockedResearchIds(
  version: GameVersion,
  difficulty: GameDifficulty,
  researches: readonly Research[],
): string[] {
  const rules = getDifficultyRulesForVersion(version, difficulty).research;
  if (rules.unlockAllResearch) return researches.map((research) => research.id);

  const existingIds = new Set(researches.map((research) => research.id));
  const blockedIds = getBlockedResearchIdsForResearches(version, difficulty, researches);
  return rules.alwaysUnlockedResearchIds.filter(
    (researchId) => existingIds.has(researchId) && !blockedIds.has(researchId),
  );
}
