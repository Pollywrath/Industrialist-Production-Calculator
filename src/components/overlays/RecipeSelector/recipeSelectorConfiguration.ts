import type { RecipeComputeHelpers, SpecialRecipe } from '../../../types/specialRecipes';
import type { GameVersion } from '../../../data/gameVersions';
import type { HandleDataType, Recipe } from '../../../types/data';
import { resolveActiveRecipe } from '../../../data/lookup';
import { isProductEntryMatch } from './productMatch';

const disconnectedHelpers: RecipeComputeHelpers = {
  resolveProduct: () => '',
  hasConnection: () => false,
  getFlowRate: () => 0,
  flowRatesResolved: true,
  machineCount: 1,
};

export function getRecipeSelectorConfiguration(
  specialRecipe: SpecialRecipe | null | undefined,
  productId: string | null,
  requestedRate: number | null,
): { settings: Record<string, unknown>; machineCount?: number } | undefined {
  const configuration = specialRecipe?.configureRecipeSelector?.(productId, requestedRate);
  if (configuration) return configuration;
  const settings = productId ? specialRecipe?.resolveSettings?.(productId) : undefined;
  return settings ? { settings } : undefined;
}

export function matchesRecipeSelectorConnection(
  recipe: Recipe,
  specialRecipe: SpecialRecipe | undefined,
  productId: string,
  sourceSide: 'input' | 'output',
  handleType: HandleDataType | '' | null,
  requestedRate: number | null,
  version: GameVersion,
): boolean {
  const configuration = getRecipeSelectorConfiguration(specialRecipe, productId, requestedRate);
  const resolved = configuration
    ? (resolveActiveRecipe(recipe.id, configuration.settings, undefined, disconnectedHelpers, {
        gameVersion: version,
      }) ?? recipe)
    : recipe;
  const entries = sourceSide === 'input' ? resolved.outputs : resolved.inputs;
  return entries.some((entry) => isProductEntryMatch(entry, productId, handleType));
}
