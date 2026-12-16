import { create } from 'zustand';
import type { FlowResults, NodeFlowResult, TemperatureDiagnostics } from '../types/solver';
import type { Recipe } from '../types/data';

interface FlowResultState {
  results: FlowResults;
  edgeFlows: Record<string, number>;
  edgeTemps: Record<string, number>;
  inputTemps: Record<string, Record<number, number>>;
  resolvedProducts: Record<string, string>;
  nodeRecipes: Record<string, Recipe>;
  graphVersion: number;
  dataDbVersion: number;
  temperatureDiagnostics: TemperatureDiagnostics | null;
  setResults: (
    results: FlowResults,
    edgeFlows: Record<string, number>,
    edgeTemps: Record<string, number>,
    inputTemps: Record<string, Record<number, number>>,
    resolvedProducts: Record<string, string>,
    nodeRecipes: Record<string, Recipe>,
    graphVersion: number,
    dataDbVersion: number,
    temperatureDiagnostics: TemperatureDiagnostics,
  ) => void;
}

function areFlowResultsEqual(a: NodeFlowResult, b: NodeFlowResult): boolean {
  if (a.inputFlows.length !== b.inputFlows.length) return false;
  if (a.outputFlows.length !== b.outputFlows.length) return false;

  for (let i = 0; i < a.inputFlows.length; i++) {
    const fA = a.inputFlows[i];
    const fB = b.inputFlows[i];
    if (
      fA.rate !== fB.rate ||
      fA.connected !== fB.connected ||
      fA.deficit !== fB.deficit ||
      fA.excess !== fB.excess ||
      fA.hasDeficiency !== fB.hasDeficiency ||
      fA.hasExcess !== fB.hasExcess
    ) {
      return false;
    }
  }

  for (let i = 0; i < a.outputFlows.length; i++) {
    const fA = a.outputFlows[i];
    const fB = b.outputFlows[i];
    if (
      fA.rate !== fB.rate ||
      fA.connected !== fB.connected ||
      fA.deficit !== fB.deficit ||
      fA.excess !== fB.excess ||
      fA.hasDeficiency !== fB.hasDeficiency ||
      fA.hasExcess !== fB.hasExcess
    ) {
      return false;
    }
  }

  return true;
}

function areRecordsEqual(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    if (a[key] !== b[key]) return false;
  }
  return true;
}

function areInputTempsEqual(
  a: Record<string, Record<number, number>>,
  b: Record<string, Record<number, number>>,
): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    const subA = a[key];
    const subB = b[key];
    if (!subA || !subB) return false;
    const subKeysA = Object.keys(subA);
    const subKeysB = Object.keys(subB);
    if (subKeysA.length !== subKeysB.length) return false;
    for (let j = 0; j < subKeysA.length; j++) {
      const subKey = subKeysA[j];
      const idx = Number(subKey);
      if (subA[idx] !== subB[idx]) return false;
    }
  }
  return true;
}

function areTemperatureDiagnosticsEqual(
  a: TemperatureDiagnostics | null,
  b: TemperatureDiagnostics,
): boolean {
  if (!a) return false;
  return (
    a.converged === b.converged &&
    a.propagation.converged === b.propagation.converged &&
    a.propagation.iterationsRun === b.propagation.iterationsRun &&
    a.propagation.totalIterationsRun === b.propagation.totalIterationsRun &&
    a.propagation.passesRun === b.propagation.passesRun &&
    a.propagation.iterationLimit === b.propagation.iterationLimit &&
    a.propagation.limitReached === b.propagation.limitReached &&
    a.propagation.temperatureInputLimitViolations.length ===
      b.propagation.temperatureInputLimitViolations.length &&
    a.propagation.temperatureInputLimitViolations.every((input, index) => {
      const otherInput = b.propagation.temperatureInputLimitViolations[index];
      return (
        input.nodeId === otherInput?.nodeId &&
        input.inputIndex === otherInput?.inputIndex &&
        input.temperature === otherInput?.temperature &&
        input.min === otherInput?.min &&
        input.max === otherInput?.max
      );
    }) &&
    a.propagation.loops.length === b.propagation.loops.length &&
    a.propagation.loops.every((loop, index) => {
      const other = b.propagation.loops[index];
      return (
        loop.componentId === other?.componentId &&
        loop.converged === other.converged &&
        loop.iterationsRun === other.iterationsRun &&
        loop.residual === other.residual &&
        loop.damping === other.damping &&
        loop.reason === other.reason &&
        loop.nodeIds.length === other.nodeIds.length &&
        loop.nodeIds.every((nodeId, nodeIndex) => nodeId === other.nodeIds[nodeIndex]) &&
        loop.edgeIds.length === other.edgeIds.length &&
        loop.edgeIds.every((edgeId, edgeIndex) => edgeId === other.edgeIds[edgeIndex])
      );
    }) &&
    a.coupling.converged === b.coupling.converged &&
    a.coupling.passesRun === b.coupling.passesRun &&
    a.coupling.passLimit === b.coupling.passLimit &&
    a.coupling.limitReached === b.coupling.limitReached
  );
}

const useFlowResultStore = create<FlowResultState>((set, get) => ({
  results: new Map(),
  edgeFlows: {},
  edgeTemps: {},
  inputTemps: {},
  resolvedProducts: {},
  nodeRecipes: {},
  graphVersion: 0,
  dataDbVersion: 0,
  temperatureDiagnostics: null,
  setResults: (
    newResults,
    newEdgeFlows,
    newEdgeTemps,
    newInputTemps,
    newResolvedProducts,
    newNodeRecipes,
    newGraphVersion,
    newDataDbVersion,
    newTemperatureDiagnostics,
  ) => {
    const oldState = get();
    const oldResults = oldState.results;
    let hasChanged = oldResults.size !== newResults.size;
    const updatedResults = new Map<string, NodeFlowResult>();

    newResults.forEach((newVal, nodeId) => {
      const oldVal = oldResults.get(nodeId);
      if (oldVal && areFlowResultsEqual(oldVal, newVal)) {
        updatedResults.set(nodeId, oldVal);
      } else {
        updatedResults.set(nodeId, newVal);
        hasChanged = true;
      }
    });

    const edgeFlowsChanged = !areRecordsEqual(oldState.edgeFlows, newEdgeFlows);
    const edgeTempsChanged = !areRecordsEqual(oldState.edgeTemps, newEdgeTemps);
    const inputTempsChanged = !areInputTempsEqual(oldState.inputTemps, newInputTemps);
    const resolvedProductsChanged = !areRecordsEqual(
      oldState.resolvedProducts,
      newResolvedProducts,
    );
    const nodeRecipesChanged = !areRecordsEqual(oldState.nodeRecipes, newNodeRecipes);
    const graphVersionChanged = oldState.graphVersion !== newGraphVersion;
    const dataDbVersionChanged = oldState.dataDbVersion !== newDataDbVersion;
    const temperatureDiagnosticsChanged = !areTemperatureDiagnosticsEqual(
      oldState.temperatureDiagnostics,
      newTemperatureDiagnostics,
    );

    if (
      hasChanged ||
      edgeFlowsChanged ||
      edgeTempsChanged ||
      inputTempsChanged ||
      resolvedProductsChanged ||
      nodeRecipesChanged ||
      graphVersionChanged ||
      dataDbVersionChanged ||
      temperatureDiagnosticsChanged
    ) {
      set({
        results: updatedResults,
        edgeFlows: newEdgeFlows,
        edgeTemps: newEdgeTemps,
        inputTemps: newInputTemps,
        resolvedProducts: newResolvedProducts,
        nodeRecipes: newNodeRecipes,
        graphVersion: newGraphVersion,
        dataDbVersion: newDataDbVersion,
        temperatureDiagnostics: newTemperatureDiagnostics,
      });
    }
  },
}));

export { useFlowResultStore };
