import type React from 'react';
import { isRecipeNode } from '../../../../types/nodes';
import type { CanvasNode, HandleRef } from '../../../../types/nodes';
import type { HandleDataType, Recipe } from '../../../../types/data';
import type { NodeFlowResult } from '../../../../types/solver';
import type { GameVersion } from '../../../../data/gameVersions';
import { getProduct, resolveActiveRecipe } from '../../../../data/lookup';
import { getSpecialRecipe } from '../../../../data/registry';
import { useUIStore, getEffectiveToggleId } from '../../../../stores/useUIStore';
import { useFlowStore } from '../../../../stores/useFlowStore';
import { useFlowResultStore } from '../../../../stores/useFlowResultStore';
import { useGlobalSettingsStore } from '../../../../stores/useGlobalSettingsStore';
import { useDataStore } from '../../../../stores/useDataStore';
import {
  canPerformTutorialAction,
  completeTutorialAction,
  isTutorialActive,
} from '../../../../stores/useTutorialStore';
import { getNormalizedCycleTime, getRateMultiplier } from '../../../../utils/recipeComputation';
import { parseHandleId } from '../../../../utils/idGenerator';
import { calculateBalancedMachineCount } from '../../../../solver/systemicBalancer';
import { constrainMachineCount } from '../../../../utils/machineCountConstraint';
import { getLinkedFlowStreamForPort } from '../../../../utils/linkedFlow';
import {
  getRecipeEntryHandleType,
  productTypeToHandleDataType,
} from '../../../../utils/handleTypes';

export type ProxyFlowValue = NodeFlowResult | Recipe | string | undefined;

export interface ProxyFlowInfo {
  label: string;
  rate: number;
  isFlipped: boolean;
  handleDataType: HandleDataType | '';
}

export interface ProxyFlowContext {
  inputProxyHandleIds: string[];
  outputProxyHandleIds: string[];
  proxyNodes: Array<CanvasNode | undefined>;
  proxyFlowData: ProxyFlowValue[];
  hasFreshSolveSnapshot: boolean;
  rateMode: 'second' | 'minute' | 'hour' | 'raw';
  getDisplayProductName: (productId: string, gameVersion?: GameVersion) => string;
}

export function handleGroupRectClick(
  ref: HandleRef,
  nodeId: string,
  inputProxyHandleIds: string[],
  outputProxyHandleIds: string[],
): void {
  if (
    isTutorialActive() &&
    !canPerformTutorialAction({ type: 'node-rect', nodeId, side: ref.side, index: ref.index })
  ) {
    return;
  }
  const internalHandleId =
    ref.side === 'input' ? inputProxyHandleIds[ref.index] : outputProxyHandleIds[ref.index];
  if (!internalHandleId) return;
  const parsed = parseHandleId(internalHandleId);
  if (!parsed) return;
  const internalNode = useFlowStore.getState().nodesMap.get(parsed.nodeId);
  if (!isRecipeNode(internalNode)) return;
  const flowResultState = useFlowResultStore.getState();
  const recipe =
    flowResultState.nodeRecipes[internalNode.id] ??
    resolveActiveRecipe(internalNode.data.recipeId, internalNode.data.settings, internalNode.id);
  if (!recipe) return;
  const list = parsed.side === 'input' ? recipe.inputs : recipe.outputs;
  const entry = list[parsed.index];
  if (!entry) return;
  const resolvedProductId = flowResultState.resolvedProducts[internalHandleId] ?? '';
  const isConcrete =
    resolvedProductId !== '' &&
    resolvedProductId !== 'any_fluid' &&
    resolvedProductId !== 'any_item';
  const concreteProductId = isConcrete ? resolvedProductId : null;
  const isPlaceholder = entry.product_id === 'any_fluid' || entry.product_id === 'any_item';
  const productIdToPass = concreteProductId ?? (isPlaceholder ? null : entry.product_id);
  useUIStore
    .getState()
    .setRecipeSelectorOpen(true, productIdToPass, parsed.side, parsed.nodeId, parsed.index);
  completeTutorialAction({ type: 'node-rect', nodeId, side: ref.side, index: ref.index });
}

export function handleGroupSquareClick(e: React.MouseEvent, handleId: string): void {
  if (isTutorialActive()) {
    e.stopPropagation();
    return;
  }
  if (getEffectiveToggleId(useUIStore.getState()) === 'delete_mode') {
    e.stopPropagation();
    useFlowStore.getState().deleteEdgesConnectedToHandle(handleId);
  }
}

export function handleGroupDoubleClick(
  ref: HandleRef,
  nodeId: string,
  inputProxyHandleIds: string[],
  outputProxyHandleIds: string[],
): void {
  if (
    isTutorialActive() &&
    !canPerformTutorialAction({
      type: 'node-handle-double',
      nodeId,
      side: ref.side,
      index: ref.index,
    })
  ) {
    return;
  }
  const internalHandleId =
    ref.side === 'input' ? inputProxyHandleIds[ref.index] : outputProxyHandleIds[ref.index];
  if (!internalHandleId) return;
  const parsed = parseHandleId(internalHandleId);
  if (!parsed) return;
  const { nodes, edges, graphVersion, nodesMap } = useFlowStore.getState();
  const internalNode = nodesMap.get(parsed.nodeId);
  if (!isRecipeNode(internalNode)) return;
  const flowResultState = useFlowResultStore.getState();
  if (
    flowResultState.graphVersion !== graphVersion ||
    flowResultState.dataDbVersion !== useDataStore.getState().dbVersion
  ) {
    return;
  }
  const recipe = flowResultState.nodeRecipes[internalNode.id];
  if (!recipe) return;
  const recipeNodes = nodes.filter(isRecipeNode);
  const recipeNodeIds = new Set(recipeNodes.map((n) => n.id));
  const recipeEdges = edges.filter(
    (edge) => recipeNodeIds.has(edge.source) && recipeNodeIds.has(edge.target),
  );
  const hasEdges = recipeEdges.some(
    (edge) => edge.sourceHandle === internalHandleId || edge.targetHandle === internalHandleId,
  );
  if (!hasEdges) return;
  const globalSettings = useGlobalSettingsStore.getState().settings;
  const list = parsed.side === 'input' ? recipe.inputs : recipe.outputs;
  const entry = list[parsed.index];
  if (!entry) return;
  const linkedFlowStream = getLinkedFlowStreamForPort(
    recipe,
    getSpecialRecipe(internalNode.data.recipeId, internalNode.data.gameVersion),
    parsed.side,
    parsed.index,
  );
  if (entry.quantity <= 0 && !linkedFlowStream) return;
  const targetNode = recipeNodes.find((node) => node.id === parsed.nodeId);
  if (!targetNode || targetNode.data.machineCountConstraint?.kind === 'locked') return;
  const newMachineCount = constrainMachineCount(
    targetNode.data,
    calculateBalancedMachineCount(
      parsed.nodeId,
      parsed,
      recipe,
      recipeNodes,
      recipeEdges,
      flowResultState.results,
      flowResultState.resolvedProducts,
      globalSettings,
      flowResultState.nodeRecipes,
    ),
  );
  useFlowStore.getState().updateNodeData(parsed.nodeId, { machineCount: newMachineCount });
  completeTutorialAction({ type: 'node-handle-double', nodeId, side: ref.side, index: ref.index });
}

export function resolveProxyFlowInfo(ctx: ProxyFlowContext, ref: HandleRef): ProxyFlowInfo {
  const invalid: ProxyFlowInfo = {
    label: 'Invalid',
    rate: 0,
    isFlipped: false,
    handleDataType: '',
  };
  const internalHandleId =
    ref.side === 'input' ? ctx.inputProxyHandleIds[ref.index] : ctx.outputProxyHandleIds[ref.index];
  if (!internalHandleId) return invalid;
  const parsed = parseHandleId(internalHandleId);
  if (!parsed) return invalid;
  const proxyIndex = ref.side === 'input' ? ref.index : ctx.inputProxyHandleIds.length + ref.index;
  const internalNode = ctx.proxyNodes[proxyIndex];
  if (!isRecipeNode(internalNode)) return invalid;
  const flowDataIndex = proxyIndex * 3;
  const flowResult = ctx.proxyFlowData[flowDataIndex] as NodeFlowResult | undefined;
  const committedRecipe = ctx.proxyFlowData[flowDataIndex + 1] as Recipe | undefined;
  const recipe = ctx.hasFreshSolveSnapshot
    ? committedRecipe
    : (resolveActiveRecipe(
        internalNode.data.recipeId,
        internalNode.data.settings,
        internalNode.id,
        undefined,
        { gameVersion: internalNode.data.gameVersion },
      ) ?? committedRecipe);
  const scaleFactor = recipe ? getNormalizedCycleTime(recipe.cycle_time, ctx.rateMode) : 1;
  const staleResolvedProduct = (ctx.proxyFlowData[flowDataIndex + 2] as string | undefined) ?? '';
  const list = parsed.side === 'input' ? recipe?.inputs : recipe?.outputs;
  const entry = list?.[parsed.index];
  const resolvedProduct =
    (ctx.hasFreshSolveSnapshot ? staleResolvedProduct : '') || entry?.product_id || '';
  const label = ctx.getDisplayProductName(resolvedProduct, internalNode.data.gameVersion);
  const override = getRecipeEntryHandleType(entry);
  const handleDataType =
    override ??
    productTypeToHandleDataType(
      getProduct(resolvedProduct || entry?.product_id || '', internalNode.data.gameVersion)?.type,
    ) ??
    '';
  const isVariable = !!entry?.variable;
  const flows = parsed.side === 'input' ? flowResult?.inputFlows : flowResult?.outputFlows;
  const connectedFlow = flows?.[parsed.index]?.connected ?? 0;
  const actualFlow = ctx.hasFreshSolveSnapshot && flowResult ? connectedFlow : 0;
  let rate: number;
  if (isVariable) {
    rate = actualFlow * scaleFactor;
  } else if (recipe) {
    const qty = entry ? entry.quantity : 0;
    const machineCount = internalNode.data.machineCount ?? 0;
    const multiplier = getRateMultiplier(recipe.cycle_time, ctx.rateMode);
    rate = qty * machineCount * multiplier;
  } else {
    rate = 0;
  }
  let isFlipped = false;
  if (ctx.hasFreshSolveSnapshot && flowResult && !isVariable) {
    isFlipped =
      parsed.side === 'input'
        ? (flows?.[parsed.index]?.hasDeficiency ?? false)
        : (flows?.[parsed.index]?.hasExcess ?? false);
  }
  return { label, rate, isFlipped, handleDataType };
}
