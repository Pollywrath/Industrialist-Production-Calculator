import type { Edge } from '@xyflow/react';

export interface OrderedGraphComponent {
  nodeIds: string[];
  isCycle: boolean;
}

export function getConnectedNodes(startNodeId: string, edges: Edge[]): Set<string> {
  const connected = new Set<string>([startNodeId]);
  const queue = [startNodeId];
  let head = 0;

  const adjList = new Map<string, string[]>();
  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    if (!adjList.has(edge.source)) adjList.set(edge.source, []);
    if (!adjList.has(edge.target)) adjList.set(edge.target, []);
    adjList.get(edge.source)!.push(edge.target);
    adjList.get(edge.target)!.push(edge.source);
  }

  while (head < queue.length) {
    const current = queue[head++];
    const neighbors = adjList.get(current);
    if (neighbors) {
      for (let i = 0; i < neighbors.length; i++) {
        const neighbor = neighbors[i];
        if (!connected.has(neighbor)) {
          connected.add(neighbor);
          queue.push(neighbor);
        }
      }
    }
  }

  return connected;
}

export function getStronglyConnectedComponentsInDependencyOrder(
  graph: ReadonlyMap<string, ReadonlySet<string>>,
): OrderedGraphComponent[] {
  const adjacency = new Map<string, Set<string>>();
  for (const [nodeId, neighbors] of graph) {
    adjacency.set(nodeId, new Set(neighbors));
    for (const neighborId of neighbors) {
      if (!adjacency.has(neighborId)) adjacency.set(neighborId, new Set());
    }
  }

  const indexByNode = new Map<string, number>();
  const lowLinkByNode = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const components: OrderedGraphComponent[] = [];
  let nextIndex = 0;

  const visit = (nodeId: string): void => {
    indexByNode.set(nodeId, nextIndex);
    lowLinkByNode.set(nodeId, nextIndex);
    nextIndex += 1;
    stack.push(nodeId);
    onStack.add(nodeId);

    const neighbors = [...(adjacency.get(nodeId) ?? [])].sort((a, b) => a.localeCompare(b));
    for (const neighborId of neighbors) {
      if (!indexByNode.has(neighborId)) {
        visit(neighborId);
        lowLinkByNode.set(
          nodeId,
          Math.min(lowLinkByNode.get(nodeId) ?? 0, lowLinkByNode.get(neighborId) ?? 0),
        );
      } else if (onStack.has(neighborId)) {
        lowLinkByNode.set(
          nodeId,
          Math.min(lowLinkByNode.get(nodeId) ?? 0, indexByNode.get(neighborId) ?? 0),
        );
      }
    }

    if (lowLinkByNode.get(nodeId) !== indexByNode.get(nodeId)) return;

    const nodeIds: string[] = [];
    let poppedNodeId: string | undefined;
    do {
      poppedNodeId = stack.pop();
      if (poppedNodeId === undefined) break;
      onStack.delete(poppedNodeId);
      nodeIds.push(poppedNodeId);
    } while (poppedNodeId !== nodeId);

    nodeIds.sort((a, b) => a.localeCompare(b));
    components.push({
      nodeIds,
      isCycle:
        nodeIds.length > 1 ||
        (nodeIds.length === 1 && (adjacency.get(nodeIds[0])?.has(nodeIds[0]) ?? false)),
    });
  };

  for (const nodeId of [...adjacency.keys()].sort((a, b) => a.localeCompare(b))) {
    if (!indexByNode.has(nodeId)) visit(nodeId);
  }

  const componentIndexByNode = new Map<string, number>();
  components.forEach((component, componentIndex) => {
    for (const nodeId of component.nodeIds) {
      componentIndexByNode.set(nodeId, componentIndex);
    }
  });

  const downstream = components.map(() => new Set<number>());
  const incomingCount = components.map(() => 0);
  for (const [nodeId, neighbors] of adjacency) {
    const sourceComponent = componentIndexByNode.get(nodeId);
    if (sourceComponent === undefined) continue;

    for (const neighborId of neighbors) {
      const targetComponent = componentIndexByNode.get(neighborId);
      if (
        targetComponent === undefined ||
        targetComponent === sourceComponent ||
        downstream[sourceComponent].has(targetComponent)
      ) {
        continue;
      }
      downstream[sourceComponent].add(targetComponent);
      incomingCount[targetComponent] += 1;
    }
  }

  const compareComponents = (a: number, b: number): number =>
    (components[a]?.nodeIds[0] ?? '').localeCompare(components[b]?.nodeIds[0] ?? '');
  const ready = components
    .map((_, componentIndex) => componentIndex)
    .filter((componentIndex) => incomingCount[componentIndex] === 0)
    .sort(compareComponents);
  const ordered: OrderedGraphComponent[] = [];

  while (ready.length > 0) {
    const componentIndex = ready.shift();
    if (componentIndex === undefined) break;
    const component = components[componentIndex];
    if (component) ordered.push(component);

    for (const downstreamIndex of [...downstream[componentIndex]].sort(compareComponents)) {
      incomingCount[downstreamIndex] -= 1;
      if (incomingCount[downstreamIndex] === 0) {
        ready.push(downstreamIndex);
        ready.sort(compareComponents);
      }
    }
  }

  return ordered;
}
