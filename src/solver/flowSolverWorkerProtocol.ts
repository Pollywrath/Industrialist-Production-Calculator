import type { ReactFlowEdge, ReactFlowNode } from '../types/solver';
import type { GlobalSettings } from '../types/globalSettings';
import type { SolverPipelineResult } from './solverPipeline';

export interface FlowSolverWorkerRequest {
  readonly requestId: number;
  readonly graphVersion: number;
  readonly dataDbVersion: number;
  readonly nodes: ReactFlowNode[];
  readonly edges: ReactFlowEdge[];
  readonly globalSettings: GlobalSettings;
}

export type FlowSolverWorkerResponse =
  | { readonly requestId: number; readonly result: SolverPipelineResult }
  | { readonly requestId: number; readonly error: string };
