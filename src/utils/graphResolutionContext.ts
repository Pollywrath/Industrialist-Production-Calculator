import type { ReactFlowNode, ReactFlowEdge } from '../types/solver';
import type { HandleDataType } from '../types/data';
import { buildHandleId } from './idGenerator';
import {
  buildEdgeLookupMap,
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

export function createGraphResolutionContext(
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
): GraphResolutionContext {
  const nodesMap = new Map<string, ReactFlowNode>(nodes.map((node) => [node.id, node]));
  const edgeLookup = buildEdgeLookupMap(edges);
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
        getConnectionOrder: (side: 'input' | 'output', index: number) =>
          getHandleConnectionOrder(buildHandleId(nodeId, side, index), edgeLookup),
        hasConnection: (side: 'input' | 'output', index: number) => {
          const handleId = buildHandleId(nodeId, side, index);
          return (edgeLookup.get(handleId)?.length ?? 0) > 0;
        },
        machineCount: node?.data.machineCount ?? 1,
      };
    },
  };
}
