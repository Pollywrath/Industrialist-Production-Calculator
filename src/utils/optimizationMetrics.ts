import { getMachine } from '../data/lookup';
import { getSpecialRecipe } from '../data/registry';
import type { Recipe } from '../types/data';
import type { GameVersion } from '../data/gameVersions';
import type { GlobalSettings } from '../types/globalSettings';
import { useFlowStore } from '../stores/useFlowStore';
import { useGlobalSettingsStore } from '../stores/useGlobalSettingsStore';
import { isRecipeNode } from '../types/nodes';
import { estimatePowerModelCount, getRecipePowerTotals } from './recipePower';

export interface RecipeOptimizationMetrics {
  powerUsePerMachine: number;
  pollutionPerMachine: number;
  machineCostPerWholeMachine: number;
  machineCostIndependentOfMachineCount: number;
  hasInfiniteMachineCost: boolean;
  modelCountPerWholeMachine: number;
  modelCountIndependentOfMachineCount: number;
  machineSpacePerWholeMachine: number;
  machineSpaceIndependentOfMachineCount: number;
}

function toNonnegativeFinite(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function toFinite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

export function resolveOptimizationSettings(
  recipeId: string,
  nodeSettings: Record<string, unknown> | undefined,
  version: GameVersion = useGlobalSettingsStore.getState().settings.gameVersion,
): Record<string, unknown> {
  const specialRecipe = getSpecialRecipe(recipeId, version);
  if (!specialRecipe) return { ...(nodeSettings ?? {}) };

  const defaultSettings: Record<string, unknown> = {};
  for (const [key, definition] of Object.entries(specialRecipe.settings)) {
    defaultSettings[key] = definition.default;
  }

  return {
    ...defaultSettings,
    ...(nodeSettings ?? {}),
  };
}

export function getRecipeOptimizationMetrics(
  recipe: Recipe,
  nodeSettings: Record<string, unknown> | undefined,
  globalSettings: GlobalSettings | undefined,
  nodeId?: string,
): RecipeOptimizationMetrics {
  const candidateNode = nodeId
    ? useFlowStore.getState().nodes.find((node) => node.id === nodeId)
    : undefined;
  const nodeVersion = isRecipeNode(candidateNode) ? candidateNode.data.gameVersion : undefined;
  const version =
    nodeVersion ??
    globalSettings?.gameVersion ??
    useGlobalSettingsStore.getState().settings.gameVersion;
  const specialRecipe = getSpecialRecipe(recipe.id, version);
  const resolvedSettings = resolveOptimizationSettings(recipe.id, nodeSettings, version);
  const machine = getMachine(recipe.machine_id, version);

  const machineCost = machine
    ? specialRecipe?.computeMachineCost
      ? specialRecipe.computeMachineCost(resolvedSettings, globalSettings, nodeId)
      : machine.cost
    : 0;
  const machineCostIndependent = specialRecipe?.computeMachineCostIndependentOfMachineCount
    ? specialRecipe.computeMachineCostIndependentOfMachineCount(
        resolvedSettings,
        globalSettings,
        nodeId,
      )
    : 0;

  const modelCount = specialRecipe?.computeModelCount
    ? specialRecipe.computeModelCount(resolvedSettings, globalSettings, nodeId)
    : 1 + 2 * recipe.inputs.length + 2 * recipe.outputs.length + estimatePowerModelCount(recipe);
  const modelCountIndependent = specialRecipe?.computeModelCountIndependentOfMachineCount
    ? specialRecipe.computeModelCountIndependentOfMachineCount(
        resolvedSettings,
        globalSettings,
        nodeId,
      )
    : 0;
  const machineSpace = specialRecipe?.computeMachineSpace
    ? specialRecipe.computeMachineSpace(resolvedSettings, globalSettings, nodeId)
    : machine
      ? machine.size.x * machine.size.y
      : 0;
  const machineSpaceIndependent = specialRecipe?.computeMachineSpaceIndependentOfMachineCount
    ? specialRecipe.computeMachineSpaceIndependentOfMachineCount(
        resolvedSettings,
        globalSettings,
        nodeId,
      )
    : 0;

  const powerIsConstant = recipe.powerIndependentOfMachineCount === true;
  const pollutionIsConstant =
    recipe.pollutionIndependentOfMachineCount === true ||
    specialRecipe?.pollutionIndependentOfMachineCount === true;
  const hasInfiniteMachineCost = machineCost === Infinity;

  return {
    powerUsePerMachine: powerIsConstant
      ? 0
      : toNonnegativeFinite(getRecipePowerTotals(recipe, 1).use),
    pollutionPerMachine: pollutionIsConstant ? 0 : Math.max(0, toFinite(recipe.pollution ?? 0)),
    machineCostPerWholeMachine: hasInfiniteMachineCost ? 0 : toNonnegativeFinite(machineCost),
    machineCostIndependentOfMachineCount: toNonnegativeFinite(machineCostIndependent),
    hasInfiniteMachineCost,
    modelCountPerWholeMachine: toNonnegativeFinite(modelCount),
    modelCountIndependentOfMachineCount: toNonnegativeFinite(modelCountIndependent),
    machineSpacePerWholeMachine: toNonnegativeFinite(machineSpace),
    machineSpaceIndependentOfMachineCount: toNonnegativeFinite(machineSpaceIndependent),
  };
}
