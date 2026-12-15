import { getAllRecipes, getAllResearches, getMachine, isMachineUnlocked } from '../data/lookup';
import { getBlockedResearchIdsForResearches } from '../data/researchRules';
import { getDifficultyRulesForVersion } from '../data/versionManifest';
import type { Machine, Recipe } from '../types/data';
import type { GlobalSettings } from '../stores/useGlobalSettingsStore';

export function machineUsesBlockedResearch(
  machineId: string,
  blockedIds: ReadonlySet<string>,
  getMachineById: (id: string) => Machine | undefined,
) {
  const visited = new Set<string>();
  let currentMachineId: string | undefined = machineId;
  while (currentMachineId && currentMachineId !== 'none' && !visited.has(currentMachineId)) {
    visited.add(currentMachineId);
    const machine = getMachineById(currentMachineId);
    if (!machine) return false;
    if (machine.research && blockedIds.has(machine.research)) return true;
    currentMachineId = machine.variant;
  }
  return false;
}

function getMachineChain(machine: Machine, version: GlobalSettings['gameVersion']): Machine[] {
  const chain: Machine[] = [];
  const visited = new Set<string>();
  let current: Machine | undefined = machine;
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    chain.push(current);
    current =
      current.variant && current.variant !== 'none'
        ? getMachine(current.variant, version)
        : undefined;
  }
  return chain;
}

export function isMachineUnavailableByDifficulty(
  machineId: string,
  settings: GlobalSettings,
): boolean {
  const rules = getDifficultyRulesForVersion(settings.gameVersion, settings.difficulty);
  if (rules.machineAccess.allMachinesAvailable) return false;

  const machine = getMachine(machineId, settings.gameVersion);
  if (!machine) return false;

  const chain = getMachineChain(machine, settings.gameVersion);
  if (chain.some((entry) => entry.availability?.unavailableIn?.includes(settings.difficulty))) {
    return true;
  }
  if (rules.research.unlockAllResearch) return false;

  const blockedResearchIds = getBlockedResearchIdsForResearches(
    settings.gameVersion,
    settings.difficulty,
    getAllResearches(settings.gameVersion),
  );
  return machineUsesBlockedResearch(machineId, blockedResearchIds, (id) =>
    getMachine(id, settings.gameVersion),
  );
}

export function isMachineAllowedByDifficulty(machine: Machine, settings: GlobalSettings): boolean {
  const rules = getDifficultyRulesForVersion(settings.gameVersion, settings.difficulty);
  if (rules.machineAccess.allMachinesAvailable) return true;
  if (isMachineUnavailableByDifficulty(machine.id, settings)) return false;

  const oreNodesEnabled = rules.worldSettings.forced.oreNodesEnabled ?? settings.oreNodesEnabled;
  const chain = getMachineChain(machine, settings.gameVersion);
  const isSandbox = settings.difficulty === 'sandbox' || settings.difficulty === 'sandbox_plus';

  if (
    chain.some(
      (entry) =>
        (entry.availability?.requiresOreNodesEnabled && !oreNodesEnabled) ||
        (entry.sandboxPlusOnly && settings.difficulty !== 'sandbox_plus') ||
        (entry.sandboxOnly && !isSandbox),
    )
  ) {
    return false;
  }

  const showVariantsAndLimited =
    settings.showVariantLimited || rules.machineAccess.forceVariantsAndLimited;
  const isVariant = !!machine.variant && machine.variant !== 'none';
  if (!showVariantsAndLimited && (isVariant || machine.limited)) return false;

  return true;
}

export function isMachineAvailable(
  machine: Machine,
  settings: GlobalSettings,
  unlockedResearchIds = new Set(settings.unlockedResearchIds),
): boolean {
  if (!isMachineAllowedByDifficulty(machine, settings)) return false;

  const rules = getDifficultyRulesForVersion(settings.gameVersion, settings.difficulty);
  if (rules.research.unlockAllResearch) return true;
  return isMachineUnlocked(machine, unlockedResearchIds, settings.gameVersion);
}

export function isRecipeAvailable(
  recipe: Recipe,
  settings: GlobalSettings,
  unlockedResearchIds = new Set(settings.unlockedResearchIds),
): boolean {
  const machine = getMachine(recipe.machine_id, settings.gameVersion);
  return !machine || isMachineAvailable(machine, settings, unlockedResearchIds);
}

export function isRecipeAvailableForAutomation(
  recipe: Recipe,
  settings: GlobalSettings,
  unlockedResearchIds = new Set(settings.unlockedResearchIds),
): boolean {
  const machine = getMachine(recipe.machine_id, settings.gameVersion);
  return (
    (!machine || !machine.requiresManualOperation) &&
    isRecipeAvailable(recipe, settings, unlockedResearchIds)
  );
}

function filterAvailableRecipes(
  settings: GlobalSettings,
  isAvailable: (
    recipe: Recipe,
    settings: GlobalSettings,
    unlockedResearchIds: Set<string>,
  ) => boolean,
): Recipe[] {
  const unlockedResearchIds = new Set(settings.unlockedResearchIds);
  return getAllRecipes(settings.gameVersion).filter((recipe) =>
    isAvailable(recipe, settings, unlockedResearchIds),
  );
}

export function getAvailableRecipes(settings: GlobalSettings): Recipe[] {
  return filterAvailableRecipes(settings, isRecipeAvailable);
}

export function getAvailableAutomationRecipes(settings: GlobalSettings): Recipe[] {
  return filterAvailableRecipes(settings, isRecipeAvailableForAutomation);
}
