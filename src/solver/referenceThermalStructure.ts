import type { ReactFlowEdge, ReactFlowNode } from '../types/solver';
import { getSpecialRecipe } from '../data/registry';
import { buildHandleId, parseHandleId } from '../utils/idGenerator';
import { getStronglyConnectedComponentsInDependencyOrder } from '../utils/graphTraversal';
import { isPositiveSolverFlow, normalizeSolverRate } from '../utils/precision';
import type { ThermalStructure } from './thermalStructure';

export function createReferenceThermalStructure(
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  edgeFlows: Record<string, number>,
): ThermalStructure {
  const incoming = new Map<string, ReactFlowEdge[]>();
  const targetHandles = new Set<string>();
  for (const edge of edges) {
    if (!edge.targetHandle) continue;
    targetHandles.add(edge.targetHandle);
    const handle = parseHandleId(edge.targetHandle);
    if (handle?.side !== 'input') continue;
    const key = buildHandleId(edge.target, 'input', handle.index);
    const list = incoming.get(key) ?? [];
    list.push(edge);
    incoming.set(key, list);
  }

  const dependencyGraph = new Map(nodes.map((node) => [node.id, new Set<string>()]));
  const dependencyEdgeIds = new Set<string>();
  for (const node of nodes) {
    const inlets = getSpecialRecipe(node.data.recipeId, node.data.gameVersion)?.thermal?.inlets;
    if (!inlets) continue;
    for (const indexText of Object.keys(inlets)) {
      if (!inlets[Number(indexText)]) continue;
      const handle = buildHandleId(node.id, 'input', Number(indexText));
      if (!targetHandles.has(handle)) continue;
      const connections = incoming.get(handle) ?? [];
      let total = 0;
      for (const edge of connections) {
        const flow = edgeFlows[edge.id] ?? 0;
        if (isPositiveSolverFlow(flow)) total = normalizeSolverRate(total + flow);
      }
      for (const edge of connections) {
        if (isPositiveSolverFlow(total) && !isPositiveSolverFlow(edgeFlows[edge.id])) continue;
        if (!dependencyGraph.has(edge.source)) continue;
        dependencyEdgeIds.add(edge.id);
      }
    }
  }
  for (const edge of edges) {
    if (dependencyEdgeIds.has(edge.id)) dependencyGraph.get(edge.source)?.add(edge.target);
  }
  return {
    getIncomingEdges: (nodeId, index) => incoming.get(buildHandleId(nodeId, 'input', index)) ?? [],
    hasIncomingHandle: (handle) => targetHandles.has(handle),
    dependencyGraph,
    dependencyEdgeIds,
    orderedComponents: getStronglyConnectedComponentsInDependencyOrder(dependencyGraph),
  };
}
