import type { Recipe, Machine, Product, ProductType, Research } from '../types/data';
import type {
  RecipeComputeHelpers,
  SettingDefinition,
  SpecialRecipe,
} from '../types/specialRecipes';
import recipesV10 from './versions/1.0/recipes.json';
import machinesV10 from './versions/1.0/machines.json';
import productsV10 from './versions/1.0/products.json';
import researchesV10 from './versions/1.0/researches.json';
import {
  getAllSpecialRecipes,
  getAllSpecialRecipeCompatibilityAliases,
  getAllStaticSpecialRecipes,
  getSpecialRecipe,
  isSpecialRecipeDeleted,
  getStaticSpecialRecipe,
  setSpecialRecipeOverrides,
} from './registry';
import {
  GAME_VERSIONS,
  getGameVersionLineage,
  makeDataOverrideId,
  parseDataOverrideId,
  resolveVersionedEntities,
  type GameVersion,
  type VersionedLayer,
} from './gameVersions';
import { getProfitMultiplierForVersion } from './profitMultiplierRegistry';
import { getDifficultyRulesForVersion, getVersionManifestLineage } from './versionManifest';
import { getDataOverrides } from '../persistence/idb';
import { useGlobalSettingsStore } from '../stores/useGlobalSettingsStore';
import { useFlowStore } from '../stores/useFlowStore';
import { useFlowResultStore } from '../stores/useFlowResultStore';
import { clearFlowCache } from '../solver/flowSolver';
import { createGraphResolutionContext } from '../utils/graphResolutionContext';
import { buildVirtualModularMachines } from '../utils/modularMachineFactory';
import { buildHandleId } from '../utils/idGenerator';
import { isRecipeNode } from '../types/nodes';

interface VersionDatabase {
  recipes: Recipe[];
  machines: Machine[];
  products: Product[];
  researches: Research[];
  recipeMap: Map<string, Recipe>;
  machineMap: Map<string, Machine>;
  productMap: Map<string, Product>;
  researchMap: Map<string, Research>;
  filteredProducts: Product[];
}

interface RawVersionDiff {
  products: { upserts: Product[]; deletedIds: string[] };
  machines: { upserts: Machine[]; deletedIds: string[] };
  recipes: { upserts: Recipe[]; deletedIds: string[] };
  researches: { upserts: Research[]; deletedIds: string[] };
}

function emptyVersionDiff(): RawVersionDiff {
  return {
    products: { upserts: [], deletedIds: [] },
    machines: { upserts: [], deletedIds: [] },
    recipes: { upserts: [], deletedIds: [] },
    researches: { upserts: [], deletedIds: [] },
  };
}

const versionDiffModules = import.meta.glob<unknown>(
  './versions/*/{products,machines,recipes,researches}.json',
  { eager: true, import: 'default' },
);
const versionDiffs: Record<string, RawVersionDiff> = {};
for (const [path, rawLayer] of Object.entries(versionDiffModules)) {
  const match = path.match(/^\.\/versions\/([^/]+)\/(products|machines|recipes|researches)\.json$/);
  if (!match) continue;

  const [, version, category] = match;
  if (version === '1.0' || !GAME_VERSIONS.some((entry) => entry.id === version)) continue;

  const versionDiff = (versionDiffs[version] ??= emptyVersionDiff());
  switch (category) {
    case 'products':
      versionDiff.products = rawLayer as RawVersionDiff['products'];
      break;
    case 'machines':
      versionDiff.machines = rawLayer as RawVersionDiff['machines'];
      break;
    case 'recipes':
      versionDiff.recipes = rawLayer as RawVersionDiff['recipes'];
      break;
    case 'researches':
      versionDiff.researches = rawLayer as RawVersionDiff['researches'];
      break;
  }
}
const versionDatabases = new Map<GameVersion, VersionDatabase>();
let recipes: Recipe[] = [];
let machines: Machine[] = [];
let products: Product[] = [];
let researches: Research[] = [];
let defaultRecipes: Recipe[] = [];
let defaultMachines: Machine[] = [];
let defaultProducts: Product[] = [];
let defaultResearches: Research[] = [];
let currentVersionContext: GameVersion | null = null;
let currentOverrideRows: { id: string; data: Record<string, unknown> }[] = [];

let initPromise: Promise<void> | null = null;
const PLACEHOLDER_PRODUCT_IDS = new Set(['any_fluid', 'any_item']);

function activeGameVersion(): GameVersion {
  return currentVersionContext ?? useGlobalSettingsStore.getState().settings.gameVersion;
}

function getVersionDatabase(version: GameVersion = activeGameVersion()): VersionDatabase {
  return (
    versionDatabases.get(version) ?? {
      recipes,
      machines,
      products,
      researches,
      recipeMap: new Map(recipes.map((entry) => [entry.id, entry])),
      machineMap: new Map(machines.map((entry) => [entry.id, entry])),
      productMap: new Map(products.map((entry) => [entry.id, entry])),
      researchMap: new Map(researches.map((entry) => [entry.id, entry])),
      filteredProducts: products.filter((product) => !PLACEHOLDER_PRODUCT_IDS.has(product.id)),
    }
  );
}

function getLayer<T extends { id: string }>(
  category: keyof Pick<RawVersionDiff, 'products' | 'machines' | 'recipes' | 'researches'>,
): VersionedLayer<T>[] {
  return GAME_VERSIONS.filter((version) => version.id !== '1.0').map((version) => {
    const change = versionDiffs[version.id]?.[category] as unknown as
      | { upserts: T[]; deletedIds: string[] }
      | undefined;
    return {
      version: version.id,
      upserts: change?.upserts ?? [],
      deletedIds: change?.deletedIds ?? [],
    };
  });
}

function migrateLegacyPowerEffect(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const effect = { ...(raw as Record<string, unknown>) };
  if (effect.power_use === undefined && effect.power_consumption !== undefined) {
    effect.power_use = effect.power_consumption;
  }
  if (effect.accounting === 'production_delta') {
    effect.accounting = 'output_delta';
  }
  delete effect.power_consumption;
  return effect;
}

function migrateLegacyRecipePowerData(raw: Record<string, unknown>): Record<string, unknown> {
  const migrated = { ...raw };
  if (migrated.power_use === undefined && migrated.power_consumption !== undefined) {
    migrated.power_use = migrated.power_consumption;
  }
  delete migrated.power_consumption;

  for (const key of ['powerEffects', 'powerAccountingEffects']) {
    const effects = migrated[key];
    if (Array.isArray(effects)) {
      migrated[key] = effects.map(migrateLegacyPowerEffect);
    }
  }

  return migrated;
}

function getSpecialPotentialProducts(
  sr: SpecialRecipe,
  kind: 'input' | 'output',
  sourceProducts: Product[],
): string[] | undefined {
  const explicitProductIds = kind === 'input' ? sr.potentialInputs : sr.potentialOutputs;
  const productTypes =
    kind === 'input' ? sr.potentialInputProductTypes : sr.potentialOutputProductTypes;

  if (!productTypes || productTypes.length === 0) {
    return explicitProductIds;
  }

  const allowedTypes = new Set<ProductType>(productTypes);
  const typeProductIds = sourceProducts
    .filter((product) => allowedTypes.has(product.type) && !PLACEHOLDER_PRODUCT_IDS.has(product.id))
    .map((product) => product.id);

  if (!explicitProductIds || explicitProductIds.length === 0) {
    return typeProductIds;
  }

  return Array.from(new Set([...explicitProductIds, ...typeProductIds]));
}

function normalizeSettings(
  settings: Record<string, unknown>,
  schema: Record<string, SettingDefinition>,
  productMap: Map<string, Product>,
  globalSettings?: Record<string, unknown>,
): Record<string, unknown> {
  const normalized: Record<string, unknown> = { ...settings };
  let hasChanges = false;

  for (const [key, def] of Object.entries(schema)) {
    const value = settings[key];
    const defaultValue = def.default;

    if (value === null || value === undefined) {
      if (value !== defaultValue) {
        normalized[key] = defaultValue;
        hasChanges = true;
        if (import.meta.env.DEV) {
          console.warn(
            `[Setting Normalization] Setting "${key}" is null/undefined, using default: ${JSON.stringify(defaultValue)}`,
          );
        }
      }
      continue;
    }

    if (def.type === 'number') {
      const numValue = typeof value === 'string' ? parseFloat(value) : (value as number);
      if (!Number.isFinite(numValue)) {
        normalized[key] = defaultValue;
        hasChanges = true;
        if (import.meta.env.DEV) {
          console.warn(
            `[Setting Normalization] Setting "${key}" has invalid number value: ${JSON.stringify(value)}, using default: ${defaultValue}`,
          );
        }
      } else {
        let clampedValue = numValue;
        const configuredMax = def.getMax?.(normalized, globalSettings);
        const maxValue =
          configuredMax !== undefined && Number.isFinite(configuredMax) ? configuredMax : def.max;
        if (def.min !== undefined && clampedValue < def.min) {
          clampedValue = def.min;
          hasChanges = true;
          if (import.meta.env.DEV) {
            console.warn(
              `[Setting Normalization] Setting "${key}" value ${numValue} below min ${def.min}, clamped to ${def.min}`,
            );
          }
        }
        if (maxValue !== undefined && clampedValue > maxValue) {
          clampedValue = maxValue;
          hasChanges = true;
          if (import.meta.env.DEV) {
            console.warn(
              `[Setting Normalization] Setting "${key}" value ${numValue} above max ${maxValue}, clamped to ${maxValue}`,
            );
          }
        }
        if (clampedValue !== value) {
          normalized[key] = clampedValue;
        }
      }
    } else if (def.type === 'select') {
      const options = def.getOptions?.(normalized, globalSettings) ?? def.options;
      const normalizedDefault = options.some((opt) => opt.value === defaultValue)
        ? defaultValue
        : (options[0]?.value ?? defaultValue);
      const isValidOption = options.some((opt) => {
        if (typeof opt.value === 'number' && typeof value === 'string') {
          return parseFloat(value) === opt.value;
        }
        return opt.value === value;
      });

      if (!isValidOption) {
        normalized[key] = normalizedDefault;
        hasChanges = true;
        if (import.meta.env.DEV) {
          console.warn(
            `[Setting Normalization] Setting "${key}" has invalid value: ${JSON.stringify(value)}, not in options. Using default: ${JSON.stringify(normalizedDefault)}`,
          );
        }
      } else if (
        typeof value === 'string' &&
        options.some((opt) => typeof opt.value === 'number')
      ) {
        const numValue = parseFloat(value);
        if (!isNaN(numValue) && options.some((opt) => opt.value === numValue)) {
          normalized[key] = numValue;
          hasChanges = true;
        }
      }
    } else if (def.type === 'product') {
      const productId = value as string;
      const product = productMap.get(productId);
      const expectedProductType = def.productType ?? 'Fluid';
      if (!product || product.type !== expectedProductType) {
        normalized[key] = defaultValue;
        hasChanges = true;
        if (import.meta.env.DEV) {
          console.warn(
            `[Setting Normalization] Setting "${key}" has invalid ${expectedProductType} product ID: ${productId}, using default: ${defaultValue}`,
          );
        }
      }
    }
  }

  return hasChanges ? normalized : settings;
}

function normalizeOverrideRows(
  overrides: { id: string; data: Record<string, unknown> }[],
): { id: string; data: Record<string, unknown> }[] {
  return overrides.map((entry) => {
    const parsed = parseDataOverrideId(entry.id);
    if (!parsed) return entry;
    const data =
      parsed.category === 'recipe' ? migrateLegacyRecipePowerData(entry.data) : entry.data;
    return { id: makeDataOverrideId(parsed.category, parsed.entityId, parsed.version), data };
  });
}

function createDefaultSpecialRecipeRows(
  version: GameVersion,
  getSpecialRecipes: (version: GameVersion) => SpecialRecipe[] = getAllSpecialRecipes,
): Recipe[] {
  return getSpecialRecipes(version).map((specialRecipe) => {
    const defaults = Object.entries(specialRecipe.settings).reduce(
      (settings, [key, definition]) => {
        settings[key] = definition.default;
        return settings;
      },
      {} as Record<string, unknown>,
    );
    const recipe = specialRecipe.compute(defaults);
    recipe.version = specialRecipe.version ?? '1.0';
    recipe.potential_outputs = getSpecialPotentialProducts(
      specialRecipe,
      'output',
      defaultProducts,
    );
    recipe.potential_inputs = getSpecialPotentialProducts(specialRecipe, 'input', defaultProducts);
    recipe.isSellTrash = !!specialRecipe.isSellTrash;
    return recipe;
  });
}

export function getStaticProducts(version: GameVersion): Product[] {
  return resolveVersionedEntities(
    defaultProducts,
    getLayer<Product>('products'),
    [],
    'product',
    version,
  );
}

export function getStaticMachines(version: GameVersion): Machine[] {
  return resolveVersionedEntities(
    defaultMachines,
    getLayer<Machine>('machines'),
    [],
    'machine',
    version,
  ).map((machine) => ({
    ...machine,
    cost: (() => {
      const rawCost: unknown = machine.cost;
      return typeof rawCost === 'string' && rawCost.toLowerCase() === 'infinity'
        ? Infinity
        : Number(rawCost);
    })(),
  }));
}

export function getStaticResearches(version: GameVersion): Research[] {
  return resolveVersionedEntities(
    defaultResearches,
    getLayer<Research>('researches'),
    [],
    'research',
    version,
  );
}

export function getStaticRecipes(version: GameVersion): Recipe[] {
  const staticSpecialRecipes = getAllStaticSpecialRecipes(version);
  const staticSpecialRecipeIds = new Set(staticSpecialRecipes.map((recipe) => recipe.id));
  const recipeBaseline = [
    ...defaultRecipes.filter(
      (recipe) =>
        !getStaticSpecialRecipe(recipe.id, '1.0') && !staticSpecialRecipeIds.has(recipe.id),
    ),
    ...createDefaultSpecialRecipeRows(version, () => staticSpecialRecipes),
  ];
  return resolveVersionedEntities(
    recipeBaseline,
    getLayer<Recipe>('recipes'),
    [],
    'recipe',
    version,
  );
}

function getDeletedEntity<T extends { id: string }>(
  category: 'product' | 'machine' | 'recipe' | 'research',
  id: string,
  version: GameVersion,
  readCurrent: (id: string, version: GameVersion) => T | undefined,
): T | undefined {
  const override = currentOverrideRows.find((entry) => {
    const parsed = parseDataOverrideId(entry.id);
    const categoryMatches =
      parsed?.category === category ||
      (category === 'recipe' && parsed?.category === 'special_recipe');
    return (
      categoryMatches &&
      parsed.entityId === id &&
      parsed.version === version &&
      entry.data._tombstone === true
    );
  });
  if (!override && readCurrent(id, version)) return undefined;

  const readStatic = (target: GameVersion): T | undefined => {
    const entries =
      category === 'product'
        ? getStaticProducts(target)
        : category === 'machine'
          ? getStaticMachines(target)
          : category === 'recipe'
            ? getStaticRecipes(target)
            : getStaticResearches(target);
    return entries.find((entry) => entry.id === id) as T | undefined;
  };

  let source = readStatic(version);
  if (!source) {
    for (const sourceVersion of getGameVersionLineage(version).slice().reverse()) {
      source = readStatic(sourceVersion);
      if (source) break;
    }
  }
  if (!source && !override) return undefined;

  const overrideData = override?.data ?? {};
  const cleanOverrideData = { ...overrideData };
  delete cleanOverrideData._tombstone;
  delete cleanOverrideData._isNew;
  return {
    ...(source ?? {}),
    ...cleanOverrideData,
    id,
    version,
  } as unknown as T;
}

export function getDeletedProduct(id: string, version: GameVersion): Product | undefined {
  return getDeletedEntity('product', id, version, getProduct);
}

export function getDeletedMachine(id: string, version: GameVersion): Machine | undefined {
  return getDeletedEntity('machine', id, version, getMachine);
}

export function getDeletedRecipe(id: string, version: GameVersion): Recipe | undefined {
  return getDeletedEntity('recipe', id, version, getRecipe);
}

export function getDeletedResearch(id: string, version: GameVersion): Research | undefined {
  return getDeletedEntity('research', id, version, getResearch);
}

export function getDeletedEntityIds(
  category: 'product' | 'machine' | 'recipe' | 'research',
  version: GameVersion,
  options: { includeOverrides?: boolean } = {},
): string[] {
  const ids = new Set<string>();
  const layerCategory =
    category === 'product'
      ? 'products'
      : category === 'machine'
        ? 'machines'
        : category === 'recipe'
          ? 'recipes'
          : 'researches';
  for (const layerVersion of getGameVersionLineage(version)) {
    const layer = versionDiffs[layerVersion]?.[layerCategory];
    for (const id of layer?.deletedIds ?? []) ids.add(id);
  }
  if (category === 'recipe') {
    for (const manifest of getVersionManifestLineage(version)) {
      for (const id of manifest.deletedSpecialRecipeIds) ids.add(id);
    }
  }
  if (options.includeOverrides !== false) {
    for (const entry of currentOverrideRows) {
      const parsed = parseDataOverrideId(entry.id);
      const categoryMatches =
        parsed?.category === category ||
        (category === 'recipe' && parsed?.category === 'special_recipe');
      if (categoryMatches && parsed.version === version && entry.data._tombstone === true) {
        ids.add(parsed.entityId);
      }
    }
  }
  return Array.from(ids).filter((id) => {
    if (category === 'product') return !!getDeletedProduct(id, version);
    if (category === 'machine') return !!getDeletedMachine(id, version);
    if (category === 'recipe') return !!getDeletedRecipe(id, version);
    return !!getDeletedResearch(id, version);
  });
}

function buildVersionDatabase(
  version: GameVersion,
  overrides: { id: string; data: Record<string, unknown> }[],
): VersionDatabase {
  const products = resolveVersionedEntities(
    defaultProducts,
    getLayer<Product>('products'),
    overrides,
    'product',
    version,
  );
  const machines = resolveVersionedEntities(
    defaultMachines,
    getLayer<Machine>('machines'),
    overrides,
    'machine',
    version,
  ).map((machine) => {
    const rawCost = machine.cost as unknown;
    return {
      ...machine,
      cost:
        typeof rawCost === 'string' && rawCost.toLowerCase() === 'infinity'
          ? Infinity
          : Number(rawCost),
    };
  });
  const researches = resolveVersionedEntities(
    defaultResearches,
    getLayer<Research>('researches'),
    overrides,
    'research',
    version,
  );

  const database: VersionDatabase = {
    recipes: [],
    machines,
    products,
    researches,
    recipeMap: new Map(),
    machineMap: new Map(machines.map((machine) => [machine.id, machine])),
    productMap: new Map(products.map((product) => [product.id, product])),
    researchMap: new Map(researches.map((research) => [research.id, research])),
    filteredProducts: products.filter((product) => !PLACEHOLDER_PRODUCT_IDS.has(product.id)),
  };
  versionDatabases.set(version, database);

  const compatibilityAliases = getAllSpecialRecipeCompatibilityAliases(version);
  const compatibilityAliasIds = new Set(compatibilityAliases.map((recipe) => recipe.id));
  const specialRecipeIds = new Set([
    ...getAllSpecialRecipes(version).map((recipe) => recipe.id),
    ...compatibilityAliasIds,
  ]);
  const recipeBaseline = [
    ...defaultRecipes.filter(
      (recipe) => !getSpecialRecipe(recipe.id, '1.0') && !specialRecipeIds.has(recipe.id),
    ),
    ...createDefaultSpecialRecipeRows(version),
  ];
  const recipes = resolveVersionedEntities(
    recipeBaseline,
    getLayer<Recipe>('recipes').map((layer) => ({
      ...layer,
      upserts: layer.upserts.filter((recipe) => !specialRecipeIds.has(recipe.id)),
    })),
    overrides,
    'recipe',
    version,
  ).filter(
    (recipe) =>
      !compatibilityAliasIds.has(recipe.id) && !isSpecialRecipeDeleted(recipe.id, version),
  );

  for (const recipe of recipes) {
    const specialRecipe = getSpecialRecipe(recipe.id, version);
    if (specialRecipe) {
      recipe.potential_outputs = getSpecialPotentialProducts(specialRecipe, 'output', products);
      recipe.potential_inputs = getSpecialPotentialProducts(specialRecipe, 'input', products);
      recipe.isSellTrash = !!specialRecipe.isSellTrash;
    }
    database.recipeMap.set(recipe.id, recipe);
  }
  database.recipes = recipes;

  for (const alias of compatibilityAliases) {
    const defaults = Object.entries(alias.settings).reduce(
      (settings, [key, definition]) => {
        settings[key] = definition.default;
        return settings;
      },
      {} as Record<string, unknown>,
    );
    const recipe = alias.compute(defaults);
    recipe.version = alias.version ?? version;
    recipe.potential_outputs = getSpecialPotentialProducts(alias, 'output', products);
    recipe.potential_inputs = getSpecialPotentialProducts(alias, 'input', products);
    recipe.isSellTrash = !!alias.isSellTrash;
    database.recipeMap.set(alias.id, recipe);
  }

  for (const virtualMachine of buildVirtualModularMachines(machines, version)) {
    database.machineMap.set(virtualMachine.id, virtualMachine);
  }
  return database;
}

export function rebuildActiveDatabase(
  rawOverrides: { id: string; data: Record<string, unknown> }[],
): void {
  clearFlowCache();
  const overrides = normalizeOverrideRows(rawOverrides);
  currentOverrideRows = overrides;
  setSpecialRecipeOverrides(overrides);
  versionDatabases.clear();
  for (const version of GAME_VERSIONS) {
    const previousContext = currentVersionContext;
    currentVersionContext = version.id;
    try {
      buildVersionDatabase(version.id, overrides);
    } finally {
      currentVersionContext = previousContext;
    }
  }
  const active = getVersionDatabase(activeGameVersion());
  recipes = active.recipes;
  machines = active.machines;
  products = active.products;
  researches = active.researches;
}

export async function reloadDatabase(): Promise<void> {
  const overrides = await getDataOverrides();
  rebuildActiveDatabase(overrides);
}

export function initializeDatabase(): Promise<void> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    defaultRecipes = (recipesV10 as { upserts: Record<string, unknown>[] }).upserts.map(
      (recipe) => migrateLegacyRecipePowerData(recipe) as unknown as Recipe,
    );
    defaultMachines = (machinesV10 as { upserts: Machine[] }).upserts.map((machine) => {
      const rawCost = machine.cost as unknown;
      return {
        ...machine,
        version: '1.0',
        cost:
          typeof rawCost === 'string' && rawCost.toLowerCase() === 'infinity'
            ? Infinity
            : Number(rawCost),
      };
    });
    defaultProducts = [
      ...(productsV10 as { upserts: Product[] }).upserts.map((product) => ({
        ...product,
        version: '1.0' as const,
      })),
      {
        id: 'any_fluid',
        name: 'Any Fluid',
        sell_price: 0,
        rp_multiplier: 0,
        type: 'Fluid',
        version: '1.0',
      },
      {
        id: 'any_item',
        name: 'Any Item',
        sell_price: 0,
        rp_multiplier: 0,
        type: 'Item',
        version: '1.0',
      },
    ];
    defaultResearches = (researchesV10 as { upserts: Research[] }).upserts.map((research) => ({
      ...research,
      version: '1.0',
    }));
    products = defaultProducts;
    machines = defaultMachines;
    defaultRecipes = [
      ...defaultRecipes.map((recipe) => ({ ...recipe, version: '1.0' as const })),
      ...createDefaultSpecialRecipeRows('1.0'),
    ];

    if (import.meta.env.DEV) {
      const { validateFullDatabase } = await import('../utils/dataValidation');
      const validation = validateFullDatabase(
        defaultProducts,
        defaultMachines,
        defaultRecipes,
        defaultResearches,
      );
      if (!validation.valid) {
        console.error(
          '[Data Validator] Built-in V1.0 database contains schema violations.',
          validation,
        );
      }
    }

    const overrides = await getDataOverrides();
    rebuildActiveDatabase(overrides);
    const settingsStore = useGlobalSettingsStore.getState();
    if (
      getDifficultyRulesForVersion(
        settingsStore.settings.gameVersion,
        settingsStore.settings.difficulty,
      ).research.unlockAllResearch &&
      settingsStore.settings.unlockedResearchIds.length === 0
    ) {
      settingsStore.setUnlockedResearchIds(
        getAllResearches(settingsStore.settings.gameVersion).map((research) => research.id),
      );
    }

    if (import.meta.env.DEV) {
      const { validateFullDatabase, getDatabaseChecksums } =
        await import('../utils/dataValidation');
      const active = getVersionDatabase(activeGameVersion());
      const checksums = getDatabaseChecksums(
        active.products,
        active.machines,
        active.recipes,
        active.researches,
      );
      const validation = validateFullDatabase(
        active.products,
        active.machines,
        active.recipes,
        active.researches,
      );
      if (!validation.valid) {
        console.error(
          `[Data Validator] Active ${activeGameVersion()} database contains schema violations! [Combined Checksum: ${checksums.combined}]`,
          validation,
        );
      }
    }
  })();
  return initPromise;
}

export function getRecipe(
  id: string,
  version: GameVersion = activeGameVersion(),
): Recipe | undefined {
  return getVersionDatabase(version).recipeMap.get(id);
}
export function resolveActiveRecipe(
  recipeId: string,
  nodeSettings?: Record<string, unknown>,
  nodeId?: string,
  helpers?: RecipeComputeHelpers,
  options?: {
    temperatureInputOverrides?: Record<number, number>;
    suppressStoreTemperatureOverrides?: boolean;
    globalSettings?: Record<string, unknown>;
    gameVersion?: GameVersion;
  },
): Recipe | undefined {
  const candidateNode = nodeId
    ? useFlowStore.getState().nodes.find((node) => node.id === nodeId)
    : undefined;
  const nodeVersion = isRecipeNode(candidateNode) ? candidateNode.data.gameVersion : undefined;
  const version = options?.gameVersion ?? nodeVersion ?? activeGameVersion();
  const database = getVersionDatabase(version);
  const recipe = database.recipeMap.get(recipeId);
  if (!recipe) return undefined;

  const sr = getSpecialRecipe(recipeId, version);
  if (sr) {
    const globalSettings = {
      ...((options?.globalSettings as Record<string, unknown> | undefined) ??
        (useGlobalSettingsStore.getState().settings as unknown as Record<string, unknown>)),
      gameVersion: version,
    };
    const defaultSettings = Object.entries(sr.settings).reduce(
      (acc, [key, def]) => {
        acc[key] = def.default;
        return acc;
      },
      {} as Record<string, unknown>,
    );
    nodeSettings = {
      ...defaultSettings,
      ...(nodeSettings || {}),
    };
    nodeSettings = normalizeSettings(
      nodeSettings,
      sr.settings,
      database.productMap,
      globalSettings,
    );
    const activeHelpers =
      helpers ??
      (() => {
        const flowState = useFlowStore.getState();
        const recipeNodes = flowState.nodes.filter(isRecipeNode);
        const recipeNodeIds = new Set(recipeNodes.map((node) => node.id));
        const recipeEdges = flowState.edges.filter(
          (edge) => recipeNodeIds.has(edge.source) && recipeNodeIds.has(edge.target),
        );
        const resolutionContext = createGraphResolutionContext(recipeNodes, recipeEdges);
        const fallbackHelpers = nodeId ? resolutionContext.createHelpers(nodeId) : null;
        return {
          flowRatesResolved: true,
          machineCount: isRecipeNode(candidateNode) ? (candidateNode.data.machineCount ?? 1) : 1,
          resolveProduct: (side: 'input' | 'output', index: number) => {
            if (!nodeId) return '';
            const handleId = buildHandleId(nodeId, side, index);
            return (
              useFlowResultStore.getState().resolvedProducts[handleId] ??
              fallbackHelpers?.resolveProduct(side, index) ??
              ''
            );
          },
          hasConnection: (side: 'input' | 'output', index: number) => {
            if (!fallbackHelpers) return false;
            return fallbackHelpers.hasConnection(side, index);
          },
          getConnectionOrder: (side: 'input' | 'output', index: number) =>
            fallbackHelpers?.getConnectionOrder(side, index),
          getFlowRate: (side: 'input' | 'output', index: number) => {
            if (!nodeId) return 0;
            const handleId = buildHandleId(nodeId, side, index);
            const connectedEdges = resolutionContext.edgeLookup.get(handleId) ?? [];
            const edgeFlows = useFlowResultStore.getState().edgeFlows;
            let totalFlow = 0;
            for (const edge of connectedEdges) {
              totalFlow += edgeFlows[edge.id] ?? 0;
            }
            return totalFlow;
          },
        };
      })();

    let resolvedSettings = nodeSettings;
    if (nodeId && sr.inputTemperatureSettings) {
      let hasOverrides = false;
      const overrides: Record<string, unknown> = {};
      const storeInputTemps = options?.suppressStoreTemperatureOverrides
        ? undefined
        : useFlowResultStore.getState().inputTemps[nodeId];
      const inputTempsMap = options?.temperatureInputOverrides ?? storeInputTemps;

      for (const [inpIdxStr, settingKey] of Object.entries(sr.inputTemperatureSettings)) {
        const inpIdx = Number(inpIdxStr);
        if (
          activeHelpers.hasConnection('input', inpIdx) &&
          inputTempsMap &&
          inputTempsMap[inpIdx] !== undefined
        ) {
          overrides[settingKey] = inputTempsMap[inpIdx];
          hasOverrides = true;
        }
      }

      if (hasOverrides) {
        resolvedSettings = {
          ...nodeSettings,
          ...overrides,
        };
      }
    }
    resolvedSettings = normalizeSettings(
      resolvedSettings,
      sr.settings,
      database.productMap,
      globalSettings,
    );

    const previousContext = currentVersionContext;
    currentVersionContext = version;
    let computedRecipe: Recipe;
    try {
      computedRecipe = sr.compute(resolvedSettings, globalSettings, nodeId, activeHelpers);
    } finally {
      currentVersionContext = previousContext;
    }
    computedRecipe.version = sr.version ?? version;
    computedRecipe.potential_outputs = getSpecialPotentialProducts(sr, 'output', database.products);
    computedRecipe.potential_inputs = getSpecialPotentialProducts(sr, 'input', database.products);
    computedRecipe.isSellTrash = !!sr.isSellTrash;

    return computedRecipe;
  }

  return recipe;
}

export function getMachine(
  id: string,
  version: GameVersion = activeGameVersion(),
): Machine | undefined {
  return getVersionDatabase(version).machineMap.get(id);
}

export function isMachineUnlocked(
  machine: Machine,
  unlockedResearchIds: Set<string>,
  version: GameVersion = activeGameVersion(),
): boolean {
  if (machine.research && !unlockedResearchIds.has(machine.research)) {
    return false;
  }
  if (machine.variant && machine.variant !== 'none' && machine.variant !== '') {
    const parentMachine = getMachine(machine.variant, version);
    if (parentMachine) {
      return isMachineUnlocked(parentMachine, unlockedResearchIds, version);
    }
  }
  return true;
}

export function getProduct(
  id: string,
  version: GameVersion = activeGameVersion(),
): Product | undefined {
  return getVersionDatabase(version).productMap.get(id);
}

export function getResearch(
  id: string,
  version: GameVersion = activeGameVersion(),
): Research | undefined {
  return getVersionDatabase(version).researchMap.get(id);
}

export function getProductName(id: string, version: GameVersion = activeGameVersion()): string {
  return getProduct(id, version)?.name ?? id;
}

export function getMachineName(
  machineId: string,
  version: GameVersion = activeGameVersion(),
): string {
  return getMachine(machineId, version)?.name ?? machineId;
}

export function getAllRecipes(version: GameVersion = activeGameVersion()): Recipe[] {
  return getVersionDatabase(version).recipes;
}

export function getAllProducts(version: GameVersion = activeGameVersion()): Product[] {
  return getVersionDatabase(version).filteredProducts;
}

export function getAllMachines(version: GameVersion = activeGameVersion()): Machine[] {
  return getVersionDatabase(version).machines;
}

export function getAllResearches(version: GameVersion = activeGameVersion()): Research[] {
  return getVersionDatabase(version).researches;
}

export function getDefaultProducts(): Product[] {
  return defaultProducts;
}

export function getDefaultMachines(): Machine[] {
  return defaultMachines;
}

export function getDefaultRecipes(): Recipe[] {
  return defaultRecipes;
}

export function getDefaultResearches(): Research[] {
  return defaultResearches;
}

export function getProfitMultiplier(
  pollution: number,
  difficulty: string,
  version: GameVersion = activeGameVersion(),
): number {
  return getProfitMultiplierForVersion(pollution, difficulty, version);
}

function hasEffectiveOverride(
  category: string,
  entityId: string,
  targetVersion: GameVersion,
): boolean {
  return currentOverrideRows.some((entry) => {
    const parsed = parseDataOverrideId(entry.id);
    return (
      parsed?.category === category &&
      parsed.entityId === entityId &&
      parsed.version === targetVersion
    );
  });
}

function hasGameDefinition(
  category: keyof Pick<RawVersionDiff, 'products' | 'machines' | 'recipes' | 'researches'>,
  entityId: string,
  version: GameVersion,
): boolean {
  const source =
    category === 'products'
      ? defaultProducts
      : category === 'machines'
        ? defaultMachines
        : category === 'recipes'
          ? defaultRecipes
          : defaultResearches;
  const ids = new Set(
    source
      .filter((entry) => category !== 'recipes' || !getStaticSpecialRecipe(entry.id, '1.0'))
      .map((entry) => entry.id),
  );
  for (const layerVersion of getGameVersionLineage(version)) {
    const layer = versionDiffs[layerVersion]?.[category];
    for (const deletedId of layer?.deletedIds ?? []) ids.delete(deletedId);
    for (const entry of layer?.upserts ?? []) ids.add(entry.id);
  }
  if (category === 'recipes' && getSpecialRecipe(entityId, version)) return true;
  return ids.has(entityId);
}

export function isBaselineProduct(id: string, version: GameVersion = activeGameVersion()): boolean {
  return hasGameDefinition('products', id, version);
}

export function isBaselineMachine(id: string, version: GameVersion = activeGameVersion()): boolean {
  return hasGameDefinition('machines', id, version);
}

export function isBaselineResearch(
  id: string,
  version: GameVersion = activeGameVersion(),
): boolean {
  return hasGameDefinition('researches', id, version);
}

export function isBaselineRecipe(id: string, version: GameVersion = activeGameVersion()): boolean {
  return hasGameDefinition('recipes', id, version);
}

export function hasProductOverride(
  id: string,
  version: GameVersion = activeGameVersion(),
): boolean {
  return hasEffectiveOverride('product', id, version);
}

export function hasMachineOverride(
  id: string,
  version: GameVersion = activeGameVersion(),
): boolean {
  return hasEffectiveOverride('machine', id, version);
}

export function hasResearchOverride(
  id: string,
  version: GameVersion = activeGameVersion(),
): boolean {
  return hasEffectiveOverride('research', id, version);
}

export function hasRecipeOverride(id: string, version: GameVersion = activeGameVersion()): boolean {
  return (
    hasEffectiveOverride('recipe', id, version) ||
    hasEffectiveOverride('special_recipe', id, version)
  );
}
