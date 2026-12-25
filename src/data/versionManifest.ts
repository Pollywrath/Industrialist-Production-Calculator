import type { GameDifficulty } from '../types/globalSettings';
import type { GameVersion } from './gameVersions';

export type ProfitMultiplier = (globalPollution: number) => number;

export interface RuleSetDelta {
  added?: string[];
  removed?: string[];
}

export interface DifficultyRulesPatch {
  research?: {
    blockedResearchSeeds?: RuleSetDelta;
    alwaysUnlockedResearchIds?: RuleSetDelta;
    unlockAllResearch?: boolean;
  };
  worldSettings?: {
    defaultsOnSelect?: { oreNodesEnabled?: boolean };
    forced?: { oreNodesEnabled?: boolean | null };
    minimumGlobalPollution?: number | null;
  };
  machineAccess?: {
    allMachinesAvailable?: boolean;
    forceVariantsAndLimited?: boolean;
  };
}

export interface ResolvedDifficultyRules {
  research: {
    blockedResearchSeeds: string[];
    alwaysUnlockedResearchIds: string[];
    unlockAllResearch: boolean;
  };
  worldSettings: {
    defaultsOnSelect: { oreNodesEnabled?: boolean };
    forced: { oreNodesEnabled?: boolean };
    minimumGlobalPollution: number | null;
  };
  machineAccess: {
    allMachinesAvailable: boolean;
    forceVariantsAndLimited: boolean;
  };
}

export interface VersionManifest {
  id: GameVersion;
  label: string;
  parent: GameVersion | null;
  capabilities?: {
    productSpecificHeatCapacity?: boolean;
  };
  deletedSpecialRecipeIds: string[];
  structuralRecipeChanges?: string[];
  taxonomy: {
    categories: {
      added: Record<string, string[]>;
      deleted: string[];
      changed: Record<
        string,
        {
          renamedTo?: string;
          subcategoriesAdded?: string[];
          subcategoriesDeleted?: string[];
          subcategoriesChanged?: Record<string, string>;
        }
      >;
    };
    difficulties: {
      added: Partial<Record<GameDifficulty, string>>;
      deleted: GameDifficulty[];
      changed: Partial<Record<GameDifficulty, string>>;
    };
  };
  difficultyRules: Partial<Record<GameDifficulty, DifficultyRulesPatch>>;
  productIcons: {
    added: string[];
    changed: Record<string, string | null>;
    deleted: string[];
    cameWithProduct: string[];
    aliases: Record<string, string>;
  };
  profitMultipliers: Record<GameDifficulty, ProfitMultiplier>;
}

const manifestModules = import.meta.glob<{ manifest: VersionManifest }>(
  './versions/*/manifest.ts',
  { eager: true },
);

export const VERSION_MANIFESTS = Object.values(manifestModules).reduce(
  (manifests, module) => {
    manifests[module.manifest.id] = module.manifest;
    return manifests;
  },
  {} as Record<GameVersion, VersionManifest>,
);

export function getVersionManifest(version: GameVersion): VersionManifest {
  const manifest = VERSION_MANIFESTS[version];
  if (!manifest) throw new Error(`[Game Data] Missing manifest for version ${version}.`);
  return manifest;
}

export function getVersionManifestLineage(version: GameVersion): VersionManifest[] {
  const lineage: VersionManifest[] = [];
  let current: VersionManifest | undefined = getVersionManifest(version);
  while (current) {
    lineage.unshift(current);
    current = current.parent ? getVersionManifest(current.parent) : undefined;
  }
  return lineage;
}

export function supportsProductSpecificHeatCapacity(version: GameVersion): boolean {
  let enabled = false;
  for (const manifest of getVersionManifestLineage(version)) {
    enabled = manifest.capabilities?.productSpecificHeatCapacity ?? enabled;
  }
  return enabled;
}

function applyRuleSetDelta(current: string[], delta: RuleSetDelta | undefined): string[] {
  if (!delta) return current;
  const values = new Set(current);
  for (const removed of delta.removed ?? []) values.delete(removed);
  for (const added of delta.added ?? []) values.add(added);
  return [...values];
}

export function getDifficultyRulesForVersion(
  version: GameVersion,
  difficulty: GameDifficulty,
): ResolvedDifficultyRules {
  const rules: ResolvedDifficultyRules = {
    research: {
      blockedResearchSeeds: [],
      alwaysUnlockedResearchIds: [],
      unlockAllResearch: false,
    },
    worldSettings: {
      defaultsOnSelect: {},
      forced: {},
      minimumGlobalPollution: null,
    },
    machineAccess: {
      allMachinesAvailable: false,
      forceVariantsAndLimited: false,
    },
  };

  for (const manifest of getVersionManifestLineage(version)) {
    const patch = manifest.difficultyRules[difficulty];
    if (!patch) continue;

    rules.research.blockedResearchSeeds = applyRuleSetDelta(
      rules.research.blockedResearchSeeds,
      patch.research?.blockedResearchSeeds,
    );
    rules.research.alwaysUnlockedResearchIds = applyRuleSetDelta(
      rules.research.alwaysUnlockedResearchIds,
      patch.research?.alwaysUnlockedResearchIds,
    );
    if (patch.research?.unlockAllResearch !== undefined) {
      rules.research.unlockAllResearch = patch.research.unlockAllResearch;
    }

    Object.assign(rules.worldSettings.defaultsOnSelect, patch.worldSettings?.defaultsOnSelect);
    for (const [key, value] of Object.entries(patch.worldSettings?.forced ?? {})) {
      if (value === null) {
        delete rules.worldSettings.forced[key as keyof typeof rules.worldSettings.forced];
      } else {
        rules.worldSettings.forced[key as keyof typeof rules.worldSettings.forced] = value;
      }
    }
    if (patch.worldSettings?.minimumGlobalPollution !== undefined) {
      rules.worldSettings.minimumGlobalPollution = patch.worldSettings.minimumGlobalPollution;
    }

    if (patch.machineAccess?.allMachinesAvailable !== undefined) {
      rules.machineAccess.allMachinesAvailable = patch.machineAccess.allMachinesAvailable;
    }
    if (patch.machineAccess?.forceVariantsAndLimited !== undefined) {
      rules.machineAccess.forceVariantsAndLimited = patch.machineAccess.forceVariantsAndLimited;
    }
  }

  return rules;
}

export function getTaxonomyForVersion(version: GameVersion): Record<string, string[]> {
  const taxonomy: Record<string, string[]> = {};
  for (const manifest of getVersionManifestLineage(version)) {
    for (const category of manifest.taxonomy.categories.deleted) delete taxonomy[category];
    for (const [category, subcategories] of Object.entries(manifest.taxonomy.categories.added)) {
      taxonomy[category] = [...subcategories];
    }
    for (const [category, change] of Object.entries(manifest.taxonomy.categories.changed)) {
      const subcategories = new Set(taxonomy[category] ?? []);
      for (const removed of change.subcategoriesDeleted ?? []) subcategories.delete(removed);
      for (const added of change.subcategoriesAdded ?? []) subcategories.add(added);
      for (const [oldName, newName] of Object.entries(change.subcategoriesChanged ?? {})) {
        if (subcategories.delete(oldName)) subcategories.add(newName);
      }
      if (change.renamedTo) {
        delete taxonomy[category];
        taxonomy[change.renamedTo] = [...subcategories];
      } else {
        taxonomy[category] = [...subcategories];
      }
    }
  }
  return taxonomy;
}

export function getDifficultyOptionsForVersion(
  version: GameVersion,
): { value: GameDifficulty; label: string }[] {
  const difficulties = new Map<GameDifficulty, string>();
  for (const manifest of getVersionManifestLineage(version)) {
    for (const difficulty of manifest.taxonomy.difficulties.deleted) {
      difficulties.delete(difficulty);
    }
    for (const [difficulty, label] of Object.entries(manifest.taxonomy.difficulties.added)) {
      difficulties.set(difficulty as GameDifficulty, label);
    }
    for (const [difficulty, label] of Object.entries(manifest.taxonomy.difficulties.changed)) {
      difficulties.set(difficulty as GameDifficulty, label);
    }
  }
  return Array.from(difficulties, ([value, label]) => ({ value, label }));
}

export function getProductIconId(productId: string, version: GameVersion): string | null {
  let iconId: string | null = productId;
  for (const manifest of getVersionManifestLineage(version)) {
    if (manifest.productIcons.deleted.includes(productId)) iconId = null;
    if (
      manifest.productIcons.added.includes(productId) ||
      manifest.productIcons.cameWithProduct.includes(productId)
    ) {
      iconId = productId;
    }
    if (Object.prototype.hasOwnProperty.call(manifest.productIcons.changed, productId)) {
      iconId = manifest.productIcons.changed[productId];
    }
    if (manifest.productIcons.aliases[productId]) {
      iconId = manifest.productIcons.aliases[productId];
    }
  }
  return iconId;
}
