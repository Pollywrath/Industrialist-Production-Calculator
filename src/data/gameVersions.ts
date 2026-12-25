import { VERSION_MANIFESTS } from './versionManifest';

export type GameVersion = '1.0' | '1.1';

export const GAME_VERSIONS = Object.values(VERSION_MANIFESTS)
  .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
  .map(({ id, label, parent }) => ({ id, label, parent })) as {
  id: GameVersion;
  label: string;
  parent: GameVersion | null;
}[];

const roots = GAME_VERSIONS.filter((version) => version.parent === null);
if (roots.length !== 1) throw new Error('[Game Data] Expected exactly one root game version.');
export const ROOT_GAME_VERSION: GameVersion = roots[0].id;
export const LEGACY_GAME_VERSION: GameVersion = ROOT_GAME_VERSION;
export const DEFAULT_GAME_VERSION: GameVersion =
  GAME_VERSIONS[GAME_VERSIONS.length - 1]?.id ?? LEGACY_GAME_VERSION;

export function isGameVersion(value: unknown): value is GameVersion {
  return typeof value === 'string' && GAME_VERSIONS.some((version) => version.id === value);
}

export function normalizeGameVersion(
  value: unknown,
  fallback: GameVersion = LEGACY_GAME_VERSION,
): GameVersion {
  return isGameVersion(value) ? value : fallback;
}

export function getGameVersionLineage(version: GameVersion): GameVersion[] {
  const lineage: GameVersion[] = [];
  let current: GameVersion | null = version;
  while (current) {
    lineage.unshift(current);
    current = GAME_VERSIONS.find((entry) => entry.id === current)?.parent ?? null;
  }
  return lineage;
}

export function makeDataOverrideId(
  category: string,
  entityId: string,
  version: GameVersion,
): string {
  return `${category}:${version}:${entityId}`;
}

export function parseDataOverrideId(id: string): {
  category: string;
  entityId: string;
  version: GameVersion;
} | null {
  const separator = id.indexOf(':');
  if (separator <= 0) return null;
  const category = id.slice(0, separator);
  const rest = id.slice(separator + 1);
  const nextSeparator = rest.indexOf(':');
  if (nextSeparator < 0) {
    return { category, entityId: rest, version: LEGACY_GAME_VERSION };
  }

  const possibleVersion = rest.slice(0, nextSeparator);
  if (!isGameVersion(possibleVersion)) {
    return { category, entityId: rest, version: LEGACY_GAME_VERSION };
  }
  return {
    category,
    version: possibleVersion,
    entityId: rest.slice(nextSeparator + 1),
  };
}

export interface VersionedLayer<T extends { id: string }> {
  version: GameVersion;
  upserts: T[];
  deletedIds: string[];
}

export interface VersionedOverride {
  id: string;
  data: Record<string, unknown>;
}

export function resolveVersionedEntities<T extends { id: string; version?: GameVersion }>(
  baseline: T[],
  layers: VersionedLayer<T>[],
  overrides: VersionedOverride[],
  category: string,
  targetVersion: GameVersion,
): T[] {
  const records = new Map<string, T>();
  for (const entry of baseline) {
    if (records.has(entry.id)) {
      throw new Error(`[Game Data] Duplicate ${category} ID "${entry.id}" in root baseline.`);
    }
    records.set(entry.id, { ...entry, version: entry.version ?? ROOT_GAME_VERSION });
  }

  const applyLayer = (version: GameVersion, upserts: T[], deletedIds: string[]) => {
    const upsertIds = new Set<string>();
    for (const record of upserts) {
      if (upsertIds.has(record.id)) {
        throw new Error(
          `[Game Data] Duplicate ${category} ID "${record.id}" in V${version} layer.`,
        );
      }
      upsertIds.add(record.id);
    }
    for (const id of deletedIds) records.delete(id);
    for (const record of upserts) {
      records.set(record.id, { ...record, version });
    }
  };

  for (const version of getGameVersionLineage(targetVersion).slice(1)) {
    const layer = layers.find((entry) => entry.version === version);
    if (layer) applyLayer(version, layer.upserts, layer.deletedIds);
    else applyLayer(version, [], []);
  }

  for (const override of overrides) {
    const parsed = parseDataOverrideId(override.id);
    if (!parsed || parsed.category !== category || parsed.version !== targetVersion) continue;
    if (override.data._tombstone) {
      records.delete(parsed.entityId);
    } else {
      const replacement = { ...override.data, id: parsed.entityId, version: targetVersion } as T;
      records.set(parsed.entityId, replacement);
    }
  }
  return Array.from(records.values());
}
