import type { Edge, Node } from '@xyflow/react';
import type { GlobalSettings } from './useGlobalSettingsStore';

export interface PositionSnapshot {
  x: number;
  y: number;
}

export interface NodeHistoryDiff<NodeType extends Node = Node> {
  type: 'add' | 'remove' | 'update';
  id: string;
  before?: NodeType;
  after?: NodeType;
}

export interface EdgeHistoryDiff<EdgeType extends Edge = Edge> {
  type: 'add' | 'remove' | 'update';
  id: string;
  before?: EdgeType;
  after?: EdgeType;
}

export interface GraphHistoryEntry<NodeType extends Node = Node, EdgeType extends Edge = Edge> {
  kind: 'graph';
  nodeDiffs: NodeHistoryDiff<NodeType>[];
  edgeDiffs: EdgeHistoryDiff<EdgeType>[];
  nodeOrderBefore: string[];
  nodeOrderAfter: string[];
  edgeOrderBefore: string[];
  edgeOrderAfter: string[];
}

export interface PositionEdgeRouteDiff<EdgeType extends Edge = Edge> {
  id: string;
  before: EdgeType;
  after: EdgeType;
}

export interface PositionHistoryEntry<EdgeType extends Edge = Edge> {
  kind: 'position';
  positions: Array<{
    id: string;
    from: PositionSnapshot;
    to: PositionSnapshot;
  }>;
  edgeRoutes: PositionEdgeRouteDiff<EdgeType>[];
}

export interface TransactionHistoryEntry<
  NodeType extends Node = Node,
  EdgeType extends Edge = Edge,
> {
  kind: 'transaction';
  graph: GraphHistoryEntry<NodeType, EdgeType> | null;
  settingsBefore: GlobalSettings;
  settingsAfter: GlobalSettings;
}

export type HistoryEntry<NodeType extends Node = Node, EdgeType extends Edge = Edge> =
  | GraphHistoryEntry<NodeType, EdgeType>
  | PositionHistoryEntry<EdgeType>
  | TransactionHistoryEntry<NodeType, EdgeType>;

function createMapById<EntityType extends { id: string }>(
  entities: readonly EntityType[],
): Map<string, EntityType> {
  const map = new Map<string, EntityType>();
  for (let i = 0; i < entities.length; i++) {
    const entity = entities[i];
    map.set(entity.id, entity);
  }
  return map;
}

export function createNodeMap<NodeType extends Node>(nodes: NodeType[]): Map<string, NodeType> {
  return createMapById(nodes);
}

export function createEdgeMap<EdgeType extends Edge>(edges: EdgeType[]): Map<string, EdgeType> {
  return createMapById(edges);
}

export function toPositionSnapshot(position: { x: number; y: number }): PositionSnapshot {
  return {
    x: position.x,
    y: position.y,
  };
}

export function arePositionsEqual(a: PositionSnapshot, b: PositionSnapshot): boolean {
  return a.x === b.x && a.y === b.y;
}

function sanitizeNodesForHistory<NodeType extends Node>(nodes: NodeType[]): NodeType[] {
  return nodes.map((node) => {
    if (node.type === 'group' && node.data) {
      return {
        ...node,
        data: {
          ...node.data,
          handlesReady: false,
        },
      };
    }
    return node;
  });
}

export function buildGraphHistoryEntry<NodeType extends Node, EdgeType extends Edge>(
  beforeNodes: NodeType[],
  beforeEdges: EdgeType[],
  afterNodes: NodeType[],
  afterEdges: EdgeType[],
): GraphHistoryEntry<NodeType, EdgeType> | null {
  const sanitizedBeforeNodes = sanitizeNodesForHistory(beforeNodes);
  const sanitizedAfterNodes = sanitizeNodesForHistory(afterNodes);
  const beforeNodesById = createNodeMap(sanitizedBeforeNodes);
  const beforeEdgesById = createEdgeMap(beforeEdges);
  const afterNodesById = createNodeMap(sanitizedAfterNodes);
  const afterEdgesById = createEdgeMap(afterEdges);

  const nodeDiffs: NodeHistoryDiff<NodeType>[] = [];
  const edgeDiffs: EdgeHistoryDiff<EdgeType>[] = [];

  for (let i = 0; i < sanitizedBeforeNodes.length; i++) {
    const beforeNode = sanitizedBeforeNodes[i];
    const afterNode = afterNodesById.get(beforeNode.id);
    if (!afterNode) {
      nodeDiffs.push({ type: 'remove', id: beforeNode.id, before: beforeNode });
    } else if (afterNode !== beforeNode) {
      nodeDiffs.push({ type: 'update', id: beforeNode.id, before: beforeNode, after: afterNode });
    }
  }

  for (let i = 0; i < sanitizedAfterNodes.length; i++) {
    const afterNode = sanitizedAfterNodes[i];
    if (!beforeNodesById.has(afterNode.id)) {
      nodeDiffs.push({ type: 'add', id: afterNode.id, after: afterNode });
    }
  }

  for (let i = 0; i < beforeEdges.length; i++) {
    const beforeEdge = beforeEdges[i];
    const afterEdge = afterEdgesById.get(beforeEdge.id);
    if (!afterEdge) {
      edgeDiffs.push({ type: 'remove', id: beforeEdge.id, before: beforeEdge });
    } else if (afterEdge !== beforeEdge) {
      edgeDiffs.push({ type: 'update', id: beforeEdge.id, before: beforeEdge, after: afterEdge });
    }
  }

  for (let i = 0; i < afterEdges.length; i++) {
    const afterEdge = afterEdges[i];
    if (!beforeEdgesById.has(afterEdge.id)) {
      edgeDiffs.push({ type: 'add', id: afterEdge.id, after: afterEdge });
    }
  }

  if (nodeDiffs.length === 0 && edgeDiffs.length === 0) {
    return null;
  }

  return {
    kind: 'graph',
    nodeDiffs,
    edgeDiffs,
    nodeOrderBefore: sanitizedBeforeNodes.map((node) => node.id),
    nodeOrderAfter: sanitizedAfterNodes.map((node) => node.id),
    edgeOrderBefore: beforeEdges.map((edge) => edge.id),
    edgeOrderAfter: afterEdges.map((edge) => edge.id),
  };
}

function areGlobalSettingsEqual(left: GlobalSettings, right: GlobalSettings) {
  return (
    left.gameVersion === right.gameVersion &&
    left.global_pollution === right.global_pollution &&
    left.current_month === right.current_month &&
    left.difficulty === right.difficulty &&
    left.oreNodesEnabled === right.oreNodesEnabled &&
    left.showVariantLimited === right.showVariantLimited &&
    left.unlockedResearchIds.length === right.unlockedResearchIds.length &&
    left.unlockedResearchIds.every((id, index) => id === right.unlockedResearchIds[index])
  );
}

export function buildTransactionHistoryEntry<NodeType extends Node, EdgeType extends Edge>(
  beforeNodes: NodeType[],
  beforeEdges: EdgeType[],
  afterNodes: NodeType[],
  afterEdges: EdgeType[],
  settingsBefore: GlobalSettings,
  settingsAfter: GlobalSettings,
): HistoryEntry<NodeType, EdgeType> | null {
  const graph = buildGraphHistoryEntry(beforeNodes, beforeEdges, afterNodes, afterEdges);
  if (areGlobalSettingsEqual(settingsBefore, settingsAfter)) return graph;
  return {
    kind: 'transaction',
    graph,
    settingsBefore,
    settingsAfter,
  };
}

function orderById<EntityType extends { id: string }>(
  map: Map<string, EntityType>,
  orderedIds: string[],
): EntityType[] {
  const entities: EntityType[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < orderedIds.length; i++) {
    const id = orderedIds[i];
    const entity = map.get(id);
    if (!entity) continue;
    seen.add(id);
    entities.push(entity);
  }

  for (const [id, entity] of map.entries()) {
    if (!seen.has(id)) {
      entities.push(entity);
    }
  }

  return entities;
}

export function applyGraphHistoryEntry<NodeType extends Node, EdgeType extends Edge>(
  entry: GraphHistoryEntry<NodeType, EdgeType>,
  direction: 'undo' | 'redo',
  currentNodes: NodeType[],
  currentEdges: EdgeType[],
): { nodes: NodeType[]; edges: EdgeType[] } {
  const nextNodesById = createNodeMap(currentNodes);
  const nextEdgesById = createEdgeMap(currentEdges);

  for (let i = 0; i < entry.nodeDiffs.length; i++) {
    const diff = entry.nodeDiffs[i];
    if (diff.type === 'add') {
      if (direction === 'undo') {
        nextNodesById.delete(diff.id);
      } else if (diff.after) {
        nextNodesById.set(diff.id, diff.after);
      }
      continue;
    }

    if (diff.type === 'remove') {
      if (direction === 'undo') {
        if (diff.before) nextNodesById.set(diff.id, diff.before);
      } else {
        nextNodesById.delete(diff.id);
      }
      continue;
    }

    if (direction === 'undo') {
      if (diff.before) nextNodesById.set(diff.id, diff.before);
    } else if (diff.after) {
      nextNodesById.set(diff.id, diff.after);
    }
  }

  for (let i = 0; i < entry.edgeDiffs.length; i++) {
    const diff = entry.edgeDiffs[i];
    if (diff.type === 'add') {
      if (direction === 'undo') {
        nextEdgesById.delete(diff.id);
      } else if (diff.after) {
        nextEdgesById.set(diff.id, diff.after);
      }
      continue;
    }

    if (diff.type === 'remove') {
      if (direction === 'undo') {
        if (diff.before) nextEdgesById.set(diff.id, diff.before);
      } else {
        nextEdgesById.delete(diff.id);
      }
      continue;
    }

    if (direction === 'undo') {
      if (diff.before) nextEdgesById.set(diff.id, diff.before);
    } else if (diff.after) {
      nextEdgesById.set(diff.id, diff.after);
    }
  }

  const nodeOrder = direction === 'undo' ? entry.nodeOrderBefore : entry.nodeOrderAfter;
  const edgeOrder = direction === 'undo' ? entry.edgeOrderBefore : entry.edgeOrderAfter;

  return {
    nodes: orderById(nextNodesById, nodeOrder),
    edges: orderById(nextEdgesById, edgeOrder),
  };
}

function restoreEdgeRouteData<EdgeType extends Edge>(
  currentEdge: EdgeType,
  snapshotEdge: EdgeType,
): EdgeType {
  const currentData =
    currentEdge.data && typeof currentEdge.data === 'object' ? { ...currentEdge.data } : {};
  const snapshotData =
    snapshotEdge.data && typeof snapshotEdge.data === 'object' ? snapshotEdge.data : undefined;

  for (const key of ['controlPoints', 'orthogonalTurns'] as const) {
    if (snapshotData && Object.prototype.hasOwnProperty.call(snapshotData, key)) {
      currentData[key] = snapshotData[key];
    } else {
      delete currentData[key];
    }
  }

  return {
    ...currentEdge,
    data: Object.keys(currentData).length > 0 ? currentData : undefined,
  };
}

export function applyPositionHistoryEntry<NodeType extends Node, EdgeType extends Edge>(
  entry: PositionHistoryEntry<EdgeType>,
  direction: 'undo' | 'redo',
  currentNodes: NodeType[],
  currentEdges: EdgeType[],
): { nodes: NodeType[]; edges: EdgeType[] } {
  const positionsById = new Map<string, PositionSnapshot>();
  for (let i = 0; i < entry.positions.length; i++) {
    const step = entry.positions[i];
    positionsById.set(step.id, direction === 'undo' ? step.from : step.to);
  }

  let changed = false;
  const nextNodes = new Array<NodeType>(currentNodes.length);
  for (let i = 0; i < currentNodes.length; i++) {
    const node = currentNodes[i];
    const nextPosition = positionsById.get(node.id);
    if (!nextPosition || arePositionsEqual(toPositionSnapshot(node.position), nextPosition)) {
      nextNodes[i] = node;
      continue;
    }

    changed = true;
    nextNodes[i] = {
      ...node,
      position: { x: nextPosition.x, y: nextPosition.y },
    };
  }

  const routeSnapshots = new Map(
    entry.edgeRoutes.map((diff) => [diff.id, direction === 'undo' ? diff.before : diff.after]),
  );
  let edgesChanged = false;
  const nextEdges = new Array<EdgeType>(currentEdges.length);
  for (let i = 0; i < currentEdges.length; i++) {
    const edge = currentEdges[i];
    const snapshot = routeSnapshots.get(edge.id);
    if (!snapshot) {
      nextEdges[i] = edge;
      continue;
    }

    edgesChanged = true;
    nextEdges[i] = restoreEdgeRouteData(edge, snapshot);
  }

  return {
    nodes: changed ? nextNodes : currentNodes,
    edges: edgesChanged ? nextEdges : currentEdges,
  };
}
