import type {
  FlowResults,
  ReactFlowEdge,
  ReactFlowNode,
  SolverGraph,
  TemperatureDiagnostics,
} from '../types/solver';
import type { Recipe } from '../types/data';
import type { GlobalSettings } from '../types/globalSettings';
import { getSpecialRecipe } from '../data/registry';
import { resolveActiveRecipe } from '../data/lookup';
import { buildSolverGraph as buildSolverGraphUnprofiled } from './graphBuilder';
import { calculateFlows as calculateFlowsUnprofiled } from './flowSolver';
import { measureSolveStage } from '../utils/solveProfiling';
import {
  MAX_TEMPERATURE_PROPAGATION_ITERATIONS,
  propagateTemperatures as propagateTemperaturesUnprofiled,
} from './temperaturePropagator';
import { computeResolvedProducts } from '../utils/productResolver';
import { createGraphResolutionContext } from '../utils/graphResolutionContext';
import { buildHandleId, parseHandleId } from '../utils/idGenerator';
import {
  areRatesEquivalent as areRateValuesEquivalent,
  normalizeSolverRate,
  TEMPERATURE_NUMERIC_TOLERANCE,
} from '../utils/precision';
import { sumConnectedEdgeFlows } from './flowAggregation';
import { createSolveContext, type SolveContext } from './solveContext';
import { getThermalInletManualTemperature } from '../types/specialRecipes';

const MAX_TEMPERATURE_COUPLED_PASSES = 8;

const buildSolverGraph = (...args: Parameters<typeof buildSolverGraphUnprofiled>) =>
  measureSolveStage('graphBuild', () => buildSolverGraphUnprofiled(...args));
const calculateFlows = (...args: Parameters<typeof calculateFlowsUnprofiled>) =>
  measureSolveStage('flowSolve', () => calculateFlowsUnprofiled(...args));
const propagateTemperatures = (...args: Parameters<typeof propagateTemperaturesUnprofiled>) =>
  measureSolveStage('temperaturePropagation', () => propagateTemperaturesUnprofiled(...args));

type TemperatureOverrides = Record<string, Record<number, number>>;

export interface SolverPipelineResult {
  results: FlowResults;
  edgeFlows: Record<string, number>;
  edgeTemps: Record<string, number>;
  inputTemps: Record<string, Record<number, number>>;
  resolvedProducts: Record<string, string>;
  nodeRecipes: Record<string, Recipe>;
  temperatureDiagnostics: TemperatureDiagnostics;
}

interface TemperatureCoupledPassResult extends Omit<
  SolverPipelineResult,
  'temperatureDiagnostics'
> {
  propagation: ReturnType<typeof propagateTemperatures>;
  temperatureOverrides: TemperatureOverrides;
  graphNodes: SolverGraph['nodes'];
}

function areTemperaturesEquivalent(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      return a === b;
    }
    return Math.abs(a - b) <= TEMPERATURE_NUMERIC_TOLERANCE;
  }
  return a === b;
}

function areRatesEquivalent(a: number, b: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return a === b;
  const normalizedA = normalizeSolverRate(a);
  const normalizedB = normalizeSolverRate(b);
  return areRateValuesEquivalent(normalizedA, normalizedB);
}

function normalizeEdgeFlows(edgeFlows: Record<string, number>): Record<string, number> {
  const normalized: Record<string, number> = {};
  for (const [edgeId, flow] of Object.entries(edgeFlows)) {
    normalized[edgeId] = normalizeSolverRate(flow);
  }
  return normalized;
}

function areOverridesEquivalent(
  prev: TemperatureOverrides | undefined,
  next: TemperatureOverrides | undefined,
): boolean {
  const previousOverrides = prev ?? {};
  const nextOverrides = next ?? {};
  const prevNodeIds = Object.keys(previousOverrides);
  const nextNodeIds = Object.keys(nextOverrides);
  if (prevNodeIds.length !== nextNodeIds.length) return false;

  for (let i = 0; i < nextNodeIds.length; i++) {
    const nodeId = nextNodeIds[i];
    const prevNodeOverrides = previousOverrides[nodeId];
    const nextNodeOverrides = nextOverrides[nodeId];
    if (!prevNodeOverrides || !nextNodeOverrides) return false;

    const prevKeys = Object.keys(prevNodeOverrides);
    const nextKeys = Object.keys(nextNodeOverrides);
    if (prevKeys.length !== nextKeys.length) return false;

    for (let j = 0; j < nextKeys.length; j++) {
      const key = nextKeys[j];
      if (
        !areTemperaturesEquivalent(prevNodeOverrides[Number(key)], nextNodeOverrides[Number(key)])
      ) {
        return false;
      }
    }
  }

  return true;
}

function hasMeaningfulOverrides(
  nodesById: Map<string, ReactFlowNode>,
  overrides: TemperatureOverrides,
): boolean {
  const nodeIds = Object.keys(overrides);
  if (nodeIds.length === 0) return false;

  for (let i = 0; i < nodeIds.length; i++) {
    const nodeId = nodeIds[i];
    const node = nodesById.get(nodeId);
    const nodeOverrides = overrides[nodeId];
    if (!node || !nodeOverrides) continue;

    const specialRecipe = getSpecialRecipe(node.data.recipeId, node.data.gameVersion);
    const overrideKeys = Object.keys(nodeOverrides);
    for (let j = 0; j < overrideKeys.length; j++) {
      const inputIndex = Number(overrideKeys[j]);
      const inlet = specialRecipe?.thermal?.inlets[inputIndex];
      if (!inlet || !specialRecipe) continue;
      const manualValue = getThermalInletManualTemperature(
        inlet,
        inputIndex,
        node.data.settings ?? {},
        specialRecipe.settings,
      );
      if (!areTemperaturesEquivalent(manualValue, nodeOverrides[inputIndex])) {
        return true;
      }
    }
  }

  return false;
}

function hasFlowDependentRecipes(nodes: ReactFlowNode[]): boolean {
  for (let i = 0; i < nodes.length; i++) {
    const specialRecipe = getSpecialRecipe(nodes[i].data.recipeId, nodes[i].data.gameVersion);
    if (specialRecipe?.flowDependentInputs || specialRecipe?.linkedFlowStreams?.length) {
      return true;
    }
  }
  return false;
}

function areNodePortsEquivalent(
  a: SolverGraph['nodes'][string],
  b: SolverGraph['nodes'][string],
): boolean {
  if (a.inputs.length !== b.inputs.length || a.outputs.length !== b.outputs.length) {
    return false;
  }

  for (let i = 0; i < a.inputs.length; i++) {
    const left = a.inputs[i];
    const right = b.inputs[i];
    if (left.productId !== right.productId || !areRatesEquivalent(left.rate, right.rate)) {
      return false;
    }
  }

  for (let i = 0; i < a.outputs.length; i++) {
    const left = a.outputs[i];
    const right = b.outputs[i];
    if (left.productId !== right.productId || !areRatesEquivalent(left.rate, right.rate)) {
      return false;
    }
  }

  return true;
}

function areGraphNodesEquivalent(prev: SolverGraph['nodes'], next: SolverGraph['nodes']): boolean {
  const prevNodeIds = Object.keys(prev);
  const nextNodeIds = Object.keys(next);
  if (prevNodeIds.length !== nextNodeIds.length) return false;

  for (let i = 0; i < prevNodeIds.length; i++) {
    const nodeId = prevNodeIds[i];
    const prevNode = prev[nodeId];
    const nextNode = next[nodeId];
    if (!prevNode || !nextNode || !areNodePortsEquivalent(prevNode, nextNode)) {
      return false;
    }
  }

  return true;
}

function solveFlowsForPipeline(
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  temperatureOverrides: TemperatureOverrides | undefined,
  includesFlowDependentRecipes: boolean,
  globalSettings?: GlobalSettings,
  solveContext?: SolveContext,
): {
  results: FlowResults;
  edgeFlows: Record<string, number>;
  graphNodes: SolverGraph['nodes'];
} {
  const initialGraph = buildSolverGraph(
    nodes,
    edges,
    temperatureOverrides,
    undefined,
    globalSettings,
    solveContext,
  );
  const firstPassResult = calculateFlows(initialGraph);
  const firstPass = {
    ...firstPassResult,
    edgeFlows: normalizeEdgeFlows(firstPassResult.edgeFlows),
  };

  if (!includesFlowDependentRecipes) {
    return { ...firstPass, graphNodes: initialGraph.nodes };
  }

  const correctedGraph = buildSolverGraph(
    nodes,
    edges,
    temperatureOverrides,
    firstPass.edgeFlows,
    globalSettings,
    solveContext,
  );
  if (areGraphNodesEquivalent(initialGraph.nodes, correctedGraph.nodes)) {
    return { ...firstPass, graphNodes: initialGraph.nodes };
  }

  const correctedResult = calculateFlows(correctedGraph, true);
  return {
    ...correctedResult,
    edgeFlows: normalizeEdgeFlows(correctedResult.edgeFlows),
    graphNodes: correctedGraph.nodes,
  };
}

function solveTemperatureCoupledPass(
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  temperatureOverrides: TemperatureOverrides | undefined,
  includesFlowDependentRecipes: boolean,
  globalSettings?: GlobalSettings,
  solveContext?: SolveContext,
): TemperatureCoupledPassResult {
  const { results, edgeFlows, graphNodes } = solveFlowsForPipeline(
    nodes,
    edges,
    temperatureOverrides,
    includesFlowDependentRecipes,
    globalSettings,
    solveContext,
  );
  const propagation = propagateTemperatures(nodes, edges, edgeFlows, globalSettings, solveContext);

  return {
    results,
    edgeFlows,
    edgeTemps: propagation.edgeTemps,
    inputTemps: propagation.inputTemps,
    resolvedProducts: {},
    nodeRecipes: {},
    propagation,
    temperatureOverrides: propagation.temperatureOverrides,
    graphNodes,
  };
}

function resolveNodeRecipesForFlowState(
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  edgeFlows: Record<string, number>,
  inputTemps: Record<string, Record<number, number>>,
  resolvedProducts: Record<string, string>,
  globalSettings: GlobalSettings | undefined,
  results?: FlowResults,
  solveContext?: SolveContext,
): Record<string, Recipe> {
  const resolutionContext = createGraphResolutionContext(nodes, edges, solveContext?.structure);
  const nodeRecipes: Record<string, Recipe> = {};

  for (const node of nodes) {
    const nodeId = node.id;
    const resolutionHelpers = resolutionContext.createHelpers(nodeId);
    const helpers = {
      flowRatesResolved: true,
      machineCount: node.data.machineCount ?? 1,
      resolveProduct: (side: 'input' | 'output', index: number): string => {
        const handleId = buildHandleId(nodeId, side, index);
        return resolvedProducts[handleId] ?? '';
      },
      hasConnection: (side: 'input' | 'output', index: number): boolean => {
        return resolutionHelpers.hasConnection(side, index);
      },
      getConnectionOrder: resolutionHelpers.getConnectionOrder,
      getConnectedRate: (side: 'input' | 'output', index: number): number => {
        if (!results) {
          const handleId = buildHandleId(nodeId, side, index);
          const connectedEdges = resolutionContext.edgeLookup.get(handleId) ?? [];
          return sumConnectedEdgeFlows(connectedEdges, edgeFlows, true);
        }

        const handleId = buildHandleId(nodeId, side, index);
        const connectedEdges = resolutionContext.edgeLookup.get(handleId) ?? [];
        return connectedEdges.reduce((total, edge) => {
          const otherHandleId = side === 'input' ? edge.sourceHandle : edge.targetHandle;
          if (!otherHandleId) return total;
          const parsed = parseHandleId(otherHandleId);
          if (!parsed) return total;
          const otherFlows = results.get(side === 'input' ? edge.source : edge.target);
          const flow =
            side === 'input'
              ? otherFlows?.outputFlows[parsed.index]
              : otherFlows?.inputFlows[parsed.index];
          return total + (flow?.rate ?? 0);
        }, 0);
      },
      getFlowRate: (side: 'input' | 'output', index: number): number => {
        const handleId = buildHandleId(nodeId, side, index);
        const connectedEdges = resolutionContext.edgeLookup.get(handleId) ?? [];
        return sumConnectedEdgeFlows(connectedEdges, edgeFlows, true);
      },
    };

    const recipe = (solveContext?.resolveRecipe ?? resolveActiveRecipe)(
      node.data.recipeId,
      node.data.settings,
      nodeId,
      helpers,
      {
        temperatureInputOverrides: inputTemps[nodeId],
        suppressStoreTemperatureOverrides: true,
        globalSettings,
        gameVersion: node.data.gameVersion,
      },
    );

    if (recipe) nodeRecipes[nodeId] = recipe;
  }

  return nodeRecipes;
}

export function createEmptyTemperatureDiagnostics(): TemperatureDiagnostics {
  return {
    converged: true,
    propagation: {
      converged: true,
      iterationsRun: 0,
      totalIterationsRun: 0,
      passesRun: 0,
      iterationLimit: MAX_TEMPERATURE_PROPAGATION_ITERATIONS,
      limitReached: false,
      loops: [],
      temperatureInputLimitViolations: [],
    },
    coupling: {
      converged: true,
      passesRun: 0,
      passLimit: MAX_TEMPERATURE_COUPLED_PASSES,
      limitReached: false,
    },
  };
}

export function resolveTemperatureStateForCandidateFlows(
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  edgeFlows: Record<string, number>,
  globalSettings?: GlobalSettings,
): Pick<
  SolverPipelineResult,
  'edgeTemps' | 'inputTemps' | 'resolvedProducts' | 'nodeRecipes' | 'temperatureDiagnostics'
> {
  const solveContext = createSolveContext(nodes, edges);
  const normalizedFlows = normalizeEdgeFlows(edgeFlows);
  const propagation = propagateTemperatures(
    nodes,
    edges,
    normalizedFlows,
    globalSettings,
    solveContext,
  );
  const resolvedProducts = computeResolvedProducts(
    solveContext.structure.nodesMap,
    edges,
    globalSettings,
    solveContext.structure.edgeLookup,
  );
  const nodeRecipes = resolveNodeRecipesForFlowState(
    nodes,
    edges,
    normalizedFlows,
    propagation.inputTemps,
    resolvedProducts,
    globalSettings,
    undefined,
    solveContext,
  );

  return {
    edgeTemps: propagation.edgeTemps,
    inputTemps: propagation.inputTemps,
    resolvedProducts,
    nodeRecipes,
    temperatureDiagnostics: {
      converged: propagation.converged,
      propagation: {
        converged: propagation.converged,
        iterationsRun: propagation.iterationsRun,
        totalIterationsRun: propagation.iterationsRun,
        passesRun: 1,
        iterationLimit: MAX_TEMPERATURE_PROPAGATION_ITERATIONS,
        limitReached:
          !propagation.converged &&
          propagation.iterationsRun >= MAX_TEMPERATURE_PROPAGATION_ITERATIONS,
        loops: propagation.loops,
        temperatureInputLimitViolations: propagation.temperatureInputLimitViolations,
      },
      coupling: {
        converged: true,
        passesRun: 1,
        passLimit: MAX_TEMPERATURE_COUPLED_PASSES,
        limitReached: false,
      },
    },
  };
}

export function solveFlowPipeline(
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  globalSettings?: GlobalSettings,
): SolverPipelineResult {
  return solveFlowPipelineInternal(nodes, edges, globalSettings, createSolveContext(nodes, edges));
}

export function solveFlowPipelineUncached(
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  globalSettings?: GlobalSettings,
): SolverPipelineResult {
  return solveFlowPipelineInternal(nodes, edges, globalSettings);
}

function solveFlowPipelineInternal(
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  globalSettings?: GlobalSettings,
  solveContext?: SolveContext,
): SolverPipelineResult {
  const nodesById =
    solveContext?.structure.nodesMap ??
    new Map<string, ReactFlowNode>(nodes.map((node) => [node.id, node]));
  const includesFlowDependentRecipes = hasFlowDependentRecipes(nodes);
  let activeTemperatureOverrides: TemperatureOverrides | undefined;
  let finalResult: SolverPipelineResult = {
    results: new Map(),
    edgeFlows: {},
    edgeTemps: {},
    inputTemps: {},
    resolvedProducts: {},
    nodeRecipes: {},
    temperatureDiagnostics: createEmptyTemperatureDiagnostics(),
  };
  let temperatureCouplingConverged = false;
  let temperaturePropagation: ReturnType<typeof propagateTemperatures> | undefined;
  let totalTemperatureIterationsRun = 0;
  let temperatureCouplingPassesRun = 0;
  const history: {
    overrides: TemperatureOverrides | undefined;
    pass: TemperatureCoupledPassResult;
  }[] = [];

  const acceptPass = (pass: TemperatureCoupledPassResult) => {
    const { results, edgeFlows, edgeTemps, inputTemps, resolvedProducts, nodeRecipes } = pass;
    finalResult = {
      ...finalResult,
      results,
      edgeFlows,
      edgeTemps,
      inputTemps,
      resolvedProducts,
      nodeRecipes,
    };
    temperaturePropagation = pass.propagation;
  };
  const totalFlow = (pass: TemperatureCoupledPassResult) =>
    Object.values(pass.edgeFlows).reduce((sum, flow) => sum + flow, 0);

  while (temperatureCouplingPassesRun < MAX_TEMPERATURE_COUPLED_PASSES) {
    temperatureCouplingPassesRun += 1;
    const passResult = solveTemperatureCoupledPass(
      nodes,
      edges,
      activeTemperatureOverrides,
      includesFlowDependentRecipes,
      globalSettings,
      solveContext,
    );
    acceptPass(passResult);
    totalTemperatureIterationsRun += passResult.propagation.iterationsRun;
    history.push({ overrides: activeTemperatureOverrides, pass: passResult });

    const nextOverrides = hasMeaningfulOverrides(nodesById, passResult.temperatureOverrides)
      ? passResult.temperatureOverrides
      : undefined;

    if (
      areOverridesEquivalent(activeTemperatureOverrides, nextOverrides) ||
      areGraphNodesEquivalent(
        passResult.graphNodes,
        buildSolverGraph(
          nodes,
          edges,
          nextOverrides,
          includesFlowDependentRecipes ? passResult.edgeFlows : undefined,
          globalSettings,
          solveContext,
        ).nodes,
      )
    ) {
      temperatureCouplingConverged = true;
      break;
    }

    const cycleStart = history.findIndex((entry) =>
      areOverridesEquivalent(entry.overrides, nextOverrides),
    );
    if (cycleStart >= 0) {
      acceptPass(
        history
          .slice(cycleStart)
          .map((entry) => entry.pass)
          .reduce((best, pass) => (totalFlow(pass) > totalFlow(best) ? pass : best)),
      );
      break;
    }

    activeTemperatureOverrides = nextOverrides;
  }

  const propagation = temperaturePropagation ?? {
    edgeTemps: {},
    inputTemps: {},
    temperatureOverrides: {},
    iterationsRun: 0,
    converged: true,
    loops: [],
    temperatureInputLimitViolations: [],
  };
  finalResult.temperatureDiagnostics = {
    converged: propagation.converged && temperatureCouplingConverged,
    propagation: {
      converged: propagation.converged,
      iterationsRun: propagation.iterationsRun,
      totalIterationsRun: totalTemperatureIterationsRun,
      passesRun: temperatureCouplingPassesRun,
      iterationLimit: MAX_TEMPERATURE_PROPAGATION_ITERATIONS,
      limitReached:
        !propagation.converged &&
        propagation.iterationsRun >= MAX_TEMPERATURE_PROPAGATION_ITERATIONS,
      loops: propagation.loops,
      temperatureInputLimitViolations: propagation.temperatureInputLimitViolations,
    },
    coupling: {
      converged: temperatureCouplingConverged,
      passesRun: temperatureCouplingPassesRun,
      passLimit: MAX_TEMPERATURE_COUPLED_PASSES,
      limitReached:
        !temperatureCouplingConverged &&
        temperatureCouplingPassesRun >= MAX_TEMPERATURE_COUPLED_PASSES,
    },
  };

  finalResult.resolvedProducts = measureSolveStage('resolvedProducts', () =>
    computeResolvedProducts(nodesById, edges, globalSettings, solveContext?.structure.edgeLookup),
  );
  finalResult.nodeRecipes = measureSolveStage('finalNodeRecipes', () =>
    resolveNodeRecipesForFlowState(
      nodes,
      edges,
      finalResult.edgeFlows,
      finalResult.inputTemps,
      finalResult.resolvedProducts,
      globalSettings,
      finalResult.results,
      solveContext,
    ),
  );
  return finalResult;
}
