import type { Machine, Product, Recipe, Research } from '../types/data';
import { GAME_VERSIONS, type GameVersion } from './gameVersions';
import {
  getAllMachines,
  getAllProducts,
  getAllRecipes,
  getAllResearches,
  getDeletedEntityIds,
  getDeletedMachine,
  getDeletedProduct,
  getDeletedRecipe,
  getDeletedResearch,
  getStaticMachines,
  getStaticProducts,
  getStaticRecipes,
  getStaticResearches,
} from './lookup';

export interface VersionedDataEntry<T> {
  entry: T;
  effectiveVersion: GameVersion;
  deleted?: boolean;
}

function collectEntries<T extends { id: string; version?: GameVersion }>(
  getEntries: (version: GameVersion) => T[],
  getStaticEntries: (version: GameVersion) => T[],
  getDeletedEntry: (id: string, version: GameVersion) => T | undefined,
  category: 'product' | 'machine' | 'recipe' | 'research',
  selectedVersion: GameVersion,
): VersionedDataEntry<T>[] {
  const entries = new Map<string, VersionedDataEntry<T>>();
  for (const version of GAME_VERSIONS) {
    for (const entry of getEntries(version.id)) {
      entries.set(entry.id, { entry, effectiveVersion: version.id });
    }
  }
  for (const version of GAME_VERSIONS) {
    for (const entry of getStaticEntries(version.id)) {
      if (!entries.has(entry.id)) {
        entries.set(entry.id, { entry, effectiveVersion: version.id });
      }
    }
  }

  const selectedEntries = new Map(getEntries(selectedVersion).map((entry) => [entry.id, entry]));
  for (const id of entries.keys()) {
    const selectedEntry = selectedEntries.get(id);
    if (selectedEntry) {
      entries.set(id, { entry: selectedEntry, effectiveVersion: selectedVersion });
    }
  }
  for (const id of getDeletedEntityIds(category, selectedVersion, { includeOverrides: false })) {
    if (entries.has(id)) continue;
    const entry = getDeletedEntry(id, selectedVersion);
    if (entry) {
      entries.set(id, {
        entry,
        effectiveVersion: selectedVersion,
        deleted: true,
      });
    }
  }
  return Array.from(entries.values());
}

export function getAllVersionedProducts(version: GameVersion): VersionedDataEntry<Product>[] {
  return collectEntries(
    getAllProducts,
    (targetVersion) =>
      getStaticProducts(targetVersion).filter(
        (product) => product.id !== 'any_fluid' && product.id !== 'any_item',
      ),
    getDeletedProduct,
    'product',
    version,
  );
}

export function getAllVersionedMachines(version: GameVersion): VersionedDataEntry<Machine>[] {
  return collectEntries(getAllMachines, getStaticMachines, getDeletedMachine, 'machine', version);
}

export function getAllVersionedRecipes(version: GameVersion): VersionedDataEntry<Recipe>[] {
  return collectEntries(getAllRecipes, getStaticRecipes, getDeletedRecipe, 'recipe', version);
}

export function getAllVersionedResearches(version: GameVersion): VersionedDataEntry<Research>[] {
  return collectEntries(
    getAllResearches,
    getStaticResearches,
    getDeletedResearch,
    'research',
    version,
  );
}
