import type { ReactFlowEdge, ReactFlowNode } from '../types/solver';
import type { Recipe } from '../types/data';
import { resolveActiveRecipe } from '../data/lookup';
import { getSpecialRecipe } from '../data/registry';
import { createGraphStructure } from '../utils/graphResolutionContext';
import { countSolveEvent } from '../utils/solveProfiling';
import { createThermalStructure } from './thermalStructure';

export function createSolveContext(nodes: ReactFlowNode[], edges: ReactFlowEdge[]) {
  countSolveEvent('graphStructureBuild');
  const structure = createGraphStructure(nodes, edges);
  const staticRecipes = new Map<string, Map<string, Recipe | undefined>>();
  let thermalStructure: ReturnType<typeof createThermalStructure> | undefined;

  const resolveRecipe = (...args: Parameters<typeof resolveActiveRecipe>) => {
    const [recipeId, , , , options] = args;
    const version = options?.gameVersion;
    if (!version || getSpecialRecipe(recipeId, version)) return resolveActiveRecipe(...args);
    let recipes = staticRecipes.get(version);
    if (!recipes) {
      recipes = new Map();
      staticRecipes.set(version, recipes);
    }
    if (recipes.has(recipeId)) {
      countSolveEvent('staticRecipeCacheHit');
      return recipes.get(recipeId);
    }
    countSolveEvent('staticRecipeCacheMiss');
    const recipe = resolveActiveRecipe(...args);
    recipes.set(recipeId, recipe);
    return recipe;
  };

  return {
    structure,
    resolveRecipe,
    getThermalStructure: (edgeFlows: Record<string, number>) => {
      if (!thermalStructure) {
        countSolveEvent('thermalStructureBuild');
        thermalStructure = createThermalStructure(nodes, edges, structure);
      }
      return thermalStructure(edgeFlows);
    },
  };
}

export type SolveContext = ReturnType<typeof createSolveContext>;

export function sameTemperatureOverrides(
  a: Record<number, number> | undefined,
  b: Record<number, number> | undefined,
): boolean {
  if (a === undefined || b === undefined) return a === b;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && Object.is(a[Number(key)], b[Number(key)]))
  );
}
