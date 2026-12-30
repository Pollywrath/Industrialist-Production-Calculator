import type { SettingDefinition, SpecialRecipe } from '../types/specialRecipes';
import type { GameVersion } from './gameVersions';
import { GAME_VERSIONS, getGameVersionLineage, parseDataOverrideId } from './gameVersions';
import { useGlobalSettingsStore } from '../stores/useGlobalSettingsStore';
import { getVersionManifest } from './versionManifest';
import { getRecipeCompatibilityAliases } from './recipeCompatibility';

function isSpecialRecipe(value: unknown): value is SpecialRecipe {
  if (!value || typeof value !== 'object') return false;
  const recipe = value as Partial<SpecialRecipe>;
  return (
    !!recipe.base &&
    typeof recipe.base.id === 'string' &&
    typeof recipe.base.name === 'string' &&
    typeof recipe.base.machine_id === 'string' &&
    Array.isArray(recipe.base.inputs) &&
    Array.isArray(recipe.base.outputs) &&
    !!recipe.settings &&
    (recipe.compute === undefined || typeof recipe.compute === 'function')
  );
}

const modules = import.meta.glob('./versions/*/special_recipes/*.ts', { eager: true });
const SPECIAL_RECIPE_MODULES: Record<string, Record<string, Record<string, SpecialRecipe>>> = {};
const RESOLVED_RECIPE_MAPS = new Map<
  GameVersion,
  {
    recipes: Map<string, SpecialRecipe>;
    aliases: Map<string, SpecialRecipe>;
    deletedIds: Set<string>;
  }
>();
const STATIC_RECIPE_MAPS = new Map<
  GameVersion,
  {
    recipes: Map<string, SpecialRecipe>;
    aliases: Map<string, SpecialRecipe>;
    deletedIds: Set<string>;
  }
>();

function createCompatibilityAliases(
  recipes: Map<string, SpecialRecipe>,
  version: GameVersion,
): Map<string, SpecialRecipe> {
  const aliases = new Map<string, SpecialRecipe>();
  for (const recipe of recipes.values()) {
    const recipeAliases = [
      ...getRecipeCompatibilityAliases(recipe.base.id, version),
      ...(recipe.compatibilityAliases ?? []),
    ];
    for (const alias of recipeAliases) {
      const settings: Record<string, SettingDefinition> = {};
      for (const [key, definition] of Object.entries(recipe.settings)) {
        const defaultValue = alias.defaultSettings[key];
        if (!Object.hasOwn(alias.defaultSettings, key)) {
          settings[key] = definition;
        } else if (definition.type === 'number') {
          settings[key] = {
            ...definition,
            default:
              typeof defaultValue === 'number' && Number.isFinite(defaultValue)
                ? defaultValue
                : definition.default,
          };
        } else if (definition.type === 'product') {
          settings[key] = {
            ...definition,
            default: typeof defaultValue === 'string' ? defaultValue : definition.default,
          };
        } else if (definition.type === 'list') {
          settings[key] = {
            ...definition,
            default: Array.isArray(defaultValue)
              ? (defaultValue as Record<string, unknown>[])
              : definition.default,
          };
        } else {
          settings[key] = { ...definition, default: defaultValue };
        }
      }
      aliases.set(alias.id, {
        ...recipe,
        base: { ...recipe.base, id: alias.id, name: alias.name },
        settings,
        compatibilityAliases: undefined,
      });
    }
  }
  return aliases;
}

function registerSpecialRecipe(
  target: Record<string, SpecialRecipe>,
  recipe: SpecialRecipe,
  version: GameVersion,
): void {
  if (import.meta.env.DEV && target[recipe.base.id]) {
    console.warn(
      `[Special Recipe Registry] Duplicate special recipe id detected: "${recipe.base.id}"`,
    );
  }
  target[recipe.base.id] = { ...recipe, version };
}

function collectSpecialRecipesFromExport(
  target: Record<string, SpecialRecipe>,
  exportValue: unknown,
  version: GameVersion,
): void {
  if (isSpecialRecipe(exportValue)) {
    registerSpecialRecipe(target, exportValue, version);
    return;
  }
  if (!Array.isArray(exportValue)) return;

  let matchedCount = 0;
  for (const entry of exportValue) {
    if (!isSpecialRecipe(entry)) continue;
    registerSpecialRecipe(target, entry, version);
    matchedCount++;
  }
  if (import.meta.env.DEV && matchedCount > 0 && matchedCount < exportValue.length) {
    console.warn(
      `[Special Recipe Registry] Mixed export array detected (${matchedCount}/${exportValue.length} valid special recipes).`,
    );
  }
}

for (const [path, moduleValue] of Object.entries(modules)) {
  const version = path.match(/^\.\/versions\/([^/]+)\/special_recipes\//)?.[1];
  if (!version || !GAME_VERSIONS.some((entry) => entry.id === version)) continue;
  const moduleName = path.match(/\/([^/]+)\.ts$/)?.[1];
  if (!moduleName) continue;
  const versionModules = (SPECIAL_RECIPE_MODULES[version] ??= {});
  const target = (versionModules[moduleName] ??= {});
  const module = moduleValue as Record<string, unknown>;
  for (const exportValue of Object.values(module)) {
    collectSpecialRecipesFromExport(target, exportValue, version as GameVersion);
  }
}

let specialRecipeOverrides: { id: string; data: Record<string, unknown> }[] = [];

export function setSpecialRecipeOverrides(
  overrides: { id: string; data: Record<string, unknown> }[],
): void {
  specialRecipeOverrides = overrides;
  RESOLVED_RECIPE_MAPS.clear();
}

function getStaticRecipeMap(version: GameVersion): {
  recipes: Map<string, SpecialRecipe>;
  aliases: Map<string, SpecialRecipe>;
  deletedIds: Set<string>;
} {
  const cached = STATIC_RECIPE_MAPS.get(version);
  if (cached) return cached;

  const recipes = new Map<string, SpecialRecipe>();
  const deletedIds = new Set<string>();
  const activeModules = new Map<string, Record<string, SpecialRecipe>>();
  const lineage = getGameVersionLineage(version);
  for (const layerVersion of lineage) {
    for (const [moduleName, moduleRecipes] of Object.entries(
      SPECIAL_RECIPE_MODULES[layerVersion] ?? {},
    )) {
      const previousModule = activeModules.get(moduleName);
      if (previousModule) {
        for (const id of Object.keys(previousModule)) recipes.delete(id);
      }
      activeModules.set(moduleName, moduleRecipes);
      for (const recipe of Object.values(moduleRecipes)) {
        recipes.set(recipe.base.id, recipe);
        deletedIds.delete(recipe.base.id);
      }
    }
    for (const id of getVersionManifest(layerVersion).deletedSpecialRecipeIds) {
      recipes.delete(id);
      deletedIds.add(id);
    }
  }

  const resolved = { recipes, aliases: createCompatibilityAliases(recipes, version), deletedIds };
  STATIC_RECIPE_MAPS.set(version, resolved);
  return resolved;
}

function getRecipeMap(version: GameVersion): {
  recipes: Map<string, SpecialRecipe>;
  aliases: Map<string, SpecialRecipe>;
  deletedIds: Set<string>;
} {
  const cached = RESOLVED_RECIPE_MAPS.get(version);
  if (cached) return cached;

  const staticRecipes = getStaticRecipeMap(version);
  const recipes = new Map(staticRecipes.recipes);
  const deletedIds = new Set(staticRecipes.deletedIds);
  for (const entry of specialRecipeOverrides) {
    const parsed = parseDataOverrideId(entry.id);
    if (!parsed || parsed.category !== 'special_recipe' || parsed.version !== version) continue;
    if (entry.data._tombstone) {
      recipes.delete(parsed.entityId);
      deletedIds.add(parsed.entityId);
    } else if (entry.data._restoreStatic === true) {
      const source = getGameVersionLineage(version)
        .slice()
        .reverse()
        .map((sourceVersion) => getStaticRecipeMap(sourceVersion).recipes.get(parsed.entityId))
        .find(Boolean);
      if (source) {
        recipes.set(parsed.entityId, { ...source, version });
        deletedIds.delete(parsed.entityId);
      }
    } else {
      const prior =
        recipes.get(parsed.entityId) ??
        getGameVersionLineage(version)
          .slice()
          .reverse()
          .map((sourceVersion) => getStaticRecipeMap(sourceVersion).recipes.get(parsed.entityId))
          .find(Boolean);
      const resolved = applySpecialRecipeOverride(prior, parsed.entityId, version, entry.data);
      if (resolved) recipes.set(parsed.entityId, resolved);
      deletedIds.delete(parsed.entityId);
    }
  }
  const resolved = { recipes, aliases: createCompatibilityAliases(recipes, version), deletedIds };
  RESOLVED_RECIPE_MAPS.set(version, resolved);
  return resolved;
}

function applySpecialRecipeOverride(
  prior: SpecialRecipe | undefined,
  id: string,
  version: GameVersion,
  data: Record<string, unknown>,
): SpecialRecipe | undefined {
  if (data._tombstone) return undefined;
  if (data._restoreStatic === true) return prior ? { ...prior, version } : undefined;
  const { name, machine_id, base, ...metadata } = data;
  delete metadata.id;
  if (typeof metadata.compute !== 'function') delete metadata.compute;
  const legacyBase: Record<string, unknown> = {};
  for (const key of [
    'cycle_time',
    'power_use',
    'power_type',
    'pollution',
    'inputs',
    'outputs',
    'runtime',
    'powerEffects',
    'powerAccountingEffects',
    'powerIndependentOfMachineCount',
    'pollutionIndependentOfMachineCount',
  ]) {
    if (Object.hasOwn(metadata, key)) {
      legacyBase[key] = metadata[key];
      delete metadata[key];
    }
  }
  const mergedBase = {
    ...prior?.base,
    ...legacyBase,
    ...(typeof base === 'object' && base !== null ? base : {}),
    ...(typeof name === 'string' ? { name } : {}),
    ...(typeof machine_id === 'string' ? { machine_id } : {}),
    id,
  };
  const result = { ...prior, ...metadata, base: mergedBase, version };
  return isSpecialRecipe(result) ? result : undefined;
}

export function resolveIncomingSpecialRecipe(
  id: string,
  version: GameVersion,
  data: Record<string, unknown>,
): SpecialRecipe | undefined {
  const prior = getGameVersionLineage(version)
    .slice()
    .reverse()
    .map((layer) => getStaticSpecialRecipe(id, layer))
    .find(Boolean);
  return applySpecialRecipeOverride(prior, id, version, data);
}

function activeVersion(): GameVersion {
  return useGlobalSettingsStore.getState().settings.gameVersion;
}

export function getSpecialRecipe(
  recipeId: string,
  version: GameVersion = activeVersion(),
): SpecialRecipe | undefined {
  const recipeMap = getRecipeMap(version);
  return recipeMap.recipes.get(recipeId) ?? recipeMap.aliases.get(recipeId);
}

export function getAllSpecialRecipes(version: GameVersion = activeVersion()): SpecialRecipe[] {
  return Array.from(getRecipeMap(version).recipes.values());
}

export function getAllStaticSpecialRecipes(version: GameVersion): SpecialRecipe[] {
  return Array.from(getStaticRecipeMap(version).recipes.values());
}

export function getAllSpecialRecipeCompatibilityAliases(
  version: GameVersion = activeVersion(),
): SpecialRecipe[] {
  return Array.from(getRecipeMap(version).aliases.values());
}

export function getStaticSpecialRecipe(
  recipeId: string,
  version: GameVersion,
): SpecialRecipe | undefined {
  const recipeMap = getStaticRecipeMap(version);
  return recipeMap.recipes.get(recipeId) ?? recipeMap.aliases.get(recipeId);
}

export function isSpecialRecipeDeleted(
  recipeId: string,
  version: GameVersion = activeVersion(),
): boolean {
  return getRecipeMap(version).deletedIds.has(recipeId);
}
