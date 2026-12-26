import type { ReactFlowEdge, ReactFlowNode } from '../types/solver';
import { getSpecialRecipe } from '../data/registry';
import { buildHandleId } from '../utils/idGenerator';
import { getStronglyConnectedComponentsInDependencyOrder } from '../utils/graphTraversal';
import type { GraphStructure } from '../utils/graphResolutionContext';
import { isPositiveSolverFlow, normalizeSolverRate } from '../utils/precision';
import { countSolveEvent } from '../utils/solveProfiling';

export interface ThermalStructure {
  getIncomingEdges: (nodeId: string, inputIndex: number) => ReactFlowEdge[];
  hasIncomingHandle: (handleId: string) => boolean;
  dependencyGraph: Map<string, Set<string>>;
  dependencyEdgeIds: Set<string>;
  orderedComponents: ReturnType<typeof getStronglyConnectedComponentsInDependencyOrder>;
}

export function createThermalStructure(
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  structure: GraphStructure,
) {
  const needsFallback = edges.some((edge) => {
    const source = edge.sourceHandle ? structure.parsedHandles.get(edge.sourceHandle) : null;
    const target = edge.targetHandle ? structure.parsedHandles.get(edge.targetHandle) : null;
    return (
      source?.side === 'input' ||
      (target?.side === 'input' &&
        edge.targetHandle !== buildHandleId(edge.target, 'input', target.index))
    );
  });
  const fallbackEdges = new Map<string, ReactFlowEdge[]>();
  const fallbackHandles = new Set<string>();
  if (needsFallback) {
    for (const edge of edges) {
      if (!edge.targetHandle) continue;
      fallbackHandles.add(edge.targetHandle);
      const target = structure.parsedHandles.get(edge.targetHandle);
      if (target?.side !== 'input') continue;
      const key = buildHandleId(edge.target, 'input', target.index);
      const list = fallbackEdges.get(key) ?? [];
      if (!fallbackEdges.has(key)) fallbackEdges.set(key, list);
      list.push(edge);
    }
  }
  const getIncomingEdges = (nodeId: string, inputIndex: number) => {
    const handle = buildHandleId(nodeId, 'input', inputIndex);
    return (needsFallback ? fallbackEdges : structure.edgeLookup).get(handle) ?? [];
  };
  const hasIncomingHandle = (handle: string) =>
    needsFallback ? fallbackHandles.has(handle) : structure.edgeLookup.has(handle);

  const inlets = new Map<string, { incoming: ReactFlowEdge[]; positive: boolean }>();
  const thermalEdges: {
    edge: ReactFlowEdge;
    inlet: { incoming: ReactFlowEdge[]; positive: boolean };
    active: boolean;
  }[] = [];
  for (const edge of edges) {
    if (!edge.targetHandle) continue;
    const target = structure.parsedHandles.get(edge.targetHandle);
    const node = structure.nodesMap.get(edge.target);
    const recipe = node && getSpecialRecipe(node.data.recipeId, node.data.gameVersion);
    if (target?.side !== 'input' || !recipe?.thermal?.inlets[target.index]) continue;
    const handle = buildHandleId(edge.target, 'input', target.index);
    if (!hasIncomingHandle(handle) || !structure.nodesMap.has(edge.source)) continue;
    let inlet = inlets.get(handle);
    if (!inlet) {
      inlet = { incoming: getIncomingEdges(edge.target, target.index), positive: false };
      inlets.set(handle, inlet);
    }
    thermalEdges.push({ edge, inlet, active: false });
  }
  let lastStructure: ThermalStructure | undefined;
  return (edgeFlows: Record<string, number>): ThermalStructure => {
    for (const inlet of inlets.values()) {
      let total = 0;
      for (const incoming of inlet.incoming) {
        const flow = edgeFlows[incoming.id] ?? 0;
        if (isPositiveSolverFlow(flow)) total = normalizeSolverRate(total + flow);
      }
      inlet.positive = isPositiveSolverFlow(total);
    }
    let changed = !lastStructure;
    for (const candidate of thermalEdges) {
      const active =
        !candidate.inlet.positive || isPositiveSolverFlow(edgeFlows[candidate.edge.id]);
      if (candidate.active !== active) changed = true;
      candidate.active = active;
    }
    if (lastStructure && !changed) return lastStructure;

    countSolveEvent('thermalDependencyBuild');
    const dependencyGraph = new Map(nodes.map((node) => [node.id, new Set<string>()]));
    const dependencyEdgeIds = new Set<string>();
    thermalEdges.forEach(({ edge, active }) => {
      if (!active) return;
      dependencyGraph.get(edge.source)?.add(edge.target);
      dependencyEdgeIds.add(edge.id);
    });
    lastStructure = {
      getIncomingEdges,
      hasIncomingHandle,
      dependencyGraph,
      dependencyEdgeIds,
      orderedComponents: getStronglyConnectedComponentsInDependencyOrder(dependencyGraph),
    };
    return lastStructure;
  };
}
