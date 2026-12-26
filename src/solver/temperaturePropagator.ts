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
import { resolveActiveRecipe } from '../data/lookup';
import { getSpecialRecipe } from '../data/registry';
import { parseHandleId, buildHandleId } from '../utils/idGenerator';
import { createGraphResolutionContext } from '../utils/graphResolutionContext';
import { isPositiveSolverFlow, normalizeSolverRate } from '../utils/precision';
import { sumConnectedEdgeFlows } from './flowAggregation';
import { solveThermalLoop } from './thermalLoopSolver';
import { getStronglyConnectedComponentsInDependencyOrder } from '../utils/graphTraversal';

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
    for (const [inputIndexText, settingKey] of Object.entries(specialRecipe.thermal.inlets)) {
      const inputIndex = Number(inputIndexText);
      const temperature = inputTemps[node.id]?.[inputIndex];
      const manualTemperature = settings[settingKey];
      if (temperature !== undefined) temperatures[inputIndex] = temperature;
      else if (typeof manualTemperature === 'number') temperatures[inputIndex] = manualTemperature;
    }

    const helpers = getHelpers?.(node.id) ?? {
      resolveProduct: () => '',
      hasConnection: () => false,
      globalSettings,
    };
    for (const [inputIndexString, settingKey] of Object.entries(specialRecipe.thermal.inlets)) {
      const inputIndex = Number(inputIndexString);
      const temperature = temperatures[inputIndex];
      const definition = specialRecipe.settings?.[settingKey];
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
): TemperaturePropagationResult {
  const resolutionContext = createGraphResolutionContext(nodes, edges);
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const getHelpers = (nodeId: string) => {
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
  };

  const inputTemps = createDictionary<Record<number, number>>();
  const nodeOutputTemps = createDictionary<number[]>();
  const specialRecipeBaseRecipes = createDictionary<Recipe | undefined>();
  const incomingEdges = createDictionary<Record<number, ReactFlowEdge[]>>();
  const connectedTargetHandles = new Set<string>();
  const dependencyGraph = new Map<string, Set<string>>();

  for (const node of nodes) {
    inputTemps[node.id] = createDictionary<number>();
    dependencyGraph.set(node.id, new Set());
    const recipe = resolveActiveRecipe(
      node.data.recipeId,
      node.data.settings,
      node.id,
      getHelpers(node.id),
      {
        suppressStoreTemperatureOverrides: true,
        globalSettings,
        gameVersion: node.data.gameVersion,
      },
    );
    nodeOutputTemps[node.id] = recipe?.outputs.map((output) => output.temperature ?? 18) ?? [];
    const specialRecipe = getSpecialRecipe(node.data.recipeId, node.data.gameVersion);
    if (specialRecipe) {
      specialRecipeBaseRecipes[node.id] = recipe;
    }
  }

  for (const edge of edges) {
    if (edge.targetHandle) connectedTargetHandles.add(edge.targetHandle);
    if (!edge.targetHandle) continue;

    const targetHandle = parseHandleId(edge.targetHandle);
    if (!targetHandle || targetHandle.side !== 'input') continue;
    const nodeEdges =
      incomingEdges[edge.target] ?? (incomingEdges[edge.target] = createDictionary());
    const inputEdges = nodeEdges[targetHandle.index] ?? (nodeEdges[targetHandle.index] = []);
    inputEdges.push(edge);

    if (!isPositiveSolverFlow(edgeFlows[edge.id])) continue;
    const targetNode = nodeById.get(edge.target);
    const targetRecipe = targetNode
      ? getSpecialRecipe(targetNode.data.recipeId, targetNode.data.gameVersion)
      : undefined;
    if (!targetRecipe?.thermal?.inlets[targetHandle.index]) continue;

    dependencyGraph.get(edge.source)?.add(edge.target);
  }

  const resolveConfiguredInputTemp = (node: ReactFlowNode, inputIndex: number): number => {
    const specialRecipe = getSpecialRecipe(node.data.recipeId, node.data.gameVersion);
    const settingKey = specialRecipe?.thermal?.inlets[inputIndex];
    if (!settingKey) return 18;
    const settingValue = node.data.settings?.[settingKey];
    if (typeof settingValue === 'number') return settingValue;
    const defaultValue = specialRecipe.settings?.[settingKey]?.default;
    return typeof defaultValue === 'number' ? defaultValue : 18;
  };

  const getEdgeTemperature = (
    edge: ReactFlowEdge,
    outputTemperatures: Record<string, number[]>,
  ): number => {
    if (!isPositiveSolverFlow(edgeFlows[edge.id]) || !edge.sourceHandle) return 18;
    const sourceHandle = parseHandleId(edge.sourceHandle);
    if (!sourceHandle || sourceHandle.side !== 'output') return 18;
    return outputTemperatures[edge.source]?.[sourceHandle.index] ?? 18;
  };

  const resolveNodeState = (
    node: ReactFlowNode,
    outputTemperatures: Record<string, number[]>,
  ): NodeTemperatureState => {
    const specialRecipe = getSpecialRecipe(node.data.recipeId, node.data.gameVersion);
    const baseRecipe = specialRecipe?.thermal?.inlets
      ? (specialRecipeBaseRecipes[node.id] ??
        resolveActiveRecipe(node.data.recipeId, node.data.settings, node.id, getHelpers(node.id), {
          suppressStoreTemperatureOverrides: true,
          globalSettings,
          gameVersion: node.data.gameVersion,
        }))
      : resolveActiveRecipe(node.data.recipeId, node.data.settings, node.id, getHelpers(node.id), {
          suppressStoreTemperatureOverrides: true,
          globalSettings,
          gameVersion: node.data.gameVersion,
        });
    if (!baseRecipe) return { inputTemps: createDictionary<number>(), outputTemps: [] };

    const resolvedInputTemps = createDictionary<number>();
    for (let inputIndex = 0; inputIndex < baseRecipe.inputs.length; inputIndex += 1) {
      const handleId = buildHandleId(node.id, 'input', inputIndex);
      if (!connectedTargetHandles.has(handleId)) {
        resolvedInputTemps[inputIndex] = resolveConfiguredInputTemp(node, inputIndex);
        continue;
      }

      const connected = incomingEdges[node.id]?.[inputIndex] ?? [];
      let totalFlow = 0;
      let weightedTemperature = 0;
      for (const edge of connected) {
        const flow = edgeFlows[edge.id] ?? 0;
        if (!isPositiveSolverFlow(flow)) continue;
        totalFlow = normalizeSolverRate(totalFlow + flow);
        weightedTemperature += flow * getEdgeTemperature(edge, outputTemperatures);
      }

      resolvedInputTemps[inputIndex] = isPositiveSolverFlow(totalFlow)
        ? weightedTemperature / totalFlow
        : resolveConfiguredInputTemp(node, inputIndex);
    }

    if (!specialRecipe) {
      return {
        inputTemps: resolvedInputTemps,
        outputTemps: baseRecipe.outputs.map((output) => output.temperature ?? 18),
      };
    }

    const recipe = resolveActiveRecipe(
      node.data.recipeId,
      node.data.settings,
      node.id,
      getHelpers(node.id),
      {
        temperatureInputOverrides: resolvedInputTemps,
        suppressStoreTemperatureOverrides: true,
        globalSettings,
        gameVersion: node.data.gameVersion,
      },
    );
    return {
      inputTemps: resolvedInputTemps,
      outputTemps: recipe?.outputs.map((output) => output.temperature ?? 18) ?? [],
    };
  };

  for (const node of nodes) {
    inputTemps[node.id] = resolveNodeState(node, nodeOutputTemps).inputTemps;
  }

  const orderedComponents = getStronglyConnectedComponentsInDependencyOrder(dependencyGraph);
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

    // Visit nodes downstream-first so that one sweep carries heat one full lap.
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
          isPositiveSolverFlow(edgeFlows[edge.id]) &&
          componentNodeSet.has(edge.source) &&
          componentNodeSet.has(edge.target) &&
          dependencyGraph.get(edge.source)?.has(edge.target),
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
      if (connectedTargetHandles.has(handleId) && temperature !== undefined) {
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
