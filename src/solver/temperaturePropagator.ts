import type {
  ReactFlowNode,
  ReactFlowEdge,
  ThermalLoopDiagnostic,
  TemperatureInputLimitViolation,
} from '../types/solver';
import type { Recipe } from '../types/data';
import { resolveActiveRecipe } from '../data/lookup';
import { getSpecialRecipe } from '../data/registry';
import { parseHandleId, buildHandleId } from '../utils/idGenerator';
import { createGraphResolutionContext } from '../utils/graphResolutionContext';
import { clamp, isPositiveSolverFlow, normalizeSolverRate } from '../utils/precision';
import { sumConnectedEdgeFlows } from './flowAggregation';
import { getStronglyConnectedComponentsInDependencyOrder } from '../utils/graphTraversal';

export interface TemperaturePropagationResult {
  edgeTemps: Record<string, number>;
  inputTemps: Record<string, Record<number, number>>;
  settingsOverrides: Record<string, Record<string, unknown>>;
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
const TEMPERATURE_CONVERGENCE_TOLERANCE = 1e-6;
const INITIAL_TEMPERATURE_DAMPING = 0.5;
const MAX_TEMPERATURE_DAMPING = 1;
const MIN_TEMPERATURE_DAMPING = 0.0625;

function createDictionary<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

function getTemperatureDelta(previous: number, next: number): number {
  if (!Number.isFinite(previous) || !Number.isFinite(next)) {
    return previous === next ? 0 : Number.POSITIVE_INFINITY;
  }
  return Math.abs(next - previous);
}

function getStateResidual(previous: NodeTemperatureState, next: NodeTemperatureState): number {
  let residual = 0;
  if (previous.outputTemps.length !== next.outputTemps.length) {
    return Number.POSITIVE_INFINITY;
  }

  for (let index = 0; index < next.outputTemps.length; index += 1) {
    residual = Math.max(
      residual,
      getTemperatureDelta(previous.outputTemps[index], next.outputTemps[index]),
    );
  }

  const previousInputIndexes = Object.keys(previous.inputTemps);
  const nextInputIndexes = Object.keys(next.inputTemps);
  if (previousInputIndexes.length !== nextInputIndexes.length) {
    return Number.POSITIVE_INFINITY;
  }
  for (const index of nextInputIndexes) {
    if (!(index in previous.inputTemps)) return Number.POSITIVE_INFINITY;
    residual = Math.max(
      residual,
      getTemperatureDelta(previous.inputTemps[Number(index)], next.inputTemps[Number(index)]),
    );
  }

  return residual;
}

function hasFiniteState(state: NodeTemperatureState): boolean {
  return (
    state.outputTemps.every(Number.isFinite) &&
    Object.values(state.inputTemps).every(Number.isFinite)
  );
}

function getNormalizedTemperatureOverrides(
  node: ReactFlowNode,
  specialRecipe: NonNullable<ReturnType<typeof getSpecialRecipe>>,
  inputTemps: Record<number, number>,
  globalSettings?: Record<string, unknown>,
): { settings: Record<string, unknown>; inputTemps: Record<number, number> } {
  const settings = Object.fromEntries(
    Object.entries(specialRecipe.settings ?? {}).map(([key, definition]) => [
      key,
      node.data.settings?.[key] ?? definition.default,
    ]),
  );
  const temperatureSettings = createDictionary<unknown>();
  const normalizedInputTemps = createDictionary<number>();
  const inputSettings = Object.entries(specialRecipe.inputTemperatureSettings ?? {});

  for (const [inputIndexString, settingKey] of inputSettings) {
    const temperature = inputTemps[Number(inputIndexString)];
    if (temperature !== undefined) settings[settingKey] = temperature;
  }

  for (const [inputIndexString, settingKey] of inputSettings) {
    const inputIndex = Number(inputIndexString);
    const temperature = inputTemps[inputIndex];
    if (temperature === undefined) continue;

    const definition = specialRecipe.settings?.[settingKey];
    let normalizedTemperature = temperature;
    if (definition?.type === 'number') {
      const configuredMax = definition.getMax?.(settings, globalSettings);
      const max =
        configuredMax !== undefined && Number.isFinite(configuredMax)
          ? configuredMax
          : definition.max;
      if (definition.min !== undefined) {
        normalizedTemperature = Math.max(normalizedTemperature, definition.min);
      }
      if (max !== undefined) {
        normalizedTemperature = Math.min(normalizedTemperature, max);
      }
    }

    settings[settingKey] = normalizedTemperature;
    temperatureSettings[settingKey] = normalizedTemperature;
    normalizedInputTemps[inputIndex] = normalizedTemperature;
  }

  return { settings: temperatureSettings, inputTemps: normalizedInputTemps };
}

function getTemperatureInputLimitViolations(
  nodes: ReactFlowNode[],
  inputTemps: Record<string, Record<number, number>>,
  globalSettings?: Record<string, unknown>,
): TemperatureInputLimitViolation[] {
  const violations: TemperatureInputLimitViolation[] = [];

  for (const node of nodes) {
    const specialRecipe = getSpecialRecipe(node.data.recipeId, node.data.gameVersion);
    if (!specialRecipe?.inputTemperatureSettings) continue;

    const settings = Object.fromEntries(
      Object.entries(specialRecipe.settings ?? {}).map(([key, definition]) => [
        key,
        node.data.settings?.[key] ?? definition.default,
      ]),
    );
    for (const [inputIndex, settingKey] of Object.entries(specialRecipe.inputTemperatureSettings)) {
      const temperature = inputTemps[node.id]?.[Number(inputIndex)];
      if (temperature !== undefined) settings[settingKey] = temperature;
    }

    for (const [inputIndexString, settingKey] of Object.entries(
      specialRecipe.inputTemperatureSettings,
    )) {
      const inputIndex = Number(inputIndexString);
      const temperature = inputTemps[node.id]?.[inputIndex];
      const definition = specialRecipe.settings?.[settingKey];
      if (temperature === undefined || definition?.type !== 'number') continue;

      const configuredMax = definition.getMax?.(settings, globalSettings);
      const max =
        configuredMax !== undefined && Number.isFinite(configuredMax)
          ? configuredMax
          : definition.max;
      if (
        (definition.min !== undefined && temperature < definition.min) ||
        (max !== undefined && temperature > max)
      ) {
        violations.push({
          nodeId: node.id,
          inputIndex,
          temperature,
          ...(definition.min !== undefined ? { min: definition.min } : {}),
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
  globalSettings?: Record<string, unknown>,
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
    const specialRecipe = getSpecialRecipe(
      node.data.recipeId,
      node.data.gameVersion,
    );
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
    if (!targetRecipe?.inputTemperatureSettings?.[targetHandle.index]) continue;

    dependencyGraph.get(edge.source)?.add(edge.target);
  }

  const resolveConfiguredInputTemp = (node: ReactFlowNode, inputIndex: number): number => {
    const specialRecipe = getSpecialRecipe(node.data.recipeId, node.data.gameVersion);
    const settingKey = specialRecipe?.inputTemperatureSettings?.[inputIndex];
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
    const baseRecipe =
      specialRecipe?.inputTemperatureSettings
        ? (specialRecipeBaseRecipes[node.id] ??
          resolveActiveRecipe(
            node.data.recipeId,
            node.data.settings,
            node.id,
            getHelpers(node.id),
            {
              suppressStoreTemperatureOverrides: true,
              globalSettings,
              gameVersion: node.data.gameVersion,
            },
          ))
        : resolveActiveRecipe(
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

    const normalizedTemperatureOverrides = getNormalizedTemperatureOverrides(
      node,
      specialRecipe,
      resolvedInputTemps,
      globalSettings,
    );

    const recipe = resolveActiveRecipe(
      node.data.recipeId,
      { ...node.data.settings, ...normalizedTemperatureOverrides.settings },
      node.id,
      getHelpers(node.id),
      {
        temperatureInputOverrides: normalizedTemperatureOverrides.inputTemps,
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
      );
      temperatureInputLimitViolations.push(...inputLimitViolations);
      allStatesFinite =
        allStatesFinite && hasFiniteState(nextState) && inputLimitViolations.length === 0;
      continue;
    }

    let damping = INITIAL_TEMPERATURE_DAMPING;
    let previousResidual = Number.POSITIVE_INFINITY;
    let previousDeltas = new Map<string, number[]>();
    let oscillationStreak = 0;
    let stableProgressStreak = 0;
    let residualGrowthStreak = 0;
    let residual = Number.POSITIVE_INFINITY;
    let loopConverged = false;
    let reason: ThermalLoopDiagnostic['reason'];
    let loopIterations = 0;

    for (let iteration = 0; iteration < MAX_TEMPERATURE_PROPAGATION_ITERATIONS; iteration += 1) {
      loopIterations = iteration + 1;
      residual = 0;
      const currentDeltas = new Map<string, number[]>();
      let isOscillating = false;

      for (const node of componentNodes) {
        const previousState = {
          inputTemps: inputTemps[node.id] ?? createDictionary<number>(),
          outputTemps: nodeOutputTemps[node.id] ?? [],
        };
        const state = resolveNodeState(node, nodeOutputTemps);
        if (!hasFiniteState(state)) {
          allStatesFinite = false;
          reason = 'non-finite';
          residual = Number.POSITIVE_INFINITY;
          break;
        }

        residual = Math.max(residual, getStateResidual(previousState, state));
        const deltas = state.outputTemps.map((temperature, index) => {
          const previousTemperature = previousState.outputTemps[index];
          const delta =
            previousTemperature === undefined
              ? Number.POSITIVE_INFINITY
              : temperature - previousTemperature;
          if (
            Number.isFinite(delta) &&
            delta !== 0 &&
            (previousDeltas.get(node.id)?.[index] ?? 0) * delta < 0
          ) {
            isOscillating = true;
          }
          return delta;
        });
        currentDeltas.set(node.id, deltas);

        const previousOutputTemps = nodeOutputTemps[node.id] ?? [];
        const nextOutputTemps =
          previousOutputTemps.length === state.outputTemps.length
            ? state.outputTemps.map(
                (temperature, index) =>
                  previousOutputTemps[index] + damping * (temperature - previousOutputTemps[index]),
              )
            : state.outputTemps;
        inputTemps[node.id] = state.inputTemps;
        nodeOutputTemps[node.id] = nextOutputTemps;
      }

      if (reason === 'non-finite') break;

      if (residual <= TEMPERATURE_CONVERGENCE_TOLERANCE) {
        loopConverged = true;
        break;
      }

      const oscillatingWithoutProgress = isOscillating && residual > previousResidual * 0.9;
      if (oscillatingWithoutProgress) {
        damping = clamp(damping * 0.5, MIN_TEMPERATURE_DAMPING, MAX_TEMPERATURE_DAMPING);
        oscillationStreak += 1;
        stableProgressStreak = 0;
        residualGrowthStreak = 0;
      } else {
        oscillationStreak = 0;
        const sustainedGrowth =
          Number.isFinite(previousResidual) &&
          residual > previousResidual * 1.005 &&
          !isOscillating;
        residualGrowthStreak = sustainedGrowth ? residualGrowthStreak + 1 : 0;
        stableProgressStreak =
          Number.isFinite(previousResidual) && residual < previousResidual * 0.9
            ? stableProgressStreak + 1
            : 0;
        if (residualGrowthStreak >= 3) {
          damping = Math.min(MAX_TEMPERATURE_DAMPING, damping * 2);
          residualGrowthStreak = 0;
          stableProgressStreak = 0;
        } else if (stableProgressStreak >= 2) {
          damping = Math.min(MAX_TEMPERATURE_DAMPING, damping * 1.25);
          stableProgressStreak = 0;
        }
      }

      if (
        oscillatingWithoutProgress &&
        damping === MIN_TEMPERATURE_DAMPING &&
        oscillationStreak >= 8
      ) {
        reason = 'oscillation';
        break;
      }

      previousDeltas = currentDeltas;
      previousResidual = residual;
    }

    const inputLimitViolations = loopConverged
      ? getTemperatureInputLimitViolations(componentNodes, inputTemps, globalSettings)
      : [];
    if (inputLimitViolations.length > 0) {
      temperatureInputLimitViolations.push(...inputLimitViolations);
      loopConverged = false;
      reason = 'input-temperature-cap-exceeded';
    }
    if (!loopConverged && !reason) reason = 'iteration-limit';
    iterationsRun = Math.max(iterationsRun, loopIterations);
    const componentNodeSet = new Set(component.nodeIds);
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
      damping,
      converged: loopConverged,
      ...(reason ? { reason } : {}),
    });
  }

  const edgeTemps = createDictionary<number>();
  for (const edge of edges) {
    edgeTemps[edge.id] = getEdgeTemperature(edge, nodeOutputTemps);
  }

  const settingsOverrides = createDictionary<Record<string, unknown>>();
  for (const node of nodes) {
    const specialRecipe = getSpecialRecipe(node.data.recipeId, node.data.gameVersion);
    if (!specialRecipe?.inputTemperatureSettings) continue;

    const nodeOverrides = createDictionary<unknown>();
    let hasOverride = false;
    for (const [inputIndexString, settingKey] of Object.entries(
      specialRecipe.inputTemperatureSettings,
    )) {
      const inputIndex = Number(inputIndexString);
      const handleId = buildHandleId(node.id, 'input', inputIndex);
      const temperature = inputTemps[node.id]?.[inputIndex];
      if (connectedTargetHandles.has(handleId) && temperature !== undefined) {
        nodeOverrides[settingKey] = temperature;
        hasOverride = true;
      }
    }
    if (hasOverride) settingsOverrides[node.id] = nodeOverrides;
  }

  return {
    edgeTemps,
    inputTemps,
    settingsOverrides,
    iterationsRun,
    converged: allStatesFinite && loops.every((loop) => loop.converged),
    loops,
    temperatureInputLimitViolations,
  };
}
