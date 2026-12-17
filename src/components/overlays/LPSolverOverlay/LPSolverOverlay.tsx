import { useState, useEffect, useEffectEvent, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useUIStore } from '../../../stores/useUIStore';
import { useFlowStore } from '../../../stores/useFlowStore';
import { useGlobalSettingsStore } from '../../../stores/useGlobalSettingsStore';
import { useFlowResultStore } from '../../../stores/useFlowResultStore';
import { useDataStore } from '../../../stores/useDataStore';
import {
  canPerformTutorialAction,
  completeTutorialAction,
  isTutorialActive,
} from '../../../stores/useTutorialStore';
import {
  buildRatioOptimizerPayload,
  solveRatiosWithTemperatureResolution,
  cancelRatioOptimizer,
  type RatioOptimizerNode,
  type RatioFailureDiagnostics,
  type RatioSolverProgress,
} from '../../../solver/ratioOptimizer';
import {
  createEmptyTemperatureDiagnostics,
  solveFlowPipeline,
} from '../../../solver/solverPipeline';
import {
  cancelAutocomplete,
  solveAutocomplete,
  type AutocompletePlan,
} from '../../../solver/autocomplete';
import { getMachine, getProductName, resolveActiveRecipe } from '../../../data/lookup';
import { LEGACY_GAME_VERSION } from '../../../data/gameVersions';
import { INDUS_LOGO_SRC } from '../../../data/productIcons';
import {
  formatCurrency,
  formatMachineCount,
  formatMachineCountChange,
  formatMachineSpace,
  formatPollution,
  formatPower,
} from '../../../utils/unitFormatting';
import { ceilMachineCount, hasMeaningfulMachineCountDifference } from '../../../utils/precision';
import { isRecipeNode } from '../../../types/nodes';
import { constrainMachineCount } from '../../../utils/machineCountConstraint';
import { addProductVersionLabel } from '../../../utils/productVersionLabel';
import styles from './LPSolverOverlay.module.css';
import { ALL_TIPS } from '../HelpOverlay/tips';
import { OptimizationConfigurePanel } from './OptimizationConfigurePanel';
import {
  DEFAULT_OPTIMIZATION_CONFIGURATION,
  type OptimizationConfiguration,
} from '../../../solver/optimizationConfig';

interface NodeChange {
  id: string;
  recipeName: string;
  machineName: string;
  currentCount: number;
  proposedCount: number;
  isNew?: boolean;
}

interface ObjectiveSummary {
  powerUse: number;
  pollution: number;
  machineCost: number;
  machineSpace: number;
  modelCount: number;
}

interface ObjectiveSummaryComparison {
  current: ObjectiveSummary;
  proposed: ObjectiveSummary;
}

function summarizeObjectives(
  nodes: RatioOptimizerNode[],
  machineCounts: Record<string, number>,
  connections: { id: string; targetNodeId: string; targetInputIndex: number }[] = [],
  connectionFlows: Record<string, number> = {},
): ObjectiveSummary {
  const summary: ObjectiveSummary = {
    powerUse: 0,
    pollution: 0,
    machineCost: 0,
    machineSpace: 0,
    modelCount: 0,
  };

  for (const node of nodes) {
    const machineCount = machineCounts[node.id] ?? node.currentMachineCount;
    const wholeMachineCount = ceilMachineCount(machineCount);
    summary.powerUse += node.powerUse * machineCount;
    summary.pollution += Math.max(0, node.pollution) * machineCount;
    for (let inputIndex = 0; inputIndex < node.inputs.length; inputIndex += 1) {
      const pollutionPerFlow = node.inputs[inputIndex].pollutionPerFlow;
      if (!Number.isFinite(pollutionPerFlow) || pollutionPerFlow <= 0) continue;
      for (const connection of connections) {
        if (connection.targetNodeId !== node.id || connection.targetInputIndex !== inputIndex) {
          continue;
        }
        summary.pollution += pollutionPerFlow * (connectionFlows[connection.id] ?? 0);
      }
    }
    summary.machineSpace +=
      node.machineSpace * wholeMachineCount + node.machineSpaceIndependentOfMachineCount;
    summary.modelCount +=
      node.modelCount * wholeMachineCount + node.modelCountIndependentOfMachineCount;
    if (wholeMachineCount > 0 && node.hasInfiniteMachineCost) {
      summary.machineCost = Infinity;
    } else if (Number.isFinite(summary.machineCost)) {
      summary.machineCost +=
        node.machineCost * wholeMachineCount + node.machineCostIndependentOfMachineCount;
    }
  }

  return summary;
}

function isAutocompleteConfiguration(configuration: OptimizationConfiguration): boolean {
  return configuration.mode === 'autocomplete';
}

export function LPSolverOverlay() {
  const isLPSolverOpen = useUIStore((s) => s.isLPSolverOpen);
  const setIsLPSolverOpen = useUIStore((s) => s.setIsLPSolverOpen);
  const currentGameVersion = useGlobalSettingsStore((s) => s.settings.gameVersion);
  const nodesMap = useFlowStore((s) => s.nodesMap);

  const [solverState, setSolverState] = useState<'configure' | 'solving' | 'results' | 'failed'>(
    'configure',
  );
  const [elapsedMs, setElapsedMs] = useState(0);
  const [shuffledTips, setShuffledTips] = useState<string[]>([]);
  const [tipIndex, setTipIndex] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [autocompleteDebugReport, setAutocompleteDebugReport] = useState<string | null>(null);
  const [roundedCountRefinementWarning, setRoundedCountRefinementWarning] = useState<string | null>(
    null,
  );
  const [failureDiagnostics, setFailureDiagnostics] = useState<RatioFailureDiagnostics | null>(
    null,
  );
  const [solverProgress, setSolverProgress] = useState<RatioSolverProgress | null>(null);
  const [changes, setChanges] = useState<NodeChange[]>([]);
  const [proposedMachineCounts, setProposedMachineCounts] = useState<Record<string, number>>({});
  const [autocompletePlan, setAutocompletePlan] = useState<AutocompletePlan | null>(null);
  const [resultMode, setResultMode] = useState<OptimizationConfiguration['mode']>('ratios');
  const [resultMachineCountBasis, setResultMachineCountBasis] =
    useState<OptimizationConfiguration['machineCountBasis']>('whole');

  const formatDiagnosticProduct = (nodeId: string, productId: string) => {
    const node = nodesMap.get(nodeId);
    const productVersion = isRecipeNode(node)
      ? (node.data.gameVersion ?? LEGACY_GAME_VERSION)
      : LEGACY_GAME_VERSION;
    return addProductVersionLabel(
      getProductName(productId, productVersion),
      productVersion,
      currentGameVersion,
    );
  };

  const [objectiveSummary, setObjectiveSummary] = useState<ObjectiveSummaryComparison | null>(null);

  const sessionRef = useRef<{ promise: Promise<unknown> } | null>(null);
  const activeModeRef = useRef<OptimizationConfiguration['mode']>('ratios');
  const startTimeRef = useRef(0);
  const runTokenRef = useRef(0);

  useEffect(() => {
    if (!isLPSolverOpen) return;
    const token = ++runTokenRef.current;
    Promise.resolve().then(() => {
      if (runTokenRef.current !== token) return;
      setSolverState('configure');
      setElapsedMs(0);
      setTipIndex(0);
      setErrorMsg('');
      setAutocompleteDebugReport(null);
      setRoundedCountRefinementWarning(null);
      setFailureDiagnostics(null);
      setSolverProgress(null);
      setChanges([]);
      setProposedMachineCounts({});
      setAutocompletePlan(null);
      setResultMode('ratios');
      setObjectiveSummary(null);
    });

    return () => {
      const latestToken = runTokenRef.current;
      runTokenRef.current = latestToken + 1;
      if (sessionRef.current) {
        if (activeModeRef.current === 'autocomplete') cancelAutocomplete();
        else cancelRatioOptimizer();
        sessionRef.current = null;
      }
    };
  }, [isLPSolverOpen]);

  useEffect(() => {
    if (!isLPSolverOpen || solverState !== 'solving') return;
    const timerInterval = setInterval(() => {
      setElapsedMs(Math.floor(performance.now() - startTimeRef.current));
    }, 50);
    const tipsInterval = setInterval(() => {
      setTipIndex((prev) => (prev + 1) % ALL_TIPS.length);
    }, 5000);

    return () => {
      clearInterval(timerInterval);
      clearInterval(tipsInterval);
    };
  }, [isLPSolverOpen, solverState]);

  const handleStartOptimization = (configuration: OptimizationConfiguration) => {
    if (isAutocompleteConfiguration(configuration)) return;

    const runToken = ++runTokenRef.current;
    const tipsCopy = [...ALL_TIPS];
    for (let i = tipsCopy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [tipsCopy[i], tipsCopy[j]] = [tipsCopy[j], tipsCopy[i]];
    }
    setShuffledTips(tipsCopy);
    setTipIndex(0);
    setElapsedMs(0);
    setSolverProgress(null);
    setErrorMsg('');
    setAutocompleteDebugReport(null);
    setRoundedCountRefinementWarning(null);
    setFailureDiagnostics(null);
    setAutocompletePlan(null);
    setResultMode(configuration.mode);
    setResultMachineCountBasis(configuration.machineCountBasis);
    setSolverState('solving');
    activeModeRef.current = configuration.mode;
    startTimeRef.current = performance.now();

    const { nodes: canvasNodes, edges } = useFlowStore.getState();
    const nodes = canvasNodes.filter(isRecipeNode);
    const recipeNodeIds = new Set(nodes.map((node) => node.id));
    const recipeEdges = edges.filter(
      (edge) => recipeNodeIds.has(edge.source) && recipeNodeIds.has(edge.target),
    );
    const globalSettings = useGlobalSettingsStore.getState().settings as unknown as Record<
      string,
      unknown
    >;
    const flowResultState = useFlowResultStore.getState();
    const isFlowSnapshotCurrent =
      flowResultState.graphVersion === useFlowStore.getState().graphVersion &&
      flowResultState.dataDbVersion === useDataStore.getState().dbVersion &&
      flowResultState.temperatureDiagnostics !== null;
    const initialFlowSnapshot: ReturnType<typeof solveFlowPipeline> = isFlowSnapshotCurrent
      ? {
          results: new Map(),
          edgeFlows: flowResultState.edgeFlows,
          edgeTemps: flowResultState.edgeTemps,
          inputTemps: flowResultState.inputTemps,
          resolvedProducts: flowResultState.resolvedProducts,
          nodeRecipes: flowResultState.nodeRecipes,
          temperatureDiagnostics:
            flowResultState.temperatureDiagnostics ?? createEmptyTemperatureDiagnostics(),
        }
      : solveFlowPipeline(nodes, recipeEdges, globalSettings);
    const optimizerPayload = buildRatioOptimizerPayload(nodes, recipeEdges, {
      modelSnapshot: {
        nodeRecipes: initialFlowSnapshot.nodeRecipes,
        resolvedProducts: initialFlowSnapshot.resolvedProducts,
      },
    });
    const currentConnectionFlows = Object.fromEntries(
      optimizerPayload.connections.map((connection) => [
        connection.id,
        initialFlowSnapshot.edgeFlows[connection.id] ?? 0,
      ]),
    );
    if (configuration.mode === 'autocomplete') {
      const session = solveAutocomplete(canvasNodes, edges, {
        configuration,
        onProgress: (progress) => {
          if (runTokenRef.current !== runToken) return;
          setSolverProgress(progress);
        },
      });
      sessionRef.current = session;

      session.promise
        .then((res) => {
          if (runTokenRef.current !== runToken) return;
          setElapsedMs(Math.floor(performance.now() - startTimeRef.current));
          if (res.telemetry) {
            console.info('[Autocomplete Overlay] Solver telemetry:', res.telemetry);
          }
          if (
            !res.feasible ||
            res.debugTrace ||
            res.roundedCountRefinementApplied ||
            res.roundedCountRefinementWarning
          ) {
            setAutocompleteDebugReport(
              JSON.stringify(
                {
                  generatedAt: new Date().toISOString(),
                  error: res.error,
                  optimizationConfiguration: configuration,
                  globalSettings: useGlobalSettingsStore.getState().settings,
                  inputGraph: {
                    nodes: canvasNodes.filter(isRecipeNode).map((node) => ({
                      id: node.id,
                      recipeId: node.data.recipeId,
                      machineCount: node.data.machineCount,
                      isTarget: node.data.isTarget,
                      settings: node.data.settings,
                    })),
                    edges: recipeEdges.map((edge) => ({
                      id: edge.id,
                      source: edge.source,
                      sourceHandle: edge.sourceHandle,
                      target: edge.target,
                      targetHandle: edge.targetHandle,
                    })),
                  },
                  solverTelemetry: res.telemetry,
                  roundedCountRefinementApplied: res.roundedCountRefinementApplied,
                  roundedCountRefinementWarning: res.roundedCountRefinementWarning,
                  failureDiagnostics: res.diagnostics,
                  verificationDeficits: res.verificationDeficits,
                  coupledRecipePasses: res.debugTrace,
                  coupledStateCycle: res.debugCycle,
                  cycleRecoveryAttempts: res.cycleRecoveryAttempts,
                },
                null,
                2,
              ),
            );
          } else {
            setAutocompleteDebugReport(null);
          }
          if (!res.feasible || !res.plan) {
            setErrorMsg(res.error || 'Autocomplete could not build a feasible production graph.');
            setFailureDiagnostics(res.diagnostics ?? null);
            setSolverState('failed');
            return;
          }
          setResultMachineCountBasis(
            res.roundedCountRefinementApplied ? 'whole' : configuration.machineCountBasis,
          );
          setRoundedCountRefinementWarning(res.roundedCountRefinementWarning ?? null);
          if (res.plan.warnings.length > 0) {
            console.warn('[Autocomplete Overlay] Candidate warnings:', res.plan.warnings);
          }

          const planNodeMap = new Map(
            res.plan.nodes.filter(isRecipeNode).map((node) => [node.id, node]),
          );
          const nodeChanges: NodeChange[] = [];
          for (const node of nodes) {
            const proposedNode = planNodeMap.get(node.id);
            if (!proposedNode) continue;
            const currentCount = node.data.machineCount ?? 0;
            const proposedCount = proposedNode.data.machineCount ?? 0;
            if (!hasMeaningfulMachineCountDifference(currentCount, proposedCount)) continue;
            const recipe = resolveActiveRecipe(
              proposedNode.data.recipeId,
              proposedNode.data.settings,
              proposedNode.id,
              undefined,
              { gameVersion: proposedNode.data.gameVersion },
            );
            if (!recipe) continue;
            nodeChanges.push({
              id: node.id,
              recipeName: recipe.name,
              machineName:
                getMachine(recipe.machine_id, proposedNode.data.gameVersion)?.name ??
                recipe.machine_id,
              currentCount,
              proposedCount,
            });
          }
          for (const nodeId of res.plan.addedNodeIds) {
            const node = planNodeMap.get(nodeId);
            if (!node) continue;
            const recipe = resolveActiveRecipe(
              node.data.recipeId,
              node.data.settings,
              node.id,
              undefined,
              {
                gameVersion: node.data.gameVersion,
              },
            );
            if (!recipe) continue;
            nodeChanges.push({
              id: node.id,
              recipeName: recipe.name,
              machineName:
                getMachine(recipe.machine_id, node.data.gameVersion)?.name ?? recipe.machine_id,
              currentCount: 0,
              proposedCount: node.data.machineCount ?? 0,
              isNew: true,
            });
          }

          setFailureDiagnostics(null);
          setChanges(nodeChanges);
          setProposedMachineCounts({});
          setAutocompletePlan(res.plan);
          setObjectiveSummary({
            current: summarizeObjectives(
              optimizerPayload.nodes,
              {},
              optimizerPayload.connections,
              currentConnectionFlows,
            ),
            proposed: summarizeObjectives(
              res.plan.objectiveNodes,
              res.plan.machineCounts,
              res.plan.objectiveConnections,
              res.plan.objectiveConnectionFlows,
            ),
          });
          setSolverState('results');
          completeTutorialAction({ type: 'solver-results' });
        })
        .catch((err: unknown) => {
          if (runTokenRef.current !== runToken) return;
          setElapsedMs(Math.floor(performance.now() - startTimeRef.current));
          console.error('[Autocomplete Overlay] Execution rejected:', err);
          const error = err instanceof Error ? err.message : String(err);
          setErrorMsg(error);
          setAutocompleteDebugReport(
            JSON.stringify(
              {
                generatedAt: new Date().toISOString(),
                error,
                optimizationConfiguration: configuration,
                globalSettings: useGlobalSettingsStore.getState().settings,
                inputGraph: {
                  nodes: canvasNodes.filter(isRecipeNode).map((node) => ({
                    id: node.id,
                    recipeId: node.data.recipeId,
                    machineCount: node.data.machineCount,
                    isTarget: node.data.isTarget,
                    settings: node.data.settings,
                  })),
                  edges: recipeEdges.map((edge) => ({
                    id: edge.id,
                    source: edge.source,
                    sourceHandle: edge.sourceHandle,
                    target: edge.target,
                    targetHandle: edge.targetHandle,
                  })),
                },
                exception: err instanceof Error ? err.stack : undefined,
              },
              null,
              2,
            ),
          );
          setFailureDiagnostics(null);
          setSolverState('failed');
        })
        .finally(() => {
          if (runTokenRef.current !== runToken) return;
          setElapsedMs(Math.floor(performance.now() - startTimeRef.current));
          sessionRef.current = null;
        });
      return;
    }

    const session = solveRatiosWithTemperatureResolution(
      nodes,
      recipeEdges,
      {
        optimizationConfiguration: configuration,
        objectiveWeights: {
          powerUse: configuration.metrics.powerUse.enabled
            ? configuration.metrics.powerUse.weight
            : 0,
          pollution: configuration.metrics.pollution.enabled
            ? configuration.metrics.pollution.weight
            : 0,
          machineCost: configuration.metrics.machineCost.enabled
            ? configuration.metrics.machineCost.weight
            : 0,
          modelCount: configuration.metrics.modelCount.enabled
            ? configuration.metrics.modelCount.weight
            : 0,
        },
        onProgress: (progress) => {
          if (runTokenRef.current !== runToken) return;
          setSolverProgress(progress);
        },
      },
      initialFlowSnapshot,
    );
    sessionRef.current = session;

    session.promise
      .then((res) => {
        if (runTokenRef.current !== runToken) return;
        setElapsedMs(Math.floor(performance.now() - startTimeRef.current));
        if (res.telemetry) {
          console.info('[Ratio Optimizer Overlay] Solver telemetry:', res.telemetry);
        }
        if (!res.feasible || !res.machineCounts) {
          setErrorMsg(
            res.error || 'The model is infeasible with current target and connection constraints.',
          );
          setAutocompleteDebugReport(null);
          setFailureDiagnostics(res.diagnostics ?? null);
          setSolverState('failed');
          return;
        }
        setFailureDiagnostics(null);

        const nodeChanges: NodeChange[] = [];
        const machineCountsToApply: Record<string, number> = {};

        for (const node of nodes) {
          const recipe = resolveActiveRecipe(
            node.data.recipeId,
            node.data.settings,
            node.id,
            undefined,
            {
              gameVersion: node.data.gameVersion,
            },
          );
          if (!recipe) continue;

          const currentCount = node.data.machineCount ?? 0;
          const propCount = constrainMachineCount(node.data, res.machineCounts[node.id] ?? 0);

          if (hasMeaningfulMachineCountDifference(currentCount, propCount)) {
            const machine = getMachine(recipe.machine_id, node.data.gameVersion);
            nodeChanges.push({
              id: node.id,
              recipeName: recipe.name || 'Unknown',
              machineName: machine?.name || recipe.machine_id || 'Unknown',
              currentCount,
              proposedCount: propCount,
            });
            machineCountsToApply[node.id] = propCount;
          }
        }

        setChanges(nodeChanges);
        setProposedMachineCounts(machineCountsToApply);
        const effectiveMachineCounts = Object.fromEntries(
          nodes.map((node) => [
            node.id,
            machineCountsToApply[node.id] ?? node.data.machineCount ?? 0,
          ]),
        );
        setObjectiveSummary({
          current: summarizeObjectives(
            optimizerPayload.nodes,
            {},
            optimizerPayload.connections,
            currentConnectionFlows,
          ),
          proposed: summarizeObjectives(
            optimizerPayload.nodes,
            effectiveMachineCounts,
            optimizerPayload.connections,
            nodeChanges.length > 0 ? res.connectionFlows : currentConnectionFlows,
          ),
        });

        setSolverState('results');
        completeTutorialAction({ type: 'solver-results' });
      })
      .catch((err: unknown) => {
        if (runTokenRef.current !== runToken) return;
        setElapsedMs(Math.floor(performance.now() - startTimeRef.current));
        console.error('[Ratio Optimizer Overlay] Execution rejected:', err);
        setErrorMsg(err instanceof Error ? err.message : String(err));
        setAutocompleteDebugReport(null);
        setFailureDiagnostics(null);
        setSolverState('failed');
      })
      .finally(() => {
        if (runTokenRef.current !== runToken) return;
        setElapsedMs(Math.floor(performance.now() - startTimeRef.current));
        sessionRef.current = null;
      });
  };

  const startTutorialOptimization = useEffectEvent(() => {
    handleStartOptimization(structuredClone(DEFAULT_OPTIMIZATION_CONFIGURATION));
  });

  useEffect(() => {
    if (!isLPSolverOpen || solverState !== 'configure' || !isTutorialActive()) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) startTutorialOptimization();
    });
    return () => {
      cancelled = true;
    };
  }, [isLPSolverOpen, solverState]);

  if (!isLPSolverOpen) return null;

  const handleCancel = () => {
    if (isTutorialActive()) return;
    runTokenRef.current++;
    if (sessionRef.current) {
      if (activeModeRef.current === 'autocomplete') cancelAutocomplete();
      else cancelRatioOptimizer();
      sessionRef.current = null;
    }
    resetViewState();
    setIsLPSolverOpen(false);
  };

  const handleDownloadAutocompleteDebugReport = () => {
    if (!autocompleteDebugReport) return;

    const blob = new Blob([autocompleteDebugReport], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    link.href = url;
    link.download = `autocomplete-debug-${timestamp}.txt`;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const handleApply = () => {
    if (isTutorialActive() && !canPerformTutorialAction({ type: 'solver-apply' })) return;
    const flowStore = useFlowStore.getState();
    if (autocompletePlan) {
      flowStore.setNodesAndEdges(autocompletePlan.nodes, autocompletePlan.edges);
      resetViewState();
      setIsLPSolverOpen(false);
      completeTutorialAction({ type: 'solver-apply' });
      return;
    }
    flowStore.runTransaction(() => {
      Object.entries(proposedMachineCounts).forEach(([nodeId, count]) => {
        flowStore.updateNodeData(nodeId, { machineCount: count });
      });
    });
    resetViewState();
    setIsLPSolverOpen(false);
    completeTutorialAction({ type: 'solver-apply' });
  };

  const formatStopwatch = (ms: number): string => {
    const totalSec = Math.floor(ms / 1000);
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const hundredths = Math.floor((ms % 1000) / 10);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}.${pad(hundredths)}`;
  };

  const resetViewState = () => {
    setSolverState('configure');
    setElapsedMs(0);
    setTipIndex(0);
    setErrorMsg('');
    setAutocompleteDebugReport(null);
    setRoundedCountRefinementWarning(null);
    setFailureDiagnostics(null);
    setSolverProgress(null);
    setChanges([]);
    setProposedMachineCounts({});
    setAutocompletePlan(null);
    setResultMode('ratios');
    setObjectiveSummary(null);
  };

  const formatNodeLabel = (nodeId: string): string => {
    const node = useFlowStore.getState().nodes.find((candidate) => candidate.id === nodeId);
    if (!isRecipeNode(node)) return nodeId;
    const recipe = resolveActiveRecipe(node.data.recipeId, node.data.settings, node.id);
    const label = recipe?.name || 'Unknown';
    return label;
  };

  const formatDeficiencyHeadline = (diagnostics: RatioFailureDiagnostics): string => {
    const count = diagnostics.deficientInputs.length;
    const total = diagnostics.deficientInputs.reduce((sum, input) => sum + input.deficiency, 0);
    return `${count} connected ${count === 1 ? 'input is' : 'inputs are'} still missing ${total.toFixed(4)} units/sec.`;
  };

  const formatRate = (rate: number): string => {
    return `${rate.toFixed(4)} / sec`;
  };

  const formatSolverName = (solver: RatioSolverProgress['solver']): string => {
    if (resultMode === 'autocomplete') return 'Production builder (Experimental)';
    switch (solver) {
      case 'native':
        return 'Ratio optimizer';
      case 'mps':
        return 'Ratio optimizer';
      case 'unknown':
      default:
        return 'Preparing solver';
    }
  };

  const formatCauseLabel = (
    causeKind: RatioFailureDiagnostics['rootCauses'][number]['kind'],
  ): string => {
    switch (causeKind) {
      case 'feedback_loop':
        return 'Deficient feedback loop';
      case 'product_mismatch':
        return 'Connected product mismatch';
      case 'upstream_input_deficient':
        return 'Upstream producer is missing connected inputs';
      case 'upstream_not_producing':
        return 'Producer output is 0 under current recipe conditions';
      case 'upstream_output_limited':
        return 'Connected producer output is too small or fully allocated';
      case 'unknown':
      default:
        return 'Cause could not be isolated';
    }
  };

  const formatRootCauseRate = (cause: RatioFailureDiagnostics['rootCauses'][number]): string => {
    if (cause.kind === 'feedback_loop') {
      return `Loop shortage: ${formatRate(cause.deficiency)}`;
    }

    if (cause.outputIndex !== null) {
      if (cause.kind === 'upstream_not_producing') {
        return `Output ${cause.outputIndex + 1}: ${formatRate(cause.unitOutputRate)} per machine`;
      }
      return `Output ${cause.outputIndex + 1}: ${formatRate(cause.outputRate)} solved`;
    }

    return `Supplied: ${formatRate(cause.suppliedRate)}`;
  };

  const formatNodeList = (nodeIds: string[]): string => {
    return nodeIds.length > 0 ? nodeIds.map((id) => formatNodeLabel(id)).join(', ') : 'None';
  };

  const displayedSolverProgress: RatioSolverProgress = solverProgress ?? {
    phase: 'queued',
    message: 'Preparing ratio optimizer request.',
    solver: 'unknown',
    elapsedMs,
  };

  return createPortal(
    <div className={styles['solver-overlay']}>
      <div className={styles['solver-modal']} data-state={solverState} data-tutorial-solver="modal">
        {solverState === 'configure' && (
          <OptimizationConfigurePanel onClose={handleCancel} onStart={handleStartOptimization} />
        )}
        {solverState === 'solving' && (
          <div className={styles['solving-container']}>
            <div className={styles['spinner-wrapper']}>
              <img src={INDUS_LOGO_SRC} className={styles['logo-spinner']} alt="Spinner" />
            </div>
            <div className={styles['elapsed-timer']}>{formatStopwatch(elapsedMs)}</div>
            <div className={styles['solver-progress']}>
              <div className={styles['progress-phase']}>
                {formatSolverName(displayedSolverProgress.solver)}
              </div>
              <div className={styles['progress-message']}>{displayedSolverProgress.message}</div>
            </div>
            <div className={styles['tip-box']}>
              <div className={styles['tip-label']}>TIPS & HINTS</div>
              <p className={styles['tip-text']}>{shuffledTips[tipIndex] || ALL_TIPS[0]}</p>
            </div>
            <button className={styles['action-btn-danger']} onClick={handleCancel}>
              Cancel Computation
            </button>
          </div>
        )}

        {solverState === 'failed' && (
          <div className={styles['failed-container']}>
            <div className={styles['modal-header']}>
              <span className={styles['modal-title']}>Solver Error</span>
            </div>
            <div className={styles['error-content']}>
              <p className={styles['error-message']}>{errorMsg}</p>
              {failureDiagnostics && (
                <div className={styles['diagnostics-content']}>
                  <div className={styles['diagnostic-summary']}>
                    {formatDeficiencyHeadline(failureDiagnostics)}
                  </div>
                  {failureDiagnostics.rootCauses.length > 0 && (
                    <div className={styles['diagnostic-group']}>
                      <div className={styles['diagnostic-title']}>Root causes</div>
                      <div className={styles['deficiency-cards']}>
                        {failureDiagnostics.rootCauses.slice(0, 4).map((cause) => (
                          <div
                            className={styles['deficiency-card']}
                            key={[
                              cause.kind,
                              cause.nodeId,
                              cause.outputIndex ?? 'input',
                              cause.productId,
                            ].join('-')}
                          >
                            <div className={styles['deficiency-card-header']}>
                              <span className={styles['deficiency-node-name']}>
                                {formatNodeLabel(cause.nodeId)}
                              </span>
                              <span className={styles['deficiency-rate']}>
                                {formatRate(cause.deficiency)}
                              </span>
                            </div>
                            <div className={styles['deficiency-card-meta']}>
                              <span>Cause: {formatCauseLabel(cause.kind)}</span>
                              <span>
                                Product: {formatDiagnosticProduct(cause.nodeId, cause.productId)}
                              </span>
                              <span>{formatRootCauseRate(cause)}</span>
                              <span>
                                Blocks: {formatNodeLabel(cause.blockedInputNodeId)} input{' '}
                                {cause.blockedInputIndex + 1}
                              </span>
                              {cause.boundaryNodeIds.length > 0 && (
                                <span>Loop Boundary: {formatNodeList(cause.boundaryNodeIds)}</span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {failureDiagnostics.rootCauses.length === 0 &&
                    failureDiagnostics.likelyRootNodeIds.length > 0 && (
                      <div className={styles['diagnostic-group']}>
                        <div className={styles['diagnostic-title']}>Likely upstream causes</div>
                        <ul className={styles['diagnostic-list']}>
                          {failureDiagnostics.likelyRootNodeIds.slice(0, 4).map((nodeId) => (
                            <li key={`root-${nodeId}`}>{formatNodeLabel(nodeId)}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                </div>
              )}
            </div>
            <div className={styles['elapsed-summary']}>Elapsed: {formatStopwatch(elapsedMs)}</div>
            <div className={styles['modal-footer']}>
              {resultMode === 'autocomplete' && autocompleteDebugReport && (
                <button
                  className={styles['action-btn-neutral']}
                  onClick={handleDownloadAutocompleteDebugReport}
                >
                  Download debug trace (.txt)
                </button>
              )}
              <button className={styles['action-btn-neutral']} onClick={handleCancel}>
                Close
              </button>
            </div>
          </div>
        )}

        {solverState === 'results' && (
          <div className={styles['results-container']}>
            <div className={styles['modal-header']}>
              <span className={styles['modal-title']}>Solver Results</span>
            </div>

            <div className={styles['results-content']}>
              {roundedCountRefinementWarning && (
                <div className={styles['config-validation']}>
                  <span className={styles['validation-warning']}>
                    {roundedCountRefinementWarning}
                  </span>
                </div>
              )}
              {changes.length === 0 ? (
                <div className={styles['no-changes-msg']}>
                  {resultMode === 'autocomplete'
                    ? 'No recipes or machine-count changes are needed for the current targets.'
                    : 'No changes required. The current machine counts are already fully balanced!'}
                </div>
              ) : (
                <>
                  <div className={styles['changes-table-wrapper']}>
                    <table className={styles['changes-table']}>
                      <thead>
                        <tr>
                          <th>Recipe</th>
                          <th>Machine</th>
                          <th className={styles['align-right']}>Current</th>
                          <th className={styles['align-center']}></th>
                          <th className={styles['align-left']}>Proposed</th>
                        </tr>
                      </thead>
                      <tbody>
                        {changes.map((c) => (
                          <tr key={c.id}>
                            <td>{c.recipeName}</td>
                            <td className={styles['machine-name-cell']}>{c.machineName}</td>
                            <td className={styles['align-right']}>
                              {c.isNew
                                ? 'New'
                                : formatMachineCountChange(c.currentCount, c.proposedCount)}
                            </td>
                            <td className={styles['align-center']}>&rarr;</td>
                            <td className={styles['align-left']}>
                              {formatMachineCountChange(c.proposedCount, c.currentCount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              {objectiveSummary && (
                <div className={styles['metrics-summary']}>
                  {resultMachineCountBasis === 'continuous' && (
                    <p className={styles['continuous-result-note']}>
                      Cost, space, and model totals below use real rounded-up machines. The solver
                      optimized fractional estimates, so these totals may not be minimal.
                    </p>
                  )}
                  <div className={styles['metric-row']}>
                    <span>Power Use:</span>
                    <span>
                      {formatPower(objectiveSummary.current.powerUse)} &rarr;{' '}
                      {formatPower(objectiveSummary.proposed.powerUse)}
                    </span>
                  </div>
                  <div className={styles['metric-row']}>
                    <span>Produced Pollution:</span>
                    <span>
                      {formatPollution(objectiveSummary.current.pollution)} &rarr;{' '}
                      {formatPollution(objectiveSummary.proposed.pollution)}
                    </span>
                  </div>
                  <div className={styles['metric-row']}>
                    <span>Machine Cost:</span>
                    <span>
                      {formatCurrency(objectiveSummary.current.machineCost)} &rarr;{' '}
                      {formatCurrency(objectiveSummary.proposed.machineCost)}
                    </span>
                  </div>
                  <div className={styles['metric-row']}>
                    <span>Machine Space:</span>
                    <span>
                      {formatMachineSpace(objectiveSummary.current.machineSpace)} &rarr;{' '}
                      {formatMachineSpace(objectiveSummary.proposed.machineSpace)}
                    </span>
                  </div>
                  <div className={styles['metric-row']}>
                    <span>Machine Model Count:</span>
                    <span>
                      {formatMachineCount(objectiveSummary.current.modelCount)} &rarr;{' '}
                      {formatMachineCount(objectiveSummary.proposed.modelCount)}
                    </span>
                  </div>
                </div>
              )}
            </div>
            <div className={styles['elapsed-summary']}>Elapsed: {formatStopwatch(elapsedMs)}</div>

            <div className={styles['modal-footer']}>
              <button className={styles['action-btn-neutral']} onClick={handleCancel}>
                Discard Changes
              </button>
              {(changes.length > 0 || autocompletePlan !== null) && (
                <button className={styles['action-btn-primary']} onClick={handleApply}>
                  <span data-tutorial-solver="apply">
                    {resultMode === 'autocomplete' ? 'Apply Production Plan' : 'Apply Changes'}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
