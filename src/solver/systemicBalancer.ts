import type {
  NodeFlowResult,
  ReactFlowEdge,
  ReactFlowNode,
  SolverConnection,
} from '../types/solver';
import type { Recipe } from '../types/data';
import type { GlobalSettings } from '../types/globalSettings';
import type { HandleRef } from '../types/nodes';
import { buildHandleId, parseHandleId } from '../utils/idGenerator';
import { getSpecialRecipe } from '../data/registry';
import { isRecipeNode } from '../types/nodes';
import { calculateMachineCountFromRate } from '../utils/recipeComputation';
import { getLinkedFlowStreamForPort } from '../utils/linkedFlow';
import { solveFlowPipeline } from './solverPipeline';
import { getRateTolerance, normalizeSolverRate, RATE_NUMERICAL_ZERO } from '../utils/precision';

const PHI = (Math.sqrt(5) - 1) / 2;

interface ComponentPortRef {
  nodeId: string;
  side: 'input' | 'output';
  index: number;
}

interface ComponentScope {
  ports: ComponentPortRef[];
  connections: SolverConnection[];
}

function resolvePortQuantity(recipe: Recipe, side: 'input' | 'output', index: number): number {
  const list = side === 'input' ? recipe.inputs : recipe.outputs;
  return list[index]?.quantity ?? 0;
}

function buildProductScopedComponent(
  nodeId: string,
  ref: HandleRef,
  edges: ReactFlowEdge[],
  resolvedProducts: Record<string, string>,
): ComponentScope | null {
  const clickedHandleId = buildHandleId(nodeId, ref.side, ref.index);
  const clickedProductId = resolvedProducts[clickedHandleId];
  if (!clickedProductId) return null;

  const adjacency = new Map<
    string,
    Array<{ neighborHandleId: string; edgeId: string; connection: SolverConnection }>
  >();

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    const sourceHandleId = edge.sourceHandle;
    const targetHandleId = edge.targetHandle;
    if (!sourceHandleId || !targetHandleId) continue;

    const sourceParsed = parseHandleId(sourceHandleId);
    const targetParsed = parseHandleId(targetHandleId);
    if (!sourceParsed || !targetParsed) continue;

    const edgeProductId = resolvedProducts[sourceHandleId] || resolvedProducts[targetHandleId];
    if (edgeProductId !== clickedProductId) continue;

    const connection: SolverConnection = {
      id: edge.id,
      sourceNodeId: edge.source,
      sourceOutputIndex: sourceParsed.index,
      sourceRate: 0,
      targetNodeId: edge.target,
      targetInputIndex: targetParsed.index,
      targetRate: 0,
    };

    const sourceAdjacency = adjacency.get(sourceHandleId) ?? [];
    sourceAdjacency.push({ neighborHandleId: targetHandleId, edgeId: edge.id, connection });
    adjacency.set(sourceHandleId, sourceAdjacency);

    const targetAdjacency = adjacency.get(targetHandleId) ?? [];
    targetAdjacency.push({ neighborHandleId: sourceHandleId, edgeId: edge.id, connection });
    adjacency.set(targetHandleId, targetAdjacency);
  }

  const visitedHandles = new Set<string>();
  const ports: ComponentPortRef[] = [];
  const connectionsById = new Map<string, SolverConnection>();
  const queue: string[] = [clickedHandleId];
  let queueIndex = 0;

  while (queueIndex < queue.length) {
    const handleId = queue[queueIndex++];
    if (visitedHandles.has(handleId)) continue;
    visitedHandles.add(handleId);

    const parsed = parseHandleId(handleId);
    if (parsed) {
      ports.push({ nodeId: parsed.nodeId, side: parsed.side, index: parsed.index });
    }

    const neighbors = adjacency.get(handleId);
    if (!neighbors) continue;
    for (let i = 0; i < neighbors.length; i++) {
      const neighbor = neighbors[i];
      connectionsById.set(neighbor.edgeId, neighbor.connection);
      queue.push(neighbor.neighborHandleId);
    }
  }

  if (connectionsById.size === 0) return null;
  return { ports, connections: Array.from(connectionsById.values()) };
}

function getUnmet(flowResults: Map<string, NodeFlowResult>, port: ComponentPortRef): number {
  const nodeFlows = flowResults.get(port.nodeId);
  const flow =
    port.side === 'input' ? nodeFlows?.inputFlows[port.index] : nodeFlows?.outputFlows[port.index];
  if (!flow) return 0;
  return normalizeSolverRate(port.side === 'input' ? flow.deficit : flow.excess);
}

interface LinkedFlowBalance {
  targetRate: number;
  baseQuantity: number;
}

interface LinkedFlowContext {
  nodeId: string;
  inputIndex: number;
  outputIndex: number;
  flowPerMachine: number;
  machineCount: number;
}

function findLinkedFlowContext(
  nodeId: string,
  side: 'input' | 'output',
  index: number,
  nodesById: Map<string, ReactFlowNode>,
  nodeRecipes: Record<string, Recipe>,
): LinkedFlowContext | undefined {
  const node = nodesById.get(nodeId);
  if (!node || !isRecipeNode(node)) return undefined;
  const recipe = nodeRecipes[nodeId];
  if (!recipe) return undefined;
  const specialRecipe = getSpecialRecipe(node.data.recipeId, node.data.gameVersion);
  const stream = getLinkedFlowStreamForPort(recipe, specialRecipe, side, index);
  if (!stream) return undefined;

  const flowPerMachine = recipe.inputs[stream.inputIndex]?.quantity ?? 0;
  return {
    nodeId,
    inputIndex: stream.inputIndex,
    outputIndex: stream.outputIndex,
    flowPerMachine,
    machineCount: Math.max(0, node.data.machineCount ?? 1),
  };
}

function getLinkedFlowSideRates(
  context: LinkedFlowContext,
  edges: ReactFlowEdge[],
  flowResults: Map<string, NodeFlowResult>,
  resolvedProducts: Record<string, string>,
  nodeRecipes: Record<string, Recipe>,
): { inputRate: number; outputRate: number } {
  const recipe = nodeRecipes[context.nodeId];
  const inputHandle = buildHandleId(context.nodeId, 'input', context.inputIndex);
  const outputHandle = buildHandleId(context.nodeId, 'output', context.outputIndex);
  const productId = resolvedProducts[inputHandle] || recipe?.inputs[context.inputIndex]?.product_id;
  const seenInputs = new Set<string>();
  const seenOutputs = new Set<string>();
  let inputRate = 0;
  let outputRate = 0;

  for (const edge of edges) {
    if (!edge.sourceHandle || !edge.targetHandle) continue;
    const edgeProductId =
      resolvedProducts[edge.sourceHandle] || resolvedProducts[edge.targetHandle];
    if (productId && edgeProductId !== productId) continue;

    if (edge.target === context.nodeId && edge.targetHandle === inputHandle) {
      if (seenInputs.has(edge.sourceHandle)) continue;
      seenInputs.add(edge.sourceHandle);
      const source = parseHandleId(edge.sourceHandle);
      if (!source || source.side !== 'output') continue;
      inputRate += flowResults.get(edge.source)?.outputFlows[source.index]?.rate ?? 0;
    }

    if (edge.source === context.nodeId && edge.sourceHandle === outputHandle) {
      if (seenOutputs.has(edge.targetHandle)) continue;
      seenOutputs.add(edge.targetHandle);
      const target = parseHandleId(edge.targetHandle);
      if (!target || target.side !== 'input') continue;
      outputRate += flowResults.get(edge.target)?.inputFlows[target.index]?.rate ?? 0;
    }
  }

  return { inputRate, outputRate };
}

function getLinkedFlowBalance(
  nodeId: string,
  ref: HandleRef,
  recipe: Recipe,
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  flowResults: Map<string, NodeFlowResult>,
  resolvedProducts: Record<string, string>,
  nodeRecipes: Record<string, Recipe> | undefined,
): LinkedFlowBalance | undefined {
  if (!nodeRecipes) return undefined;

  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const directContext = findLinkedFlowContext(nodeId, ref.side, ref.index, nodesById, nodeRecipes);
  if (directContext) {
    const { inputRate, outputRate } = getLinkedFlowSideRates(
      directContext,
      edges,
      flowResults,
      resolvedProducts,
      nodeRecipes,
    );
    return {
      targetRate: ref.side === 'input' ? inputRate : outputRate,
      baseQuantity: directContext.flowPerMachine,
    };
  }

  const clickedHandleId = buildHandleId(nodeId, ref.side, ref.index);
  const contexts = new Map<string, LinkedFlowContext>();
  for (const edge of edges) {
    if (ref.side === 'output' && edge.source === nodeId && edge.sourceHandle === clickedHandleId) {
      const target = edge.targetHandle ? parseHandleId(edge.targetHandle) : null;
      if (target?.side !== 'input') continue;
      const context = findLinkedFlowContext(
        edge.target,
        'input',
        target.index,
        nodesById,
        nodeRecipes,
      );
      if (context) contexts.set(`${context.nodeId}:${context.inputIndex}`, context);
    } else if (
      ref.side === 'input' &&
      edge.target === nodeId &&
      edge.targetHandle === clickedHandleId
    ) {
      const source = edge.sourceHandle ? parseHandleId(edge.sourceHandle) : null;
      if (source?.side !== 'output') continue;
      const context = findLinkedFlowContext(
        edge.source,
        'output',
        source.index,
        nodesById,
        nodeRecipes,
      );
      if (context) contexts.set(`${context.nodeId}:${context.inputIndex}`, context);
    }
  }
  if (contexts.size === 0) return undefined;

  let targetRate = 0;
  for (const context of contexts.values()) {
    const { inputRate, outputRate } = getLinkedFlowSideRates(
      context,
      edges,
      flowResults,
      resolvedProducts,
      nodeRecipes,
    );
    const capacity = context.flowPerMachine * context.machineCount;
    if (ref.side === 'output') {
      targetRate += inputRate > outputRate ? capacity : Math.min(outputRate, capacity);
    } else {
      targetRate += outputRate > inputRate ? capacity : Math.min(inputRate, capacity);
    }
  }

  const entry = (ref.side === 'input' ? recipe.inputs : recipe.outputs)[ref.index];
  if (!entry) return undefined;
  return { targetRate, baseQuantity: entry.quantity };
}

function getLinkedStreamTargetRateForSource(
  nodeId: string,
  ref: HandleRef,
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  flowResults: Map<string, NodeFlowResult>,
  resolvedProducts: Record<string, string>,
  nodeRecipes: Record<string, Recipe> | undefined,
): number | undefined {
  if (ref.side !== 'output' || !nodeRecipes) return undefined;

  const clickedProductId = resolvedProducts[buildHandleId(nodeId, 'output', ref.index)];
  if (!clickedProductId) return undefined;

  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const visitedStreams = new Set<string>();
  let hasTerminalTarget = false;
  let totalTargetRate = 0;

  const visitLinkedInput = (linkedNodeId: string, inputIndex: number): void => {
    const linkedRecipe = nodeRecipes[linkedNodeId];
    const linkedInput = linkedRecipe?.inputs[inputIndex];
    const linkId = linkedInput?.product_link_id?.trim();
    if (!linkedInput?.variable || !linkId) return;

    const streamKey = `${linkedNodeId}:${linkId}`;
    if (visitedStreams.has(streamKey)) return;
    visitedStreams.add(streamKey);

    const linkedOutputIndex = linkedRecipe.outputs.findIndex(
      (output) => output.variable && output.product_link_id?.trim() === linkId,
    );
    if (linkedOutputIndex < 0) return;

    const outputHandleId = buildHandleId(linkedNodeId, 'output', linkedOutputIndex);
    const outputEdges = edges.filter(
      (edge) => edge.source === linkedNodeId && edge.sourceHandle === outputHandleId,
    );
    if (outputEdges.length === 0) {
      hasTerminalTarget = true;
      totalTargetRate += flowResults.get(linkedNodeId)?.inputFlows[inputIndex]?.rate ?? 0;
      return;
    }

    for (const edge of outputEdges) {
      if (!edge.targetHandle) continue;
      const edgeProductId = resolvedProducts[outputHandleId] || resolvedProducts[edge.targetHandle];
      if (edgeProductId !== clickedProductId) continue;

      const targetNode = nodesById.get(edge.target);
      const parsedTarget = parseHandleId(edge.targetHandle);
      if (!targetNode || !parsedTarget || parsedTarget.side !== 'input') continue;

      const targetRecipe = nodeRecipes[targetNode.id];
      const targetInput = targetRecipe?.inputs[parsedTarget.index];
      if (targetInput?.variable && targetInput.product_link_id?.trim()) {
        const targetInputProduct = resolvedProducts[edge.targetHandle];
        if (targetInputProduct === clickedProductId) {
          visitLinkedInput(targetNode.id, parsedTarget.index);
          continue;
        }
      }

      hasTerminalTarget = true;
      totalTargetRate += flowResults.get(targetNode.id)?.inputFlows[parsedTarget.index]?.rate ?? 0;
    }
  };

  for (const edge of edges) {
    if (edge.source !== nodeId || !edge.sourceHandle || !edge.targetHandle) continue;
    const parsedSource = parseHandleId(edge.sourceHandle);
    const parsedTarget = parseHandleId(edge.targetHandle);
    if (!parsedSource || parsedSource.side !== 'output' || parsedSource.index !== ref.index)
      continue;
    if (!parsedTarget || parsedTarget.side !== 'input') continue;

    const edgeProductId =
      resolvedProducts[edge.sourceHandle] || resolvedProducts[edge.targetHandle];
    if (edgeProductId !== clickedProductId) continue;

    const targetRecipe = nodeRecipes[edge.target];
    const targetInput = targetRecipe?.inputs[parsedTarget.index];
    if (targetInput?.variable && targetInput.product_link_id?.trim()) {
      visitLinkedInput(edge.target, parsedTarget.index);
    } else {
      hasTerminalTarget = true;
      totalTargetRate += flowResults.get(edge.target)?.inputFlows[parsedTarget.index]?.rate ?? 0;
    }
  }

  return hasTerminalTarget ? normalizeSolverRate(totalTargetRate) : undefined;
}

export function calculateBalancedRate(
  nodeId: string,
  ref: HandleRef,
  recipe: Recipe,
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  flowResults: Map<string, NodeFlowResult>,
  resolvedProducts: Record<string, string>,
  globalSettings?: GlobalSettings,
  nodeRecipes?: Record<string, Recipe>,
): number {
  const linkedFlowBalance = getLinkedFlowBalance(
    nodeId,
    ref,
    recipe,
    nodes,
    edges,
    flowResults,
    resolvedProducts,
    nodeRecipes,
  );
  if (linkedFlowBalance) return linkedFlowBalance.targetRate;

  const linkedTargetRate = getLinkedStreamTargetRateForSource(
    nodeId,
    ref,
    nodes,
    edges,
    flowResults,
    resolvedProducts,
    nodeRecipes,
  );
  if (linkedTargetRate !== undefined) return linkedTargetRate;

  const scope = buildProductScopedComponent(nodeId, ref, edges, resolvedProducts);
  if (!scope) return 0;

  const hasSelfFeedingConnection = scope.connections.some(
    (connection) => connection.sourceNodeId === nodeId && connection.targetNodeId === nodeId,
  );

  let isSimpleTopology = true;
  for (let i = 0; i < scope.connections.length; i++) {
    const connection = scope.connections[i];
    if (connection.sourceNodeId !== nodeId && connection.targetNodeId !== nodeId) {
      isSimpleTopology = false;
      break;
    }
  }

  if (isSimpleTopology && !hasSelfFeedingConnection) {
    return solveAnalytically(nodeId, ref, recipe, scope.connections, flowResults);
  }

  return solveGoldenSection(nodeId, ref, recipe, nodes, edges, flowResults, scope, globalSettings);
}

export function calculateBalancedMachineCount(
  nodeId: string,
  ref: HandleRef,
  recipe: Recipe,
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  flowResults: Map<string, NodeFlowResult>,
  resolvedProducts: Record<string, string>,
  globalSettings?: GlobalSettings,
  nodeRecipes?: Record<string, Recipe>,
): number {
  const linkedFlowBalance = getLinkedFlowBalance(
    nodeId,
    ref,
    recipe,
    nodes,
    edges,
    flowResults,
    resolvedProducts,
    nodeRecipes,
  );
  const targetRate =
    linkedFlowBalance?.targetRate ??
    calculateBalancedRate(
      nodeId,
      ref,
      recipe,
      nodes,
      edges,
      flowResults,
      resolvedProducts,
      globalSettings,
      nodeRecipes,
    );
  const baseQuantity =
    linkedFlowBalance?.baseQuantity ?? resolvePortQuantity(recipe, ref.side, ref.index);

  return calculateMachineCountFromRate(targetRate, recipe.cycle_time, baseQuantity);
}

function solveAnalytically(
  nodeId: string,
  ref: HandleRef,
  recipe: Recipe,
  connections: SolverConnection[],
  flowResults: Map<string, NodeFlowResult>,
): number {
  const cycleTime = recipe.cycle_time;
  const inputNeighborRates = new Map<number, number>();
  const outputNeighborRates = new Map<number, number>();
  const inputConnectionsBySource = new Map<string, SolverConnection[]>();

  for (let i = 0; i < connections.length; i++) {
    const connection = connections[i];
    if (connection.sourceNodeId === nodeId) {
      const neighborRate =
        flowResults.get(connection.targetNodeId)?.inputFlows[connection.targetInputIndex]?.rate ??
        0;
      outputNeighborRates.set(
        connection.sourceOutputIndex,
        (outputNeighborRates.get(connection.sourceOutputIndex) ?? 0) + neighborRate,
      );
    } else if (connection.targetNodeId === nodeId) {
      const sourceKey = `${connection.sourceNodeId}:${connection.sourceOutputIndex}`;
      const sourceConnections = inputConnectionsBySource.get(sourceKey);
      if (sourceConnections) {
        sourceConnections.push(connection);
      } else {
        inputConnectionsBySource.set(sourceKey, [connection]);
      }
    }
  }

  inputConnectionsBySource.forEach((sourceConnections) => {
    const firstConnection = sourceConnections[0];
    const sourceRate =
      flowResults.get(firstConnection.sourceNodeId)?.outputFlows[firstConnection.sourceOutputIndex]
        ?.rate ?? 0;
    const totalQuantity = sourceConnections.reduce(
      (sum, connection) => sum + resolvePortQuantity(recipe, 'input', connection.targetInputIndex),
      0,
    );
    if (totalQuantity <= 0) return;

    for (const connection of sourceConnections) {
      const quantity = resolvePortQuantity(recipe, 'input', connection.targetInputIndex);
      inputNeighborRates.set(
        connection.targetInputIndex,
        (inputNeighborRates.get(connection.targetInputIndex) ?? 0) +
          (sourceRate * quantity) / totalQuantity,
      );
    }
  });

  if (inputNeighborRates.size + outputNeighborRates.size <= 1) {
    const singleRate =
      ref.side === 'input'
        ? (inputNeighborRates.get(ref.index) ?? 0)
        : (outputNeighborRates.get(ref.index) ?? 0);
    return normalizeSolverRate(singleRate);
  }

  const breakpoints: number[] = [];
  inputNeighborRates.forEach((neighborRate, index) => {
    const quantity = resolvePortQuantity(recipe, 'input', index);
    if (quantity > 0) breakpoints.push((neighborRate * cycleTime) / quantity);
  });
  outputNeighborRates.forEach((neighborRate, index) => {
    const quantity = resolvePortQuantity(recipe, 'output', index);
    if (quantity > 0) breakpoints.push((neighborRate * cycleTime) / quantity);
  });
  if (breakpoints.length === 0) return 0;

  let bestMachineCount = breakpoints[0];
  let bestWaste = Infinity;
  for (let i = 0; i < breakpoints.length; i++) {
    const machineCount = breakpoints[i];
    let waste = 0;

    inputNeighborRates.forEach((neighborRate, index) => {
      waste += Math.abs(
        (resolvePortQuantity(recipe, 'input', index) * machineCount) / cycleTime - neighborRate,
      );
    });
    outputNeighborRates.forEach((neighborRate, index) => {
      waste += Math.abs(
        (resolvePortQuantity(recipe, 'output', index) * machineCount) / cycleTime - neighborRate,
      );
    });

    if (waste < bestWaste) {
      bestWaste = waste;
      bestMachineCount = machineCount;
    }
  }

  const quantity = resolvePortQuantity(recipe, ref.side, ref.index);
  if (quantity <= 0) return 0;
  return normalizeSolverRate((bestMachineCount * quantity) / cycleTime);
}

function solveGoldenSection(
  nodeId: string,
  ref: HandleRef,
  recipe: Recipe,
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  flowResults: Map<string, NodeFlowResult>,
  scope: ComponentScope,
  globalSettings?: GlobalSettings,
): number {
  const nodeFlows = flowResults.get(nodeId);
  const flowStatus = (ref.side === 'input' ? nodeFlows?.inputFlows : nodeFlows?.outputFlows)?.[
    ref.index
  ];
  if (!flowStatus) return 0;

  const targetNodeIndex = nodes.findIndex((node) => node.id === nodeId);
  if (targetNodeIndex < 0) return 0;

  const cycleTime = recipe.cycle_time;
  const trialQuantity = resolvePortQuantity(recipe, ref.side, ref.index);
  if (trialQuantity <= 0) return 0;

  let deficiency = 0;
  let excess = 0;
  for (let i = 0; i < scope.ports.length; i++) {
    const unmet = getUnmet(flowResults, scope.ports[i]);
    if (scope.ports[i].side === 'input') deficiency += unmet;
    else excess += unmet;
  }

  const targetNodeTemplate = nodes[targetNodeIndex];
  const trialNodes = nodes.slice();
  const evaluateTrialMetric = (trialRate: number): number => {
    trialNodes[targetNodeIndex] = {
      ...targetNodeTemplate,
      data: { ...targetNodeTemplate.data, machineCount: (trialRate * cycleTime) / trialQuantity },
    };

    const { results: trialResults } = solveFlowPipeline(trialNodes, edges, globalSettings);
    let unmet = 0;
    for (let i = 0; i < scope.ports.length; i++) {
      unmet += getUnmet(trialResults, scope.ports[i]);
    }
    return unmet;
  };

  let a = 0;
  const currentRate = normalizeSolverRate(flowStatus.rate);
  const unmetRate = normalizeSolverRate(deficiency + excess);
  const scopedUpperRate = Math.max(
    currentRate + normalizeSolverRate(deficiency),
    currentRate + normalizeSolverRate(excess),
    unmetRate,
    RATE_NUMERICAL_ZERO,
  );
  let b = scopedUpperRate * 1.2;
  if (b <= scopedUpperRate) {
    b = scopedUpperRate + getRateTolerance(scopedUpperRate, 0);
  }
  let x1 = b - PHI * (b - a);
  let x2 = a + PHI * (b - a);
  let f1 = evaluateTrialMetric(x1);
  let f2 = evaluateTrialMetric(x2);

  for (let iter = 0; iter < 40; iter++) {
    if (b - a <= getRateTolerance(a, b)) break;
    if (f1 <= f2) {
      b = x2;
      x2 = x1;
      f2 = f1;
      x1 = b - PHI * (b - a);
      f1 = evaluateTrialMetric(x1);
    } else {
      a = x1;
      x1 = x2;
      f1 = f2;
      x2 = a + PHI * (b - a);
      f2 = evaluateTrialMetric(x2);
    }
  }

  return normalizeSolverRate((a + b) / 2);
}
