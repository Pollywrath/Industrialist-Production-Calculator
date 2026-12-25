import type { Edge } from '@xyflow/react';
import { isGroupNode, isRecipeNode } from '../types/nodes';
import type { CanvasNode } from '../types/nodes';
import type { EdgeControlPoint } from '../types/edges';
import { parseHandleId, buildHandleId } from '../utils/idGenerator';
import {
  computeSpecialRecipeWithSettings,
  getAllResearches,
  getStaticResearches,
  getRecipe,
  resolveActiveRecipe,
} from '../data/lookup';
import { resolveIncomingSpecialRecipe } from '../data/registry';
import { LEGACY_GAME_VERSION, parseDataOverrideId } from '../data/gameVersions';
import { getBlockedResearchIds } from '../data/researchRules';
import { getDifficultyRulesForVersion } from '../data/versionManifest';
import { useGlobalSettingsStore } from '../stores/useGlobalSettingsStore';
import type {
  SavedNode,
  SavedRecipeNode,
  SavedEdge,
  SaveData,
  GlobalSettings,
} from '../types/saves';
import {
  migrateSaveData as migrateSaveDataStrict,
  SaveMigrationError,
  type RecipePortCounts,
} from './saveMigrations';

export const CURRENT_SAVE_VERSION = 5;

function sanitizeSavedPoints(raw: unknown): EdgeControlPoint[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    throw new Error('[Persistence] Cannot save malformed edge control points.');
  }

  const points: EdgeControlPoint[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') {
      throw new Error(`[Persistence] Cannot save malformed edge control point at index ${i}.`);
    }

    const point = item as { x?: number; y?: number };
    if (
      typeof point.x !== 'number' ||
      !Number.isFinite(point.x) ||
      typeof point.y !== 'number' ||
      !Number.isFinite(point.y)
    ) {
      throw new Error(`[Persistence] Cannot save non-finite edge control point at index ${i}.`);
    }

    points.push({ x: point.x, y: point.y });
  }

  return points.length > 0 ? points : undefined;
}

function resolveRecipePorts(
  node: SavedRecipeNode,
  globalSettings: GlobalSettings | undefined,
  overrides: SaveData['dataOverrides'],
): RecipePortCounts | undefined {
  const override = overrides?.find((entry) => {
    const parsed = parseDataOverrideId(entry.id);
    return (
      parsed?.category === 'recipe' &&
      parsed.entityId === node.recipeId &&
      parsed.version === node.gameVersion
    );
  });
  if (override) {
    if (override.data._tombstone) return undefined;
    if (Array.isArray(override.data.inputs) && Array.isArray(override.data.outputs)) {
      return { inputs: override.data.inputs.length, outputs: override.data.outputs.length };
    }
  }
  const specialOverride = overrides?.find((entry) => {
    const parsed = parseDataOverrideId(entry.id);
    return (
      parsed?.category === 'special_recipe' &&
      parsed.entityId === node.recipeId &&
      parsed.version === node.gameVersion
    );
  });
  if (specialOverride) {
    const definition = resolveIncomingSpecialRecipe(
      node.recipeId,
      node.gameVersion,
      specialOverride.data,
    );
    if (!definition) return undefined;
    const recipe = computeSpecialRecipeWithSettings(
      definition,
      node.settings ?? {},
      node.gameVersion,
      {
        globalSettings: globalSettings
          ? {
              ...useGlobalSettingsStore.getState().settings,
              ...globalSettings,
              gameVersion: node.gameVersion,
            }
          : undefined,
        flowRatesResolved: true,
      },
    );
    return { inputs: recipe.inputs.length, outputs: recipe.outputs.length };
  }
  const recipe =
    resolveActiveRecipe(node.recipeId, node.settings, undefined, undefined, {
      globalSettings: {
        ...useGlobalSettingsStore.getState().settings,
        ...(globalSettings ?? {}),
        gameVersion: node.gameVersion,
      },
      gameVersion: node.gameVersion,
    }) ?? getRecipe(node.recipeId, node.gameVersion);
  const inputs = recipe?.inputs;
  const outputs = recipe?.outputs;
  if (!Array.isArray(inputs) || !Array.isArray(outputs)) return undefined;
  return { inputs: inputs.length, outputs: outputs.length };
}

export function migrateSaveData(
  rawData: unknown,
  recipeOverridesForValidation?: SaveData['dataOverrides'],
): SaveData {
  const migrated = migrateSaveDataStrict(
    rawData,
    CURRENT_SAVE_VERSION,
    (node, globalSettings, overrides) => resolveRecipePorts(node, globalSettings, overrides),
    recipeOverridesForValidation,
    true,
  );

  validateUnlockedResearches(migrated.globalSettings, recipeOverridesForValidation);
  return migrated;
}

function validateUnlockedResearches(
  settings: GlobalSettings | undefined,
  overrides: SaveData['dataOverrides'],
): void {
  const currentSettings = useGlobalSettingsStore.getState().settings;
  const difficulty = settings?.difficulty ?? currentSettings.difficulty;
  const gameVersion = settings?.gameVersion ?? currentSettings.gameVersion;
  if (getDifficultyRulesForVersion(gameVersion, difficulty).research.unlockAllResearch) return;

  const unlockedIds = new Set(settings?.unlockedResearchIds ?? currentSettings.unlockedResearchIds);
  const prerequisitesByResearchId = new Map<string, unknown>(
    getStaticResearches(gameVersion).map((research) => [research.id, research.prerequisites]),
  );

  const versionOverrides = (overrides ?? [])
    .map((override) => ({ override, parsed: parseDataOverrideId(override.id) }))
    .filter(({ parsed }) => parsed?.category === 'research' && parsed.version === gameVersion);
  for (const { override, parsed } of versionOverrides) {
    const researchId = parsed!.entityId;
    if (!researchId) continue;
    if (override.data._tombstone) {
      prerequisitesByResearchId.delete(researchId);
    } else if (
      Object.hasOwn(override.data, 'prerequisites') ||
      !prerequisitesByResearchId.has(researchId)
    ) {
      prerequisitesByResearchId.set(researchId, override.data.prerequisites);
    }
  }

  const dependentsByResearchId = new Map<string, string[]>();
  for (const researchId of prerequisitesByResearchId.keys()) {
    dependentsByResearchId.set(researchId, []);
  }
  for (const [researchId, prerequisites] of prerequisitesByResearchId) {
    if (!Array.isArray(prerequisites)) continue;
    for (const prerequisite of prerequisites) {
      if (typeof prerequisite !== 'string' || !prerequisite.startsWith('s_')) continue;
      dependentsByResearchId.get(prerequisite)?.push(researchId);
    }
  }
  const blockedResearchIds = getBlockedResearchIds(gameVersion, difficulty, dependentsByResearchId);

  const fail = (reason: string): never => {
    throw new SaveMigrationError(
      `Cannot load save: globalSettings.unlockedResearchIds ${reason}. The input data was not modified.`,
    );
  };

  for (const researchId of unlockedIds) {
    if (!prerequisitesByResearchId.has(researchId)) {
      return fail(`references unknown research "${researchId}"`);
    }
    if (blockedResearchIds.has(researchId)) {
      return fail(`contains research "${researchId}" that is unavailable in ${difficulty} mode`);
    }
    const prerequisites = prerequisitesByResearchId.get(researchId);
    const prerequisiteList: unknown[] | undefined = Array.isArray(prerequisites)
      ? prerequisites
      : undefined;
    if (!prerequisiteList) {
      return fail(`cannot validate prerequisites for research "${researchId}"`);
    }

    for (const prerequisite of prerequisiteList) {
      if (typeof prerequisite !== 'string' || prerequisite.length === 0) {
        return fail(`contains a malformed prerequisite for research "${researchId}"`);
      }
      if (!prerequisite.startsWith('s_')) continue;
      if (!prerequisitesByResearchId.has(prerequisite)) {
        return fail(`research "${researchId}" references unknown prerequisite "${prerequisite}"`);
      }
      if (!unlockedIds.has(prerequisite)) {
        return fail(
          `research "${researchId}" is unlocked while prerequisite "${prerequisite}" is locked`,
        );
      }
    }
  }
}

export function serializeCanvas(
  nodes: CanvasNode[],
  edges: Edge[],
  allOverrides?: { id: string; data: Record<string, unknown> }[],
): SaveData {
  const savedNodes: SavedNode[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (isRecipeNode(n)) {
      savedNodes.push({
        id: n.id,
        type: 'recipe',
        recipeId: n.data.recipeId,
        gameVersion: n.data.gameVersion ?? LEGACY_GAME_VERSION,
        needsVersionMigration: n.data.needsVersionMigration || undefined,
        machineCount: n.data.machineCount,
        machineCountConstraint: n.data.machineCountConstraint,
        inputOrder: n.data.inputOrder,
        outputOrder: n.data.outputOrder,
        position: { x: n.position.x, y: n.position.y },
        settings: n.data.settings ?? {},
        isTarget: n.data.isTarget,
        groupId: n.data.groupId,
        hidden: n.hidden || undefined,
      });
    } else if (isGroupNode(n)) {
      savedNodes.push({
        id: n.id,
        type: 'group',
        label: n.data.label,
        collapsed: n.data.collapsed,
        inputProxyHandleIds: n.data.inputProxyHandleIds,
        outputProxyHandleIds: n.data.outputProxyHandleIds,
        position: { x: n.position.x, y: n.position.y },
      });
    }
  }

  const savedEdges: SavedEdge[] = [];
  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    if (edge.id.startsWith('proxy-')) continue;
    if (!edge.sourceHandle || !edge.targetHandle) {
      throw new Error(`[Persistence] Cannot save edge ${edge.id} without both port handles.`);
    }

    const sourceParsed = parseHandleId(edge.sourceHandle);
    const targetParsed = parseHandleId(edge.targetHandle);
    if (
      !sourceParsed ||
      sourceParsed.nodeId !== edge.source ||
      sourceParsed.side !== 'output' ||
      !targetParsed ||
      targetParsed.nodeId !== edge.target ||
      targetParsed.side !== 'input'
    ) {
      throw new Error(`[Persistence] Cannot save edge ${edge.id} with malformed port handles.`);
    }

    savedEdges.push({
      id: edge.id,
      source: edge.source,
      sourceIndex: sourceParsed.index,
      target: edge.target,
      targetIndex: targetParsed.index,
      controlPoints: sanitizeSavedPoints(
        (edge.data as { controlPoints?: unknown } | undefined)?.controlPoints,
      ),
      orthogonalTurns: sanitizeSavedPoints(
        (edge.data as { orthogonalTurns?: unknown } | undefined)?.orthogonalTurns,
      ),
      hidden: edge.hidden || undefined,
    });
  }

  const globalSettings: GlobalSettings = { ...useGlobalSettingsStore.getState().settings };
  if (
    getDifficultyRulesForVersion(
      globalSettings.gameVersion ?? useGlobalSettingsStore.getState().settings.gameVersion,
      globalSettings.difficulty ?? 'normal',
    ).research.unlockAllResearch
  ) {
    delete globalSettings.unlockedResearchIds;
  }

  return migrateSaveData(
    {
      version: CURRENT_SAVE_VERSION,
      nodes: savedNodes,
      edges: savedEdges,
      globalSettings,
      dataOverrides: allOverrides && allOverrides.length > 0 ? allOverrides : undefined,
    },
    allOverrides,
  );
}

export function deserializeCanvas(
  saveData: unknown,
  recipeOverridesForValidation?: SaveData['dataOverrides'],
): {
  nodes: CanvasNode[];
  edges: Edge[];
  globalSettings?: GlobalSettings;
} {
  const canvasData =
    typeof saveData === 'object' && saveData !== null && !Array.isArray(saveData)
      ? { ...(saveData as Record<string, unknown>), dataOverrides: undefined }
      : saveData;
  const migrated = migrateSaveData(canvasData, recipeOverridesForValidation);
  const nodes: CanvasNode[] = migrated.nodes.map((savedNode) => {
    if (savedNode.type === 'group') {
      return {
        id: savedNode.id,
        type: 'group',
        position: savedNode.position,
        data: {
          label: savedNode.label,
          collapsed: savedNode.collapsed,
          handlesReady: false,
          inputProxyHandleIds: savedNode.inputProxyHandleIds,
          outputProxyHandleIds: savedNode.outputProxyHandleIds,
        },
      };
    }

    return {
      id: savedNode.id,
      type: 'recipe',
      position: savedNode.position,
      hidden: savedNode.hidden || undefined,
      data: {
        recipeId: savedNode.recipeId,
        gameVersion: savedNode.gameVersion,
        needsVersionMigration: savedNode.needsVersionMigration,
        machineCount: savedNode.machineCount,
        machineCountConstraint: savedNode.machineCountConstraint,
        inputOrder: savedNode.inputOrder,
        outputOrder: savedNode.outputOrder,
        settings: savedNode.settings,
        isTarget: savedNode.isTarget,
        groupId: savedNode.groupId,
      },
    };
  });

  const edges: Edge[] = migrated.edges.map((savedEdge) => {
    const edgeData =
      (savedEdge.controlPoints && savedEdge.controlPoints.length > 0) ||
      (savedEdge.orthogonalTurns && savedEdge.orthogonalTurns.length > 0)
        ? {
            ...(savedEdge.controlPoints && savedEdge.controlPoints.length > 0
              ? { controlPoints: savedEdge.controlPoints }
              : {}),
            ...(savedEdge.orthogonalTurns && savedEdge.orthogonalTurns.length > 0
              ? { orthogonalTurns: savedEdge.orthogonalTurns }
              : {}),
          }
        : undefined;

    return {
      id: savedEdge.id,
      type: 'recipe',
      source: savedEdge.source,
      target: savedEdge.target,
      sourceHandle: buildHandleId(savedEdge.source, 'output', savedEdge.sourceIndex),
      targetHandle: buildHandleId(savedEdge.target, 'input', savedEdge.targetIndex),
      data: edgeData,
      hidden: savedEdge.hidden || undefined,
    };
  });

  return { nodes, edges, globalSettings: migrated.globalSettings };
}

export function applySaveSettings(settings: GlobalSettings | undefined): void {
  if (!settings) {
    useGlobalSettingsStore.getState().importSettings({ gameVersion: LEGACY_GAME_VERSION });
    return;
  }

  const store = useGlobalSettingsStore.getState();
  const difficulty = settings.difficulty ?? store.settings.difficulty;
  const versionResearchIds = getAllResearches(
    settings.gameVersion ?? store.settings.gameVersion,
  ).map((research) => research.id);
  const unlockedResearchIds = getDifficultyRulesForVersion(
    settings.gameVersion ?? store.settings.gameVersion,
    difficulty,
  ).research.unlockAllResearch
    ? versionResearchIds
    : settings.unlockedResearchIds;

  store.importSettings({
    ...settings,
    ...(unlockedResearchIds === undefined ? {} : { unlockedResearchIds }),
  });
}

export { SaveMigrationError };
