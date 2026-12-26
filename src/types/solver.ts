import type { Edge } from '@xyflow/react';
import type { RecipeNodeType } from './nodes';

export interface HandleFlowStatus {
  rate: number;
  connected: number;
  deficit: number;
  excess: number;
  hasDeficiency: boolean;
  hasExcess: boolean;
}

export interface NodeFlowResult {
  inputFlows: HandleFlowStatus[];
  outputFlows: HandleFlowStatus[];
}
export type FlowResults = Map<string, NodeFlowResult>;

export interface ThermalLoopDiagnostic {
  componentId: string;
  nodeIds: string[];
  edgeIds: string[];
  iterationsRun: number;
  residual: number;
  damping: number;
  converged: boolean;
  reason?:
    | 'iteration-limit'
    | 'oscillation'
    | 'diverging'
    | 'non-finite'
    | 'inconsistent-final-state'
    | 'input-temperature-cap-exceeded';
}

export interface TemperatureInputLimitViolation {
  nodeId: string;
  inputIndex: number;
  temperature: number;
  min?: number;
  max?: number;
}

export interface TemperatureDiagnostics {
  converged: boolean;
  propagation: {
    converged: boolean;
    iterationsRun: number;
    totalIterationsRun: number;
    passesRun: number;
    iterationLimit: number;
    limitReached: boolean;
    loops: ThermalLoopDiagnostic[];
    temperatureInputLimitViolations: TemperatureInputLimitViolation[];
  };
  coupling: {
    converged: boolean;
    passesRun: number;
    passLimit: number;
    limitReached: boolean;
  };
}

export interface SolverPort {
  type: 'output' | 'input';
  nodeId: string;
  index: number;
  rate: number;
}

export interface SolverConnection {
  id: string;
  sourceNodeId: string;
  sourceOutputIndex: number;
  sourceRate: number;
  targetNodeId: string;
  targetInputIndex: number;
  targetRate: number;
}

export interface SolverProductData {
  producers: SolverPort[];
  consumers: SolverPort[];
  connections: SolverConnection[];
}

export interface SolverGraph {
  nodes: Record<
    string,
    {
      inputs: { productId: string; rate: number }[];
      outputs: { productId: string; rate: number }[];
    }
  >;
  products: Record<string, SolverProductData>;
}

export interface FlowEdge {
  to: number;
  cap: number;
  flow: number;
  rev: number;
  connIndex: number;
}

export interface FlowNetwork {
  adj: number[][];
  edges: FlowEdge[];
  nodeCount: number;
  SOURCE: number;
  SINK: number;
}

export type ReactFlowNode = RecipeNodeType;
export type ReactFlowEdge = Edge;
