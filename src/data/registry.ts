import type { SettingDefinition, SpecialRecipe } from '../types/specialRecipes';
import type { GameVersion } from './gameVersions';
import { GAME_VERSIONS, getGameVersionLineage, parseDataOverrideId } from './gameVersions';
import { useGlobalSettingsStore } from '../stores/useGlobalSettingsStore';
import { getVersionManifest } from './versionManifest';

function isSpecialRecipe(value: unknown): value is SpecialRecipe {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    'name' in value &&
    'machine_id' in value &&
    'settings' in value &&
    'compute' in value &&
    typeof (value as SpecialRecipe).compute === 'function'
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
): Map<string, SpecialRecipe> {
  const aliases = new Map<string, SpecialRecipe>();
  for (const recipe of recipes.values()) {
    for (const alias of recipe.compatibilityAliases ?? []) {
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
        } else {
          settings[key] = { ...definition, default: defaultValue };
        }
      }
      aliases.set(alias.id, {
        ...recipe,
        id: alias.id,
        name: alias.name,
        settings,
        compatibilityAliases: undefined,
        compute: (recipeSettings, globalSettings, nodeId, helpers) => ({
          ...recipe.compute(recipeSettings, globalSettings, nodeId, helpers),
          id: alias.id,
        }),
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
  if (import.meta.env.DEV && target[recipe.id]) {
    console.warn(`[Special Recipe Registry] Duplicate special recipe id detected: "${recipe.id}"`);
  }
  target[recipe.id] = { ...recipe, version };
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
        recipes.set(recipe.id, recipe);
        deletedIds.delete(recipe.id);
      }
    }
    for (const id of getVersionManifest(layerVersion).deletedSpecialRecipeIds) {
      recipes.delete(id);
      deletedIds.add(id);
    }
  }

  const resolved = { recipes, aliases: createCompatibilityAliases(recipes), deletedIds };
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
      recipes.set(parsed.entityId, {
        ...(prior ?? {}),
        ...entry.data,
        id: parsed.entityId,
        version,
      } as SpecialRecipe);
      deletedIds.delete(parsed.entityId);
    }
  }
  const resolved = { recipes, aliases: createCompatibilityAliases(recipes), deletedIds };
  RESOLVED_RECIPE_MAPS.set(version, resolved);
  return resolved;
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
