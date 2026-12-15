import { resolveActiveRecipe } from '../data/lookup';
import { LEGACY_GAME_VERSION, type GameVersion } from '../data/gameVersions';
import { getVersionManifestLineage } from '../data/versionManifest';
import { isAppConnectionValid } from '../canvas/connectionValidation';
import { useFlowStore } from '../stores/useFlowStore';
import { isRecipeNode, type RecipeNodeType } from '../types/nodes';

export function hasSameRecipeProductStructure(
  left: { inputs: { product_id: string }[]; outputs: { product_id: string }[] },
  right: { inputs: { product_id: string }[]; outputs: { product_id: string }[] },
) {
  return (
    left.inputs.map((entry) => entry.product_id).join('\u0000') ===
      right.inputs.map((entry) => entry.product_id).join('\u0000') &&
    left.outputs.map((entry) => entry.product_id).join('\u0000') ===
      right.outputs.map((entry) => entry.product_id).join('\u0000')
  );
}

type RecipeNodeVersionData = Pick<RecipeNodeType, 'id' | 'data'>;

function getRecipeAtVersion(node: RecipeNodeVersionData, version: GameVersion) {
  return resolveActiveRecipe(node.data.recipeId, node.data.settings, node.id, undefined, {
    gameVersion: version,
  });
}

function hasStructuralChangeBetweenVersions(
  recipeId: string,
  sourceVersion: GameVersion,
  targetVersion: GameVersion,
): boolean {
  const sourceLineage = getVersionManifestLineage(sourceVersion);
  const targetLineage = getVersionManifestLineage(targetVersion);
  let sharedLineageLength = 0;

  while (
    sharedLineageLength < sourceLineage.length &&
    sharedLineageLength < targetLineage.length &&
    sourceLineage[sharedLineageLength].id === targetLineage[sharedLineageLength].id
  ) {
    sharedLineageLength += 1;
  }

  return [
    ...sourceLineage.slice(sharedLineageLength),
    ...targetLineage.slice(sharedLineageLength),
  ].some((manifest) => manifest.structuralRecipeChanges?.includes(recipeId));
}

export function requiresManualRecipeNodeVersionUpdate(
  node: RecipeNodeVersionData,
  targetVersion: GameVersion,
) {
  const sourceVersion = node.data.gameVersion ?? LEGACY_GAME_VERSION;
  if (sourceVersion === targetVersion) return false;

  const currentRecipe = getRecipeAtVersion(node, sourceVersion);
  const targetRecipe = getRecipeAtVersion(node, targetVersion);
  return (
    !!currentRecipe &&
    !!targetRecipe &&
    (hasStructuralChangeBetweenVersions(node.data.recipeId, sourceVersion, targetVersion) ||
      !hasSameRecipeProductStructure(currentRecipe, targetRecipe))
  );
}

export function updateRecipeNodeToVersion(nodeId: string, targetVersion: GameVersion) {
  const flowStore = useFlowStore.getState();
  const currentNode = flowStore.nodesMap.get(nodeId);
  if (!isRecipeNode(currentNode) || currentNode.data.gameVersion === targetVersion) return false;

  const targetRecipe = getRecipeAtVersion(currentNode, targetVersion);
  if (!targetRecipe) return false;

  const nextNodes = flowStore.nodes.map((node) =>
    node.id === nodeId && isRecipeNode(node)
      ? {
          ...node,
          data: {
            ...node.data,
            gameVersion: targetVersion,
            needsVersionMigration: false,
            inputOrder: targetRecipe.inputs.map((_, index) => index),
            outputOrder: targetRecipe.outputs.map((_, index) => index),
          },
        }
      : node,
  );
  const recipeEdges = flowStore.edges.filter((edge) => !edge.id.startsWith('proxy-'));
  const compatibleEdges = recipeEdges.filter((edge) =>
    isAppConnectionValid(edge, {
      nodes: nextNodes,
      edges: recipeEdges,
      excludeEdgeId: edge.id,
    }),
  );

  flowStore.setNodesAndEdges(nextNodes, compatibleEdges);
  return true;
}
