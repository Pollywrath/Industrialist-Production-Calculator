import type { GlobalSettings } from '../types/globalSettings';
import type {
  ReactFlowNode,
  ReactFlowEdge,
  ThermalLoopDiagnostic,
  TemperatureInputLimitViolation,
} from '../types/solver';
import type { Recipe } from '../types/data';
import type {
  RecipeComputeHelpers,
  SpecialRecipeThermalBound,
  SpecialRecipeThermalRequirementContext,
} from '../types/specialRecipes';
import {
  getThermalInletManualTemperature,
  getThermalInletSettingDefinition,
} from '../types/specialRecipes';
import { resolveActiveRecipe } from '../data/lookup';
import { getSpecialRecipe } from '../data/registry';
import { buildHandleId } from '../utils/idGenerator';
import { createGraphResolutionContext } from '../utils/graphResolutionContext';
import { isPositiveSolverFlow, normalizeSolverRate } from '../utils/precision';
import { sumConnectedEdgeFlows } from './flowAggregation';
import { solveThermalLoop } from './thermalLoopSolver';
import { createSolveContext, sameTemperatureOverrides, type SolveContext } from './solveContext';
import { countSolveEvent } from '../utils/solveProfiling';
import { createReferenceThermalStructure } from './referenceThermalStructure';

export interface TemperaturePropagationResult {
  edgeTemps: Record<string, number>;
  inputTemps: Record<string, Record<number, number>>;
  temperatureOverrides: Record<string, Record<number, number>>;
  iterationsRun: number;
  converged: boolean;
  loops: ThermalLoopDiagnostic[];
  temperatureInputLimitViolations: TemperatureInputLimitViolation[];
}

interface NodeTemperatureState {
  inputTemps: Record<number, number>;
  outputTemps: number[];
}

export const MAX_TEMPERATURE_PROPAGATION_ITERATIONS = 600;

function createDictionary<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

function hasFiniteState(state: NodeTemperatureState): boolean {
  return (
    state.outputTemps.every(Number.isFinite) &&
    Object.values(state.inputTemps).every(Number.isFinite)
  );
}

function getTemperatureInputLimitViolations(
  nodes: ReactFlowNode[],
  inputTemps: Record<string, Record<number, number>>,
  globalSettings?: GlobalSettings,
  getHelpers?: (nodeId: string) => RecipeComputeHelpers,
  baseRecipes?: Record<string, Recipe | undefined>,
): TemperatureInputLimitViolation[] {
  const violations: TemperatureInputLimitViolation[] = [];

  for (const node of nodes) {
    const specialRecipe = getSpecialRecipe(node.data.recipeId, node.data.gameVersion);
    if (!specialRecipe?.thermal?.inlets) continue;

    const settings = Object.fromEntries(
      Object.entries(specialRecipe.settings ?? {}).map(([key, definition]) => [
        key,
        node.data.settings?.[key] ?? definition.default,
      ]),
    );
    const temperatures: Record<number, number> = {};
    for (const [inputIndexText, inlet] of Object.entries(specialRecipe.thermal.inlets)) {
      const inputIndex = Number(inputIndexText);
      const temperature = inputTemps[node.id]?.[inputIndex];
      const manualTemperature = getThermalInletManualTemperature(
        inlet,
        inputIndex,
        settings,
        specialRecipe.settings,
      );
      if (temperature !== undefined) temperatures[inputIndex] = temperature;
      else if (typeof manualTemperature === 'number') temperatures[inputIndex] = manualTemperature;
    }

    const helpers = getHelpers?.(node.id) ?? {
      resolveProduct: () => '',
      hasConnection: () => false,
      globalSettings,
    };
    for (const [inputIndexString, inlet] of Object.entries(specialRecipe.thermal.inlets)) {
      const inputIndex = Number(inputIndexString);
      const temperature = temperatures[inputIndex];
      const definition = getThermalInletSettingDefinition(inlet, specialRecipe.settings);
      if (temperature === undefined) continue;
      const productId = baseRecipes?.[node.id]?.inputs[inputIndex]?.product_id ?? '';
      const context: SpecialRecipeThermalRequirementContext = {
        settings,
        temperatures,
        helpers,
        inputIndex,
        productId,
      };
      const requirement = specialRecipe.thermal.requirements?.[inputIndex];
      const resolveBound = (bound: SpecialRecipeThermalBound | undefined) =>
        typeof bound === 'function' ? bound(context) : bound;
      const min =
        resolveBound(requirement?.min) ??
        (definition?.type === 'number' ? definition.min : undefined);
      const configuredMax =
        resolveBound(requirement?.max) ??
        (definition?.type === 'number'
          ? definition.getMax?.(settings, globalSettings, { temperatures, helpers })
          : undefined);
      const max =
        configuredMax !== undefined && Number.isFinite(configuredMax)
          ? configuredMax
          : definition?.type === 'number'
            ? definition.max
            : undefined;
      if ((min !== undefined && temperature < min) || (max !== undefined && temperature > max)) {
        violations.push({
          nodeId: node.id,
          inputIndex,
          temperature,
          ...(min !== undefined ? { min } : {}),
          ...(max !== undefined ? { max } : {}),
        });
      }
    }
  }

  return violations;
}

export function propagateTemperatures(
  nodes: ReactFlowNode[],
  edges: ReactFlowEdge[],
  edgeFlows: Record<string, number>,
  globalSettings?: GlobalSettings,
  solveContext?: SolveContext,
): TemperaturePropagationResult {
  const context = solveContext ?? createSolveContext(nodes, edges);
  const resolutionContext = createGraphResolutionContext(nodes, edges, context.structure);
  const nodeById = context.structure.nodesMap;
  const {
    getIncomingEdges,
    hasIncomingHandle,
    dependencyGraph,
    dependencyEdgeIds,
    orderedComponents,
  } = solveContext
    ? context.getThermalStructure(edgeFlows)
    : createReferenceThermalStructure(nodes, edges, edgeFlows);
  function createHelpers(nodeId: string) {
    const baseHelpers = resolutionContext.createHelpers(nodeId);
    return {
      ...baseHelpers,
      flowRatesResolved: true,
      getFlowRate: (side: 'input' | 'output', index: number) => {
        const handleId = buildHandleId(nodeId, side, index);
        const connectedEdges = resolutionContext.edgeLookup.get(handleId) ?? [];
        return sumConnectedEdgeFlows(connectedEdges, edgeFlows, true);
      },
    };
  }
  const helperCache = new Map<string, ReturnType<typeof createHelpers>>();
  const getHelpers = (nodeId: string) => {
    let helpers = helperCache.get(nodeId);
    if (!helpers) {
      helpers = createHelpers(nodeId);
      helperCache.set(nodeId, helpers);
    }
    return helpers;
  };
  const recipeCache = new Map<
    string,
    { overrides: Record<number, number> | undefined; recipe: Recipe | undefined }
  >();
  const resolveNodeRecipe = (node: ReactFlowNode, overrides?: Record<number, number>) => {
    const specialRecipe = getSpecialRecipe(node.data.recipeId, node.data.gameVersion);
    const key = specialRecipe?.thermal ? overrides : undefined;
    const canCache = !!solveContext && !!specialRecipe && !!node.data.gameVersion;
    const cached = recipeCache.get(node.id);
    if (canCache && cached && sameTemperatureOverrides(cached.overrides, key)) {
      countSolveEvent('recipeCacheHit');
      return cached.recipe;
    }
    if (canCache) countSolveEvent('recipeCacheMiss');
    const recipe = (solveContext?.resolveRecipe ?? resolveActiveRecipe)(
      node.data.recipeId,
      node.data.settings,
      node.id,
      getHelpers(node.id),
      {
        ...(overrides ? { temperatureInputOverrides: overrides } : {}),
        suppressStoreTemperatureOverrides: true,
        globalSettings,
        gameVersion: node.data.gameVersion,
      },
    );
    if (canCache) {
      recipeCache.set(node.id, { overrides: key ? { ...key } : undefined, recipe });
    }
    return recipe;
  };

  const inputTemps = createDictionary<Record<number, number>>();
  const nodeOutputTemps = createDictionary<number[]>();
  const specialRecipeBaseRecipes = createDictionary<Recipe | undefined>();

  for (const node of nodes) {
    inputTemps[node.id] = createDictionary<number>();
    const recipe = resolveNodeRecipe(node);
    nodeOutputTemps[node.id] = recipe?.outputs.map((output) => output.temperature ?? 18) ?? [];
    const specialRecipe = getSpecialRecipe(node.data.recipeId, node.data.gameVersion);
    if (specialRecipe) {
      specialRecipeBaseRecipes[node.id] = recipe;
    }
  }

  const resolveConfiguredInputTemp = (node: ReactFlowNode, inputIndex: number): number => {
    const specialRecipe = getSpecialRecipe(node.data.recipeId, node.data.gameVersion);
    const inlet = specialRecipe?.thermal?.inlets[inputIndex];
    if (!inlet) return 18;
    const settingValue = getThermalInletManualTemperature(
      inlet,
      inputIndex,
      node.data.settings ?? {},
      specialRecipe.settings,
    );
    return settingValue ?? 18;
  };

  const getSourceTemperature = (
    edge: ReactFlowEdge,
    outputTemperatures: Record<string, number[]>,
  ): number | undefined => {
    if (!edge.sourceHandle) return undefined;
    const sourceHandle = context.structure.parsedHandles.get(edge.sourceHandle);
    if (!sourceHandle || sourceHandle.side !== 'output') return undefined;
    return outputTemperatures[edge.source]?.[sourceHandle.index];
  };

  const getEdgeTemperature = (edge: ReactFlowEdge, outputTemperatures: Record<string, number[]>) =>
    getSourceTemperature(edge, outputTemperatures) ?? 18;

  const resolveNodeState = (
    node: ReactFlowNode,
    outputTemperatures: Record<string, number[]>,
  ): NodeTemperatureState => {
    const specialRecipe = getSpecialRecipe(node.data.recipeId, node.data.gameVersion);
    const baseRecipe = specialRecipe?.thermal?.inlets
      ? (specialRecipeBaseRecipes[node.id] ?? resolveNodeRecipe(node))
      : resolveNodeRecipe(node);
    if (!baseRecipe) return { inputTemps: createDictionary<number>(), outputTemps: [] };

    const resolvedInputTemps = createDictionary<number>();
    for (let inputIndex = 0; inputIndex < baseRecipe.inputs.length; inputIndex += 1) {
      const handleId = buildHandleId(node.id, 'input', inputIndex);
      if (!hasIncomingHandle(handleId)) {
        resolvedInputTemps[inputIndex] = resolveConfiguredInputTemp(node, inputIndex);
        continue;
      }

      const connected = getIncomingEdges(node.id, inputIndex);
      let totalFlow = 0;
      let weightedTemperature = 0;
      for (const edge of connected) {
        const flow = edgeFlows[edge.id] ?? 0;
        if (!isPositiveSolverFlow(flow)) continue;
        totalFlow = normalizeSolverRate(totalFlow + flow);
        weightedTemperature += flow * getEdgeTemperature(edge, outputTemperatures);
      }

      if (isPositiveSolverFlow(totalFlow)) {
        resolvedInputTemps[inputIndex] = weightedTemperature / totalFlow;
      } else {
        const sourceTemperatures = connected
          .map((edge) => getSourceTemperature(edge, outputTemperatures))
          .filter(
            (temperature): temperature is number =>
              temperature !== undefined && Number.isFinite(temperature),
          );
        resolvedInputTemps[inputIndex] = sourceTemperatures.length
          ? sourceTemperatures.reduce((sum, temperature) => sum + temperature, 0) /
            sourceTemperatures.length
          : resolveConfiguredInputTemp(node, inputIndex);
      }
    }

    if (!specialRecipe) {
      return {
        inputTemps: resolvedInputTemps,
        outputTemps: baseRecipe.outputs.map((output) => output.temperature ?? 18),
      };
    }

    const recipe = resolveNodeRecipe(node, resolvedInputTemps);
    return {
      inputTemps: resolvedInputTemps,
      outputTemps: recipe?.outputs.map((output) => output.temperature ?? 18) ?? [],
    };
  };

  for (const node of nodes) {
    inputTemps[node.id] = resolveNodeState(node, nodeOutputTemps).inputTemps;
  }

  const loops: ThermalLoopDiagnostic[] = [];
  const temperatureInputLimitViolations: TemperatureInputLimitViolation[] = [];
  let iterationsRun = 0;
  let allStatesFinite = true;

  for (const component of orderedComponents) {
    const componentNodes = component.nodeIds
      .map((nodeId) => nodeById.get(nodeId))
      .filter((node): node is ReactFlowNode => node !== undefined);
    if (componentNodes.length === 0) continue;

    if (!component.isCycle) {
      const node = componentNodes[0];
      const nextState = resolveNodeState(node, nodeOutputTemps);
      inputTemps[node.id] = nextState.inputTemps;
      nodeOutputTemps[node.id] = nextState.outputTemps;
      iterationsRun = Math.max(iterationsRun, 1);
      const inputLimitViolations = getTemperatureInputLimitViolations(
        [node],
        { [node.id]: nextState.inputTemps },
        globalSettings,
        getHelpers,
        specialRecipeBaseRecipes,
      );
      temperatureInputLimitViolations.push(...inputLimitViolations);
      allStatesFinite =
        allStatesFinite && hasFiniteState(nextState) && inputLimitViolations.length === 0;
      continue;
    }

    const componentNodeSet = new Set(component.nodeIds);
    const visited = new Set<string>();
    const sweepOrder: ReactFlowNode[] = [];
    const visit = (nodeId: string): void => {
      visited.add(nodeId);
      for (const nextId of dependencyGraph.get(nodeId) ?? []) {
        if (componentNodeSet.has(nextId) && !visited.has(nextId)) visit(nextId);
      }
      const node = nodeById.get(nodeId);
      if (node) sweepOrder.unshift(node);
    };
    visit(component.nodeIds[0]);

    const readTemperatures = () => sweepOrder.flatMap((node) => nodeOutputTemps[node.id] ?? []);
    const writeTemperatures = (temperatures: number[]) => {
      let offset = 0;
      for (const node of sweepOrder) {
        const count = nodeOutputTemps[node.id]?.length ?? 0;
        nodeOutputTemps[node.id] = temperatures.slice(offset, offset + count);
        offset += count;
      }
    };

    const solution = solveThermalLoop(
      readTemperatures(),
      (temperatures) => {
        writeTemperatures(temperatures);
        for (const node of sweepOrder) {
          const state = resolveNodeState(node, nodeOutputTemps);
          if (!hasFiniteState(state)) return null;
          inputTemps[node.id] = state.inputTemps;
          nodeOutputTemps[node.id] = state.outputTemps;
        }
        return readTemperatures();
      },
      MAX_TEMPERATURE_PROPAGATION_ITERATIONS,
    );

    const { residual, iterationsRun: loopIterations } = solution;
    let loopConverged = solution.converged;
    let reason = solution.reason;
    if (reason === 'non-finite') allStatesFinite = false;

    const inputLimitViolations = loopConverged
      ? getTemperatureInputLimitViolations(
          componentNodes,
          inputTemps,
          globalSettings,
          getHelpers,
          specialRecipeBaseRecipes,
        )
      : [];
    if (inputLimitViolations.length > 0) {
      temperatureInputLimitViolations.push(...inputLimitViolations);
      loopConverged = false;
      reason = 'input-temperature-cap-exceeded';
    }
    iterationsRun = Math.max(iterationsRun, loopIterations);
    const loopEdgeIds = edges
      .filter(
        (edge) =>
          componentNodeSet.has(edge.source) &&
          componentNodeSet.has(edge.target) &&
          dependencyEdgeIds.has(edge.id),
      )
      .map((edge) => edge.id)
      .sort((a, b) => a.localeCompare(b));

    loops.push({
      componentId: component.nodeIds.join('|'),
      nodeIds: component.nodeIds,
      edgeIds: loopEdgeIds,
      iterationsRun: loopIterations,
      residual,
      damping: 1,
      converged: loopConverged,
      ...(reason ? { reason } : {}),
    });
  }

  const edgeTemps = createDictionary<number>();
  for (const edge of edges) {
    edgeTemps[edge.id] = getEdgeTemperature(edge, nodeOutputTemps);
  }

  const temperatureOverrides = createDictionary<Record<number, number>>();
  for (const node of nodes) {
    const specialRecipe = getSpecialRecipe(node.data.recipeId, node.data.gameVersion);
    if (!specialRecipe?.thermal?.inlets) continue;

    const nodeOverrides = createDictionary<number>();
    let hasOverride = false;
    for (const inputIndexString of Object.keys(specialRecipe.thermal.inlets)) {
      const inputIndex = Number(inputIndexString);
      const handleId = buildHandleId(node.id, 'input', inputIndex);
      const temperature = inputTemps[node.id]?.[inputIndex];
      if (hasIncomingHandle(handleId) && temperature !== undefined) {
        nodeOverrides[inputIndex] = temperature;
        hasOverride = true;
      }
    }
    if (hasOverride) temperatureOverrides[node.id] = nodeOverrides;
  }

  return {
    edgeTemps,
    inputTemps,
    temperatureOverrides,
    iterationsRun,
    converged: allStatesFinite && loops.every((loop) => loop.converged),
    loops,
    temperatureInputLimitViolations,
  };
}
