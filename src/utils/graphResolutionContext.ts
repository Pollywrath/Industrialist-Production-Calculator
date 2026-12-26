import type { ReactFlowNode, ReactFlowEdge } from '../types/solver';
import type { HandleDataType } from '../types/data';
import { buildHandleId, parseHandleId, type ParsedHandle } from './idGenerator';
import {
  buildEdgeLookupMap,
  createEdgeLookupMap,
  resolveHandleProduct,
  resolveHandleType,
  getHandleConnectionOrder,
  type EdgeLookupMap,
} from './productResolver';

export interface GraphResolveHelpers {
  resolveProduct: (side: 'input' | 'output', index: number) => string;
  resolveHandleType: (side: 'input' | 'output', index: number) => HandleDataType | '';
  hasConnection: (side: 'input' | 'output', index: number) => boolean;
  getConnectionOrder: (side: 'input' | 'output', index: number) => number | undefined;
  machineCount: number;
}

export interface GraphResolutionContext {
  nodesMap: Map<string, ReactFlowNode>;
  edgeLookup: EdgeLookupMap;
  createHelpers: (nodeId: string) => GraphResolveHelpers;
}

export interface GraphStructure {
  nodesMap: Map<string, ReactFlowNode>;
  edgeLookup: EdgeLookupMap;
  parsedHandles: Map<string, ParsedHandle | null>;
  connectionOrders: Map<string, number | undefined>;
}

export function createGraphStructure(
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
): GraphStructure {
  const nodesMap = new Map(nodes.map((node) => [node.id, node]));
  const edgeLookup = createEdgeLookupMap(edges);
  const parsedHandles = new Map<string, ParsedHandle | null>();
  const connectionOrders = new Map<string, number | undefined>();
  for (const handle of edgeLookup.keys()) {
    parsedHandles.set(handle, parseHandleId(handle));
    connectionOrders.set(handle, getHandleConnectionOrder(handle, edgeLookup));
  }
  return { nodesMap, edgeLookup, parsedHandles, connectionOrders };
}

export function createGraphResolutionContext(
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  structure?: GraphStructure,
): GraphResolutionContext {
  const nodesMap =
    structure?.nodesMap ?? new Map<string, ReactFlowNode>(nodes.map((node) => [node.id, node]));
  const edgeLookup = structure?.edgeLookup ?? buildEdgeLookupMap(edges);
  const productCache = new Map<string, string>();

  return {
    nodesMap,
    edgeLookup,
    createHelpers: (nodeId: string): GraphResolveHelpers => {
      const node = nodesMap.get(nodeId);
      return {
        resolveProduct: (side: 'input' | 'output', index: number) =>
          resolveHandleProduct(nodeId, side, index, nodesMap, edgeLookup, new Set(), productCache),
        resolveHandleType: (side: 'input' | 'output', index: number) =>
          resolveHandleType(nodeId, side, index, nodesMap, edgeLookup, productCache),
        getConnectionOrder: (side: 'input' | 'output', index: number) => {
          const handle = buildHandleId(nodeId, side, index);
          return structure
            ? structure.connectionOrders.get(handle)
            : getHandleConnectionOrder(handle, edgeLookup);
        },
        hasConnection: (side: 'input' | 'output', index: number) => {
          const handleId = buildHandleId(nodeId, side, index);
          return (edgeLookup.get(handleId)?.length ?? 0) > 0;
        },
        machineCount: node?.data.machineCount ?? 1,
      };
    },
  };
}
