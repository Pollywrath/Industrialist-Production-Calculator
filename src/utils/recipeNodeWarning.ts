import { resolveActiveRecipe } from '../data/lookup';
import type { GameVersion } from '../data/gameVersions';
import { LEGACY_GAME_VERSION } from '../data/gameVersions';
import type { GlobalSettings } from '../stores/useGlobalSettingsStore';
import type { RecipeNodeType } from '../types/nodes';
import { isMachineUnavailableByDifficulty, machineUsesBlockedResearch } from './recipeAvailability';
import { requiresManualRecipeNodeVersionUpdate } from './recipeNodeVersion';

export { machineUsesBlockedResearch };

type RecipeNodeWarningInput = Pick<RecipeNodeType, 'id' | 'data'>;

function getRecipeAtVersion(node: RecipeNodeWarningInput, version: GameVersion) {
  return resolveActiveRecipe(node.data.recipeId, node.data.settings, node.id, undefined, {
    gameVersion: version,
  });
}

export function needsRecipeNodeWarningBackground(
  node: RecipeNodeWarningInput,
  settings: GlobalSettings,
) {
  const sourceVersion = node.data.gameVersion ?? LEGACY_GAME_VERSION;
  const sourceRecipe = getRecipeAtVersion(node, sourceVersion);
  const currentRecipe = getRecipeAtVersion(node, settings.gameVersion);
  const hasVersionWarning =
    !sourceRecipe ||
    !currentRecipe ||
    requiresManualRecipeNodeVersionUpdate(node, settings.gameVersion);
  if (hasVersionWarning || !currentRecipe) return true;

  return isMachineUnavailableByDifficulty(currentRecipe.machine_id, settings);
}
