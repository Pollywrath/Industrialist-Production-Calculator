import type { HandleDataType, Recipe } from '../../../types/data';
import type { SpecialRecipe } from '../../../types/specialRecipes';
import { hasRecipePowerOutput } from '../../../utils/recipePower';
import {
  isEntryHandleTypeMatch,
  isPotentialHandleTypeMatch,
  isProductEntryMatch,
} from './productMatch';

const AMBIENT_TEMPERATURE_C = 18;

export interface RecipeProductFilterClassification {
  isProducer: boolean;
  isConsumer: boolean;
  isOutlet: boolean;
  isHeatPower: boolean;
}

export interface RecipeSelectorFilterState {
  filterProducers: boolean;
  filterConsumers: boolean;
  filterSellTrash: boolean;
  filterHeatPower: boolean;
}

/**
 * Classifies how a recipe participates with `selectedProductId` across the four
 * product-stage selector filters (`Producer`, `Consumer`, `Outlet`, `Power & Heat`).
 *
 * Linked pass-through streams (`product_link_id` shared by an input and output) and
 * thermal pass-through streams (heating/cooling the same product without transforming it)
 * belong to `Power & Heat` rather than material `Producer`/`Consumer`. Unlinked inputs
 * and outputs on mixed recipes (such as `r_boiler_01` consuming feed water and
 * producing steam alongside its linked coolant loop) still classify normally.
 */
export function classifyRecipeForProduct(
  recipe: Recipe,
  specialRecipe: SpecialRecipe | undefined,
  selectedProductId: string,
  preselectedHandleType: HandleDataType | '' | null = null,
): RecipeProductFilterClassification {
  const isSellTrash = !!recipe.isSellTrash;

  const isInputMatch = (entry: Recipe['inputs'][number]): boolean =>
    isProductEntryMatch(entry, selectedProductId, preselectedHandleType);
  const isOutputMatch = (entry: Recipe['outputs'][number]): boolean =>
    isProductEntryMatch(entry, selectedProductId, preselectedHandleType);

  const potentialProductCanUseHandle = isPotentialHandleTypeMatch(
    selectedProductId,
    preselectedHandleType,
  );

  const inputLinkIds = new Set(
    recipe.inputs.map((inp) => inp.product_link_id?.trim()).filter((id): id is string => !!id),
  );
  const passthroughLinkIds = new Set(
    recipe.outputs
      .map((out) => out.product_link_id?.trim())
      .filter((id): id is string => !!id && inputLinkIds.has(id)),
  );
  const isLinkedPassthrough = (entry: { product_link_id?: string }): boolean => {
    const linkId = entry.product_link_id?.trim();
    return !!linkId && passthroughLinkIds.has(linkId);
  };

  const matchingInputs = recipe.inputs
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => isInputMatch(entry));
  const matchingOutputs = recipe.outputs
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => isOutputMatch(entry));

  const unlinkedMatchingInputs = matchingInputs.filter(({ entry }) => !isLinkedPassthrough(entry));
  const unlinkedMatchingOutputs = matchingOutputs.filter(
    ({ entry }) => !isLinkedPassthrough(entry),
  );
  const linkedMatchingInputs = matchingInputs.filter(({ entry }) => isLinkedPassthrough(entry));
  const linkedMatchingOutputs = matchingOutputs.filter(({ entry }) => isLinkedPassthrough(entry));

  const hasSelectedPotentialInput =
    potentialProductCanUseHandle && !!recipe.potential_inputs?.includes(selectedProductId);
  const hasSelectedPotentialOutput =
    potentialProductCanUseHandle && !!recipe.potential_outputs?.includes(selectedProductId);

  const hasConcreteInputMatch = matchingInputs.length > 0;
  const hasConcreteOutputMatch = matchingOutputs.length > 0;
  const hasPotentialOnlyInput = !hasConcreteInputMatch && hasSelectedPotentialInput;
  const hasPotentialOnlyOutput = !hasConcreteOutputMatch && hasSelectedPotentialOutput;

  const isAllLinkedPassthroughRecipe =
    recipe.inputs.length > 0 &&
    recipe.outputs.length > 0 &&
    recipe.inputs.every(isLinkedPassthrough) &&
    recipe.outputs.every(isLinkedPassthrough);
  const isPureThermalPassthroughRecipe =
    !!specialRecipe?.autocompleteOnlyForTemperatureRequirements || isAllLinkedPassthroughRecipe;

  const hasExplicitUnlinkedInput = unlinkedMatchingInputs.some(
    ({ entry }) =>
      entry.product_id === selectedProductId &&
      isEntryHandleTypeMatch(entry, preselectedHandleType),
  );
  const hasExplicitUnlinkedOutput = unlinkedMatchingOutputs.some(
    ({ entry }) =>
      entry.product_id === selectedProductId &&
      isEntryHandleTypeMatch(entry, preselectedHandleType),
  );
  const hasThermalUnlinkedOutput = unlinkedMatchingOutputs.some(
    ({ entry }) =>
      entry.product_id === selectedProductId &&
      isEntryHandleTypeMatch(entry, preselectedHandleType) &&
      (entry.temperature ?? AMBIENT_TEMPERATURE_C) !== AMBIENT_TEMPERATURE_C,
  );
  const hasTemperatureInputSetting = unlinkedMatchingInputs.some(
    ({ entry, index }) =>
      entry.product_id === selectedProductId &&
      isEntryHandleTypeMatch(entry, preselectedHandleType) &&
      specialRecipe?.inputTemperatureSettings?.[index] !== undefined,
  );
  const isUnlinkedThermalPassthrough =
    hasExplicitUnlinkedInput &&
    hasExplicitUnlinkedOutput &&
    (hasThermalUnlinkedOutput || hasTemperatureInputSetting);

  const isLinkedThermalPassthrough =
    (linkedMatchingInputs.length > 0 && linkedMatchingOutputs.length > 0) ||
    (isPureThermalPassthroughRecipe &&
      (hasConcreteInputMatch ||
        hasConcreteOutputMatch ||
        hasSelectedPotentialInput ||
        hasSelectedPotentialOutput));

  const isThermalPassthroughForSelected =
    isLinkedThermalPassthrough || isUnlinkedThermalPassthrough;

  const producesUnlinkedMaterial =
    !isPureThermalPassthroughRecipe &&
    !isUnlinkedThermalPassthrough &&
    (unlinkedMatchingOutputs.length > 0 || hasPotentialOnlyOutput);
  const consumesUnlinkedMaterial =
    !isPureThermalPassthroughRecipe &&
    !isUnlinkedThermalPassthrough &&
    (unlinkedMatchingInputs.length > 0 || hasPotentialOnlyInput);

  const participatesInRecipe =
    hasConcreteInputMatch ||
    hasConcreteOutputMatch ||
    hasSelectedPotentialInput ||
    hasSelectedPotentialOutput;

  const consumesViaVariableInput = unlinkedMatchingInputs.some(({ entry }) => !!entry.variable);
  const consumesViaExplicitNonVariableInput = unlinkedMatchingInputs.some(
    ({ entry }) =>
      !entry.variable && entry.product_id !== 'any_item' && entry.product_id !== 'any_fluid',
  );

  const isPowerGenerator = hasRecipePowerOutput(recipe);

  return {
    isProducer: !isSellTrash && producesUnlinkedMaterial,
    isConsumer:
      consumesUnlinkedMaterial &&
      (!isSellTrash ||
        consumesViaExplicitNonVariableInput ||
        (hasSelectedPotentialInput && !consumesViaVariableInput)),
    isOutlet: isSellTrash && participatesInRecipe,
    isHeatPower: (isPowerGenerator && participatesInRecipe) || isThermalPassthroughForSelected,
  };
}

export function matchesRecipeSelectorFilters(
  classification: RecipeProductFilterClassification,
  filters: RecipeSelectorFilterState,
): boolean {
  return (
    (filters.filterProducers && classification.isProducer) ||
    (filters.filterConsumers && classification.isConsumer) ||
    (filters.filterSellTrash && classification.isOutlet) ||
    (filters.filterHeatPower && classification.isHeatPower)
  );
}
