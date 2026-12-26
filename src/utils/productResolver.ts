import type { ReactFlowNode, ReactFlowEdge } from '../types/solver';
import type { HandleDataType, Recipe } from '../types/data';
import type { GlobalSettings } from '../types/globalSettings';
import { getProduct, getRecipe, resolveActiveRecipe } from '../data/lookup';
import { getRecipeEntryHandleType, productTypeToHandleDataType } from './handleTypes';
import { parseHandleId, buildHandleId } from './idGenerator';
import { isRecipeNode } from '../types/nodes';

export type EdgeLookupMap = Map<string, ReactFlowEdge[]>;

const edgeOrderLookups = new WeakMap<EdgeLookupMap, Map<string, number>>();

type ResolveProductForRecipe = (side: 'input' | 'output', index: number) => string;

function createRecipeResolutionHelpers(
  nodeId: string,
  edgeLookup: EdgeLookupMap,
  resolveProduct: ResolveProductForRecipe,
  machineCount: number,
) {
  return {
    resolveProduct,
    machineCount,
    getConnectionOrder: (side: 'input' | 'output', index: number) =>
      getHandleConnectionOrder(buildHandleId(nodeId, side, index), edgeLookup),
    hasConnection: (side: 'input' | 'output', index: number) => {
      const handleId = buildHandleId(nodeId, side, index);
      return (edgeLookup.get(handleId)?.length ?? 0) > 0;
    },
  };
}

let lastEdges: ReactFlowEdge[] | null = null;
let lastLookup: EdgeLookupMap | null = null;

export function buildEdgeLookupMap(edges: ReactFlowEdge[]): EdgeLookupMap {
  if (edges === lastEdges && lastLookup) {
    return lastLookup;
  }
  const map = createEdgeLookupMap(edges);
  lastEdges = edges;
  lastLookup = map;
  return map;
}

export function createEdgeLookupMap(edges: ReactFlowEdge[]): EdgeLookupMap {
  const map = new Map<string, ReactFlowEdge[]>();
  const edgeOrders = new Map<string, number>();
  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    edgeOrders.set(edge.id, i);
    if (edge.sourceHandle) {
      let list = map.get(edge.sourceHandle);
      if (!list) {
        list = [];
        map.set(edge.sourceHandle, list);
      }
      list.push(edge);
    }
    if (edge.targetHandle) {
      let list = map.get(edge.targetHandle);
      if (!list) {
        list = [];
        map.set(edge.targetHandle, list);
      }
      list.push(edge);
    }
  }
  edgeOrderLookups.set(map, edgeOrders);
  return map;
}

export function getHandleConnectionOrder(
  handleId: string,
  edgeLookup: EdgeLookupMap,
): number | undefined {
  const connectedEdges = edgeLookup.get(handleId);
  const edgeOrders = edgeOrderLookups.get(edgeLookup);
  if (!connectedEdges || !edgeOrders) return undefined;

  let firstOrder: number | undefined;
  for (const edge of connectedEdges) {
    const edgeOrder = edgeOrders.get(edge.id);
    if (edgeOrder !== undefined && (firstOrder === undefined || edgeOrder < firstOrder)) {
      firstOrder = edgeOrder;
    }
  }
  return firstOrder;
}

interface StructuralRecipeCacheEntry {
  data: ReactFlowNode['data'];
  globalSettings?: GlobalSettings;
  recipe: Recipe | undefined;
}

const structuralRecipeCache = new WeakMap<
  Map<string, ReactFlowNode>,
  Map<string, StructuralRecipeCacheEntry>
>();

function getStructuralRecipe(
  nodeId: string,
  nodesMap: Map<string, ReactFlowNode>,
  globalSettings?: GlobalSettings,
): Recipe | undefined {
  const node = nodesMap.get(nodeId);
  if (!node || !isRecipeNode(node)) return undefined;

  let nodeCache = structuralRecipeCache.get(nodesMap);
  if (!nodeCache) {
    nodeCache = new Map();
    structuralRecipeCache.set(nodesMap, nodeCache);
  }

  const cached = nodeCache.get(nodeId);
  if (cached && cached.data === node.data && cached.globalSettings === globalSettings) {
    return cached.recipe;
  }

  const structuralHelpers = {
    resolveProduct: () => '',
    hasConnection: () => false,
    getFlowRate: () => 0,
    getConnectionOrder: () => undefined,
    flowRatesResolved: false,
  };
  const recipe = resolveActiveRecipe(
    node.data.recipeId,
    node.data.settings,
    nodeId,
    structuralHelpers,
    {
      suppressStoreTemperatureOverrides: true,
      globalSettings,
      gameVersion: node.data.gameVersion,
    },
  );
  nodeCache.set(nodeId, { data: node.data, globalSettings, recipe });
  return recipe;
}

function getRecipeEntry(recipe: Recipe | undefined, side: 'input' | 'output', index: number) {
  return side === 'input' ? recipe?.inputs[index] : recipe?.outputs[index];
}

function isConcreteProduct(productId: string | undefined): productId is string {
  return !!productId && productId !== 'any_fluid' && productId !== 'any_item';
}

function resolveLinkedWildcardProduct(
  startHandleId: string,
  nodesMap: Map<string, ReactFlowNode>,
  edgeLookup: EdgeLookupMap,
  cache: Map<string, string>,
  globalSettings?: GlobalSettings,
): string | undefined {
  const start = parseHandleId(startHandleId);
  if (!start) return undefined;

  const startRecipe = getStructuralRecipe(start.nodeId, nodesMap, globalSettings);
  const startEntry = getRecipeEntry(startRecipe, start.side, start.index);
  if (!isConcreteProduct(startEntry?.product_id) && !startEntry?.product_link_id?.trim()) {
    return undefined;
  }
  const startLinkId = startEntry?.product_link_id?.trim();
  if (!startLinkId || isConcreteProduct(startEntry?.product_id)) return undefined;

  const queuedHandles = [startHandleId];
  const visitedHandles = new Set<string>();
  const componentHandles: string[] = [];
  const edgeOrders = edgeOrderLookups.get(edgeLookup);
  let selectedProductId: string | undefined;
  let selectedOrder = Number.POSITIVE_INFINITY;

  const considerProduct = (productId: string | undefined, order: number | undefined) => {
    if (!isConcreteProduct(productId)) return;
    const candidateOrder = order ?? Number.POSITIVE_INFINITY;
    if (!selectedProductId || candidateOrder < selectedOrder) {
      selectedProductId = productId;
      selectedOrder = candidateOrder;
    }
  };

  for (let queueIndex = 0; queueIndex < queuedHandles.length; queueIndex++) {
    const handleId = queuedHandles[queueIndex];
    if (visitedHandles.has(handleId)) continue;
    visitedHandles.add(handleId);

    const parsed = parseHandleId(handleId);
    if (!parsed) continue;
    const recipe = getStructuralRecipe(parsed.nodeId, nodesMap, globalSettings);
    const entry = getRecipeEntry(recipe, parsed.side, parsed.index);
    const linkId = entry?.product_link_id?.trim();
    componentHandles.push(handleId);
    if (!linkId && isConcreteProduct(entry?.product_id)) {
      considerProduct(entry?.product_id, getHandleConnectionOrder(handleId, edgeLookup));
      continue;
    }

    if (linkId) {
      considerProduct(entry?.product_id, getHandleConnectionOrder(handleId, edgeLookup));

      const linkedEntries = [
        ...(recipe?.inputs.map((candidate, index) => ({
          side: 'input' as const,
          index,
          candidate,
        })) ?? []),
        ...(recipe?.outputs.map((candidate, index) => ({
          side: 'output' as const,
          index,
          candidate,
        })) ?? []),
      ];
      for (const linkedEntry of linkedEntries) {
        if (linkedEntry.candidate.product_link_id?.trim() === linkId) {
          queuedHandles.push(buildHandleId(parsed.nodeId, linkedEntry.side, linkedEntry.index));
        }
      }
    }

    const connectedEdges = edgeLookup.get(handleId) ?? [];
    for (const edge of connectedEdges) {
      const isSource = edge.sourceHandle === handleId;
      const otherNodeId = isSource ? edge.target : edge.source;
      const otherHandleId = isSource ? edge.targetHandle : edge.sourceHandle;
      if (!otherHandleId) continue;

      const otherParsed = parseHandleId(otherHandleId);
      if (!otherParsed) continue;
      const otherRecipe = getStructuralRecipe(otherNodeId, nodesMap, globalSettings);
      const otherEntry = getRecipeEntry(otherRecipe, otherParsed.side, otherParsed.index);
      const otherLinkId = otherEntry?.product_link_id?.trim();
      if (otherLinkId || !isConcreteProduct(otherEntry?.product_id)) {
        queuedHandles.push(otherHandleId);
      } else {
        considerProduct(otherEntry?.product_id, edgeOrders?.get(edge.id));
      }
    }
  }

  if (!selectedProductId) return undefined;
  for (const handleId of componentHandles) cache.set(handleId, selectedProductId);
  return selectedProductId;
}

export function resolveHandleProduct(
  nodeId: string,
  side: 'input' | 'output',
  index: number,
  nodesMap: Map<string, ReactFlowNode>,
  edgesOrLookup: ReactFlowEdge[] | EdgeLookupMap,
  visited: Set<string> = new Set(),
  cache: Map<string, string> = new Map(),
  globalSettings?: GlobalSettings,
): string {
  const handleId = buildHandleId(nodeId, side, index);
  if (visited.has(handleId)) {
    return '';
  }

  const cached = cache.get(handleId);
  if (cached !== undefined) {
    return cached;
  }

  visited.add(handleId);

  const node = nodesMap.get(nodeId);
  if (!node) return '';
  const nodeVersion = isRecipeNode(node) ? node.data.gameVersion : undefined;

  const edgeLookup =
    edgesOrLookup instanceof Map ? edgesOrLookup : buildEdgeLookupMap(edgesOrLookup);

  const linkedWildcardProduct = resolveLinkedWildcardProduct(
    handleId,
    nodesMap,
    edgeLookup,
    cache,
    globalSettings,
  );
  if (linkedWildcardProduct) {
    cache.set(handleId, linkedWildcardProduct);
    return linkedWildcardProduct;
  }

  const resolveFromConnectedHandles = (s: 'input' | 'output', idx: number): string => {
    const currentHandleId = buildHandleId(nodeId, s, idx);
    const connectedEdges = edgeLookup.get(currentHandleId) ?? [];

    for (let i = 0; i < connectedEdges.length; i++) {
      const edge = connectedEdges[i];
      const otherNodeId = s === 'input' ? edge.source : edge.target;
      const otherHandleId = s === 'input' ? edge.sourceHandle : edge.targetHandle;
      if (!otherHandleId) continue;

      const parsed = parseHandleId(otherHandleId);
      if (!parsed) continue;

      const resolved = resolveHandleProduct(
        otherNodeId,
        parsed.side,
        parsed.index,
        nodesMap,
        edgeLookup,
        new Set(visited),
        cache,
        globalSettings,
      );

      if (resolved && resolved !== 'any_fluid' && resolved !== 'any_item') {
        return resolved;
      }
    }

    return '';
  };

  const helpers = createRecipeResolutionHelpers(
    nodeId,
    edgeLookup,
    (s, idx) => {
      const requestedHandleId = buildHandleId(nodeId, s, idx);
      if (requestedHandleId === handleId) {
        return resolveFromConnectedHandles(s, idx);
      }
      return resolveHandleProduct(
        nodeId,
        s,
        idx,
        nodesMap,
        edgeLookup,
        visited,
        cache,
        globalSettings,
      );
    },
    nodesMap.get(nodeId)?.data.machineCount ?? 1,
  );
  const recipe = resolveActiveRecipe(node.data.recipeId, node.data.settings, nodeId, helpers, {
    suppressStoreTemperatureOverrides: true,
    globalSettings,
    gameVersion: nodeVersion,
  });
  if (!recipe) return '';

  const list = side === 'input' ? recipe.inputs : recipe.outputs;
  const entry = list[index];
  if (!entry) return '';

  const baseProductId = entry.product_id;
  if (baseProductId !== 'any_fluid' && baseProductId !== 'any_item') {
    cache.set(handleId, baseProductId);
    return baseProductId;
  }

  const connectedEdges = edgeLookup.get(handleId) ?? [];

  for (let i = 0; i < connectedEdges.length; i++) {
    const edge = connectedEdges[i];
    const otherNodeId = side === 'input' ? edge.source : edge.target;
    const otherHandleId = side === 'input' ? edge.sourceHandle : edge.targetHandle;
    if (!otherHandleId) continue;

    const parsed = parseHandleId(otherHandleId);
    if (!parsed) continue;

    const resolved = resolveHandleProduct(
      otherNodeId,
      parsed.side,
      parsed.index,
      nodesMap,
      edgeLookup,
      visited,
      cache,
      globalSettings,
    );

    if (resolved && resolved !== 'any_fluid' && resolved !== 'any_item') {
      cache.set(handleId, resolved);
      return resolved;
    }
  }

  cache.set(handleId, baseProductId);
  return baseProductId;
}

export function resolveHandleType(
  nodeId: string,
  side: 'input' | 'output',
  index: number,
  nodesMap: Map<string, ReactFlowNode>,
  edgesOrLookup: ReactFlowEdge[] | EdgeLookupMap,
  productCache: Map<string, string> = new Map(),
  globalSettings?: GlobalSettings,
): HandleDataType | '' {
  const node = nodesMap.get(nodeId);
  if (!node) return '';
  const nodeVersion = isRecipeNode(node) ? node.data.gameVersion : undefined;

  const edgeLookup =
    edgesOrLookup instanceof Map ? edgesOrLookup : buildEdgeLookupMap(edgesOrLookup);
  const helpers = createRecipeResolutionHelpers(
    nodeId,
    edgeLookup,
    (s, idx) =>
      resolveHandleProduct(
        nodeId,
        s,
        idx,
        nodesMap,
        edgeLookup,
        new Set(),
        productCache,
        globalSettings,
      ),
    node.data.machineCount ?? 1,
  );
  const recipe = resolveActiveRecipe(node.data.recipeId, node.data.settings, nodeId, helpers, {
    suppressStoreTemperatureOverrides: true,
    globalSettings,
    gameVersion: nodeVersion,
  });
  const list = side === 'input' ? recipe?.inputs : recipe?.outputs;
  const entry = list?.[index];
  const override = getRecipeEntryHandleType(entry);
  if (override) return override;

  const declaredRecipe = getRecipe(node.data.recipeId, nodeVersion);
  const declaredEntry = (side === 'input' ? declaredRecipe?.inputs : declaredRecipe?.outputs)?.[
    index
  ];
  const declaredOverride = getRecipeEntryHandleType(declaredEntry);
  if (declaredOverride) return declaredOverride;

  const wildcardProductId = [entry?.product_id, declaredEntry?.product_id].find(
    (productId) => productId === 'any_fluid' || productId === 'any_item',
  );
  if (wildcardProductId) {
    const wildcardProduct = getProduct(wildcardProductId, nodeVersion);
    return productTypeToHandleDataType(wildcardProduct?.type) ?? '';
  }

  const productId = resolveHandleProduct(
    nodeId,
    side,
    index,
    nodesMap,
    edgeLookup,
    new Set(),
    productCache,
    globalSettings,
  );
  const product = getProduct(productId || entry?.product_id || '', nodeVersion);
  return productTypeToHandleDataType(product?.type) ?? '';
}

export function computeResolvedProducts(
  nodesMap: Map<string, ReactFlowNode>,
  edges: ReactFlowEdge[],
  globalSettings?: GlobalSettings,
  edgeLookup: EdgeLookupMap = buildEdgeLookupMap(edges),
): Record<string, string> {
  const resolved: Record<string, string> = {};
  const cache = new Map<string, string>();

  for (const node of nodesMap.values()) {
    const helpers = createRecipeResolutionHelpers(
      node.id,
      edgeLookup,
      (s, idx) =>
        resolveHandleProduct(
          node.id,
          s,
          idx,
          nodesMap,
          edgeLookup,
          new Set(),
          cache,
          globalSettings,
        ),
      node.data.machineCount ?? 1,
    );
    const recipe = resolveActiveRecipe(node.data.recipeId, node.data.settings, node.id, helpers, {
      suppressStoreTemperatureOverrides: true,
      globalSettings,
    });
    if (!recipe) continue;

    for (let idx = 0; idx < recipe.inputs.length; idx++) {
      const handleId = buildHandleId(node.id, 'input', idx);
      resolved[handleId] = resolveHandleProduct(
        node.id,
        'input',
        idx,
        nodesMap,
        edgeLookup,
        new Set(),
        cache,
        globalSettings,
      );
    }
    for (let idx = 0; idx < recipe.outputs.length; idx++) {
      const handleId = buildHandleId(node.id, 'output', idx);
      resolved[handleId] = resolveHandleProduct(
        node.id,
        'output',
        idx,
        nodesMap,
        edgeLookup,
        new Set(),
        cache,
        globalSettings,
      );
    }
  }

  return resolved;
}
