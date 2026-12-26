import type { ReactFlowNode, ReactFlowEdge, SolverGraph, SolverConnection } from '../types/solver';
import type { GlobalSettings } from '../types/globalSettings';
import { resolveActiveRecipe } from '../data/lookup';
import { getRateMultiplier } from '../utils/recipeComputation';
import { parseHandleId, buildHandleId } from '../utils/idGenerator';
import { createGraphResolutionContext } from '../utils/graphResolutionContext';
import { sumConnectedEdgeFlows } from './flowAggregation';
import type { SolveContext } from './solveContext';

export function buildSolverGraph(
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  temperatureOverrides?: Record<string, Record<number, number>>,
  resolvedEdgeFlows?: Record<string, number>,
  globalSettings?: GlobalSettings,
  solveContext?: SolveContext,
): SolverGraph {
  const graph: SolverGraph = { nodes: {}, products: {} };
  const resolutionContext = createGraphResolutionContext(nodes, edges, solveContext?.structure);
  const { nodesMap, edgeLookup } = resolutionContext;
  const resolveRecipe = solveContext?.resolveRecipe ?? resolveActiveRecipe;
  const parseEdgeHandle = (handle: string) =>
    solveContext ? solveContext.structure.parsedHandles.get(handle) : parseHandleId(handle);
  const activeFlowRateLookups = new Set<string>();

  const makeHelpers = (nodeId: string) => {
    const baseHelpers = resolutionContext.createHelpers(nodeId);
    const getConnectedRate = (s: 'input' | 'output', idx: number): number => {
      const flowRateKey = buildHandleId(nodeId, s, idx);
      if (activeFlowRateLookups.has(flowRateKey)) return 0;
      activeFlowRateLookups.add(flowRateKey);
      try {
        const handleId = buildHandleId(nodeId, s, idx);
        const connectedEdges = edgeLookup.get(handleId) ?? [];
        let totalRate = 0;

        for (const edge of connectedEdges) {
          if (s === 'input') {
            const sourceNode = nodesMap.get(edge.source);
            if (!sourceNode || !edge.sourceHandle) continue;
            const sourceParsed = parseEdgeHandle(edge.sourceHandle);
            if (!sourceParsed) continue;
            const sourceHelpers = makeHelpers(sourceNode.id);
            const sourceRecipe = resolveRecipe(
              sourceNode.data.recipeId,
              sourceNode.data.settings,
              sourceNode.id,
              sourceHelpers,
              {
                temperatureInputOverrides: temperatureOverrides?.[sourceNode.id],
                suppressStoreTemperatureOverrides: true,
                globalSettings,
                gameVersion: sourceNode.data.gameVersion,
              },
            );
            const sourceOutput = sourceRecipe?.outputs[sourceParsed.index];
            if (!sourceRecipe || !sourceOutput) continue;
            const sourceMultiplier = getRateMultiplier(sourceRecipe.cycle_time, 'second');
            const sourceScale = sourceOutput.independentOfMachineCount
              ? 1
              : (sourceNode.data.machineCount ?? 1);
            totalRate += sourceOutput.quantity * sourceScale * sourceMultiplier;
          } else {
            const targetNode = nodesMap.get(edge.target);
            if (!targetNode || !edge.targetHandle) continue;
            const targetParsed = parseEdgeHandle(edge.targetHandle);
            if (!targetParsed) continue;
            const targetHelpers = makeHelpers(targetNode.id);
            const targetRecipe = resolveRecipe(
              targetNode.data.recipeId,
              targetNode.data.settings,
              targetNode.id,
              targetHelpers,
              {
                temperatureInputOverrides: temperatureOverrides?.[targetNode.id],
                suppressStoreTemperatureOverrides: true,
                globalSettings,
                gameVersion: targetNode.data.gameVersion,
              },
            );
            const targetInput = targetRecipe?.inputs[targetParsed.index];
            if (!targetRecipe || !targetInput) continue;
            const targetMultiplier = getRateMultiplier(targetRecipe.cycle_time, 'second');
            const targetScale = targetInput.independentOfMachineCount
              ? 1
              : (targetNode.data.machineCount ?? 1);
            totalRate += targetInput.quantity * targetScale * targetMultiplier;
          }
        }

        return totalRate;
      } finally {
        activeFlowRateLookups.delete(flowRateKey);
      }
    };

    return {
      ...baseHelpers,
      flowRatesResolved: resolvedEdgeFlows !== undefined,
      machineCount: nodesMap.get(nodeId)?.data.machineCount ?? 1,
      getConnectedRate,
      getFlowRate: (s: 'input' | 'output', idx: number) => {
        const handleId = buildHandleId(nodeId, s, idx);
        const connectedEdges = edgeLookup.get(handleId) ?? [];
        return resolvedEdgeFlows
          ? sumConnectedEdgeFlows(connectedEdges, resolvedEdgeFlows, false)
          : getConnectedRate(s, idx);
      },
    };
  };

  for (const node of nodes) {
    const data = node.data;
    const helpers = makeHelpers(node.id);
    const recipe = resolveRecipe(data.recipeId, data.settings, node.id, helpers, {
      temperatureInputOverrides: temperatureOverrides?.[node.id],
      suppressStoreTemperatureOverrides: true,
      globalSettings,
      gameVersion: node.data.gameVersion,
    });
    if (!recipe) continue;

    const multiplier = getRateMultiplier(recipe.cycle_time, 'second');
    const machineCount = data.machineCount ?? 1;

    const inputs = recipe.inputs.map((inp, idx) => {
      const hasConn = helpers.hasConnection('input', idx);
      const isVariable = !!inp.variable;
      const scale = inp.independentOfMachineCount ? 1 : machineCount;
      const hasConnectedLinkedPort =
        !!inp.product_link_id?.trim() &&
        recipe.outputs.some(
          (output, outputIndex) =>
            output.variable &&
            output.product_link_id?.trim() === inp.product_link_id?.trim() &&
            helpers.hasConnection('output', outputIndex),
        );
      const rate =
        isVariable && !hasConn && !hasConnectedLinkedPort ? 0 : inp.quantity * scale * multiplier;
      return {
        productId: helpers.resolveProduct('input', idx),
        rate,
      };
    });

    const outputs = recipe.outputs.map((out, idx) => {
      const hasConn = helpers.hasConnection('output', idx);
      const isVariable = !!out.variable;
      const scale = out.independentOfMachineCount ? 1 : machineCount;
      const hasConnectedLinkedPort =
        !!out.product_link_id?.trim() &&
        recipe.inputs.some(
          (input, inputIndex) =>
            input.variable &&
            input.product_link_id?.trim() === out.product_link_id?.trim() &&
            helpers.hasConnection('input', inputIndex),
        );
      const rate =
        isVariable && !hasConn && !hasConnectedLinkedPort ? 0 : out.quantity * scale * multiplier;
      return {
        productId: helpers.resolveProduct('output', idx),
        rate,
      };
    });

    graph.nodes[node.id] = { inputs, outputs };

    for (let i = 0; i < outputs.length; i++) {
      const productId = outputs[i].productId;
      if (!graph.products[productId]) {
        graph.products[productId] = {
          producers: [],
          consumers: [],
          connections: [],
        };
      }
      graph.products[productId].producers.push({
        type: 'output',
        nodeId: node.id,
        index: i,
        rate: outputs[i].rate,
      });
    }

    for (let i = 0; i < inputs.length; i++) {
      const productId = inputs[i].productId;
      if (!graph.products[productId]) {
        graph.products[productId] = {
          producers: [],
          consumers: [],
          connections: [],
        };
      }
      graph.products[productId].consumers.push({
        type: 'input',
        nodeId: node.id,
        index: i,
        rate: inputs[i].rate,
      });
    }
  }

  for (const edge of edges) {
    if (!edge.sourceHandle || !edge.targetHandle) continue;

    const sourceParsed = parseEdgeHandle(edge.sourceHandle);
    const targetParsed = parseEdgeHandle(edge.targetHandle);
    if (!sourceParsed || !targetParsed) continue;

    const sourceOutputIndex = sourceParsed.index;
    const targetInputIndex = targetParsed.index;

    const sourceNode = graph.nodes[edge.source];
    const targetNode = graph.nodes[edge.target];
    if (!sourceNode || !targetNode) continue;

    const sourceOutput = sourceNode.outputs[sourceOutputIndex];
    const targetInput = targetNode.inputs[targetInputIndex];
    if (!sourceOutput || !targetInput) continue;

    if (sourceOutput.productId !== targetInput.productId) continue;

    const productId = sourceOutput.productId;
    if (!graph.products[productId]) {
      graph.products[productId] = {
        producers: [],
        consumers: [],
        connections: [],
      };
    }

    const conn: SolverConnection = {
      id: edge.id,
      sourceNodeId: edge.source,
      sourceOutputIndex,
      sourceRate: sourceOutput.rate,
      targetNodeId: edge.target,
      targetInputIndex,
      targetRate: targetInput.rate,
    };

    graph.products[productId].connections.push(conn);
  }

  return graph;
}
