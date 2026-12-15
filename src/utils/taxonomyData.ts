import { DEFAULT_GAME_VERSION, type GameVersion } from '../data/gameVersions';
import { getTaxonomyForVersion } from '../data/versionManifest';
export { getTaxonomyForVersion } from '../data/versionManifest';

export const CANONICAL_CATEGORY_MAP = getTaxonomyForVersion(DEFAULT_GAME_VERSION);

export const UNIQUE_CATEGORIES = Object.keys(CANONICAL_CATEGORY_MAP).sort();
export const UNIQUE_SUBCATEGORIES = Array.from(
  new Set(Object.values(CANONICAL_CATEGORY_MAP).flat()),
).sort();

export function getTaxonomyCategories(version: GameVersion = DEFAULT_GAME_VERSION): string[] {
  return Object.keys(getTaxonomyForVersion(version)).sort();
}

export function getTaxonomySubcategories(version: GameVersion = DEFAULT_GAME_VERSION): string[] {
  return Array.from(new Set(Object.values(getTaxonomyForVersion(version)).flat())).sort();
}

export function getTaxonomySubcategoriesForCategory(
  category: string,
  version: GameVersion = DEFAULT_GAME_VERSION,
): string[] {
  return (getTaxonomyForVersion(version)[category] ?? []).slice().sort();
}

export function isValidTaxonomy(
  category: string,
  subcategory: string,
  version: GameVersion = DEFAULT_GAME_VERSION,
): boolean {
  const taxonomy = getTaxonomyForVersion(version);
  if (!Object.prototype.hasOwnProperty.call(taxonomy, category)) {
    return false;
  }
  const allowedSubs = taxonomy[category];
  return allowedSubs.includes(subcategory);
}
