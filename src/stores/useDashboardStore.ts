import { create } from 'zustand';
import { useFlowStore } from './useFlowStore';
import { useFlowResultStore } from './useFlowResultStore';
import { useUIStore } from './useUIStore';
import { useGlobalSettingsStore } from './useGlobalSettingsStore';
import { useDataStore } from './useDataStore';
import { getMachine, getProduct, getProductName, getProfitMultiplier } from '../data/lookup';
import { getSpecialRecipe } from '../data/registry';
import type { GameVersion } from '../data/gameVersions';
import { buildHandleId } from '../utils/idGenerator';
import { isRecipeNode } from '../types/nodes';
import { getRecipePowerTotals } from '../utils/recipePower';
import { getRecipeOptimizationMetrics } from '../utils/optimizationMetrics';
import { ceilMachineCount } from '../utils/precision';
import { isLinkedVariablePort } from '../utils/recipeComputation';
import {
  EMPTY_RESEARCH_INFRASTRUCTURE_STATS,
  getResearchStationEffectiveAmount,
  getOptimalSatelliteDishCount,
  type ResearchInfrastructureStats,
} from '../utils/researchInfrastructure';

export interface ProductDeficiencyGroup {
  productId: string;
  gameVersion: GameVersion;
  productName: string;
  totalRate: number;
  nodes: { nodeId: string; nodeName: string; rate: number }[];
}

export interface ProductExcessGroup {
  productId: string;
  gameVersion: GameVersion;
  productName: string;
  totalRate: number;
  allVoidable: boolean;
  nodes: { nodeId: string; nodeName: string; rate: number; voidable: boolean }[];
}

interface DashboardState {
  totalPowerUse: number;
  totalPowerOutput: number;
  mvUse: number;
  mvOutput: number;
  hvUse: number;
  hvOutput: number;
  totalModelCount: number;
  totalMachineCost: number;
  totalMachineSpace: number;
  netPollution: number;
  totalProfit: number;
  profitMultiplier: number;
  researchInfrastructure: ResearchInfrastructureStats;
  deficienciesMap: Map<string, ProductDeficiencyGroup>;
  excessesMap: Map<string, ProductExcessGroup>;
  recompute: () => void;
}

export const useDashboardStore = create<DashboardState>((set) => ({
  totalPowerUse: 0,
  totalPowerOutput: 0,
  mvUse: 0,
  mvOutput: 0,
  hvUse: 0,
  hvOutput: 0,
  totalModelCount: 0,
  totalMachineCost: 0,
  totalMachineSpace: 0,
  netPollution: 0,
  totalProfit: 0,
  profitMultiplier: 0,
  researchInfrastructure: EMPTY_RESEARCH_INFRASTRUCTURE_STATS,
  deficienciesMap: new Map(),
  excessesMap: new Map(),

  recompute: () => {
    const uiStore = useUIStore.getState();
    const isExtendedMinimized = uiStore.isExtendedMinimized;
    const rateMode = uiStore.rateMode;

    const flowStore = useFlowStore.getState();
    const nodes = flowStore.nodes.filter(isRecipeNode);
    const flowResultState = useFlowResultStore.getState();
    const isSolutionFresh =
      flowResultState.graphVersion === flowStore.graphVersion &&
      flowResultState.dataDbVersion === useDataStore.getState().dbVersion;
    if (!isSolutionFresh) return;
    const resolvedProducts = flowResultState.resolvedProducts;
    const results = flowResultState.results;
    const globalSettings = useGlobalSettingsStore.getState().settings;

    let totalPowerUse = 0;
    let totalPowerOutput = 0;
    let mvUse = 0;
    let mvOutput = 0;
    let hvUse = 0;
    let hvOutput = 0;
    let totalModelCount = 0;
    let totalMachineCost = 0;
    let totalMachineSpace = 0;
    let netPollution = 0;
    let totalProfit = 0;
    const researchInfrastructure: ResearchInfrastructureStats = {
      ...EMPTY_RESEARCH_INFRASTRUCTURE_STATS,
    };

    const deficienciesMap = new Map<string, ProductDeficiencyGroup>();
    const excessesMap = new Map<string, ProductExcessGroup>();

    const rateModeFactor = rateMode === 'minute' ? 60 : rateMode === 'hour' ? 3600 : 1;
    nodes.forEach((node) => {
      const recipe = flowResultState.nodeRecipes[node.id];
      if (!recipe) return;

      const version = node.data.gameVersion ?? globalSettings.gameVersion;
      const sr = getSpecialRecipe(recipe.id, version);

      const machineCount = node.data.machineCount ?? 0;
      const roundedCount = ceilMachineCount(machineCount);
      const fractionalResearchCount = Math.max(0, machineCount);

      const machine = getMachine(recipe.machine_id, version);
      const machineName = machine?.name ?? 'Machine';

      const optimizationMetrics = getRecipeOptimizationMetrics(
        recipe,
        node.data.settings,
        globalSettings as unknown as Record<string, unknown>,
        node.id,
      );

      if (machine) {
        if (roundedCount > 0 && optimizationMetrics.hasInfiniteMachineCost) {
          totalMachineCost = Infinity;
        } else if (Number.isFinite(totalMachineCost)) {
          totalMachineCost +=
            optimizationMetrics.machineCostPerWholeMachine * roundedCount +
            optimizationMetrics.machineCostIndependentOfMachineCount;
        }
        totalMachineSpace +=
          optimizationMetrics.machineSpacePerWholeMachine * roundedCount +
          optimizationMetrics.machineSpaceIndependentOfMachineCount;

        if (machine.subcategory === 'Depot') {
          const nodeFlowResult = results.get(node.id);
          if (nodeFlowResult) {
            for (let i = 0; i < recipe.inputs.length; i++) {
              const inputEntry = recipe.inputs[i];
              const inputFlow = nodeFlowResult.inputFlows[i];
              if (inputEntry && inputFlow) {
                const ratePerSec = inputFlow.connected;
                const product = getProduct(inputEntry.product_id, version);
                if (product) {
                  const profitPerSec = ratePerSec * product.sell_price;
                  let scaledProfit = profitPerSec;
                  if (rateMode === 'minute') {
                    scaledProfit = profitPerSec * 60;
                  } else if (rateMode === 'hour') {
                    scaledProfit = profitPerSec * 3600;
                  }
                  totalProfit += scaledProfit;
                }
              }
            }
          }
        }
      }

      const powerTotals = getRecipePowerTotals(recipe, machineCount);
      totalPowerUse += powerTotals.use;
      totalPowerOutput += powerTotals.output;
      mvUse += powerTotals.mvUse;
      mvOutput += powerTotals.mvOutput;
      hvUse += powerTotals.hvUse;
      hvOutput += powerTotals.hvOutput;

      const pollutionMultiplier =
        recipe.pollutionIndependentOfMachineCount || sr?.pollutionIndependentOfMachineCount
          ? 1
          : machineCount;
      netPollution += recipe.pollution * pollutionMultiplier;

      totalModelCount +=
        optimizationMetrics.modelCountPerWholeMachine * roundedCount +
        optimizationMetrics.modelCountIndependentOfMachineCount;

      if (recipe.id === 'r_research_station1_01') {
        researchInfrastructure.researchStation1Count += fractionalResearchCount;
        researchInfrastructure.researchStation1CapCount += roundedCount;
      } else if (recipe.id === 'r_research_station2_01') {
        researchInfrastructure.researchStation2Count += fractionalResearchCount;
        researchInfrastructure.researchStation2CapCount += roundedCount;
        const productId =
          resolvedProducts[buildHandleId(node.id, 'input', 0)] ||
          recipe.inputs[0]?.product_id ||
          '';
        const product = getProduct(productId, version);
        researchInfrastructure.researchStation2ResearchValue +=
          (product?.rp_multiplier ?? 0) * fractionalResearchCount;
      } else if (recipe.id === 'r_research_station3_01') {
        const firstProductId =
          resolvedProducts[buildHandleId(node.id, 'input', 0)] ||
          recipe.inputs[0]?.product_id ||
          '';
        const secondProductId =
          resolvedProducts[buildHandleId(node.id, 'input', 1)] ||
          recipe.inputs[1]?.product_id ||
          '';
        const firstProduct = getProduct(firstProductId, version);
        const secondProduct = getProduct(secondProductId, version);
        const sameProduct = firstProductId !== '' && firstProductId === secondProductId;
        const researchValue =
          ((firstProduct?.rp_multiplier ?? 0) + (secondProduct?.rp_multiplier ?? 0)) *
          (sameProduct ? 0.7 : 1) *
          fractionalResearchCount;
        const hasStation4 = node.data.settings?.has_station_4 === 'Yes';
        const hasRs4Buff = hasStation4 && node.data.settings?.rs4_buff_active === 'Yes';
        if (hasStation4) {
          researchInfrastructure.researchStation3With4Count += fractionalResearchCount;
          researchInfrastructure.researchStation4EffectiveAmount +=
            getResearchStationEffectiveAmount(
              firstProduct?.sell_price ?? 0,
              secondProduct?.sell_price ?? 0,
              fractionalResearchCount,
              hasRs4Buff,
            );
          researchInfrastructure.researchStation4CapEffectiveAmount +=
            getResearchStationEffectiveAmount(
              firstProduct?.sell_price ?? 0,
              secondProduct?.sell_price ?? 0,
              roundedCount,
              hasRs4Buff,
            );
          researchInfrastructure.researchStation4ResearchValue += researchValue;
          researchInfrastructure.researchStation4RawCount += fractionalResearchCount;
        } else {
          researchInfrastructure.researchStation3Count += fractionalResearchCount;
          researchInfrastructure.researchStation3EffectiveAmount +=
            getResearchStationEffectiveAmount(
              firstProduct?.sell_price ?? 0,
              secondProduct?.sell_price ?? 0,
              fractionalResearchCount,
            );
          researchInfrastructure.researchStation3CapEffectiveAmount +=
            getResearchStationEffectiveAmount(
              firstProduct?.sell_price ?? 0,
              secondProduct?.sell_price ?? 0,
              roundedCount,
            );
          researchInfrastructure.researchStation3ResearchValue += researchValue;
        }
      } else if (recipe.id === 'r_satellite_dish_controller_01') {
        researchInfrastructure.satelliteDishControllerCount += fractionalResearchCount;
        const fluid = getProduct(recipe.inputs[0]?.product_id ?? '', version);
        researchInfrastructure.satelliteDishResearchPoints +=
          (fluid?.rp_multiplier ?? 0) * fractionalResearchCount;
      } else if (recipe.id === 'r_satellite_dish_01') {
        researchInfrastructure.satelliteDishCount += fractionalResearchCount;
      }

      if (!isExtendedMinimized) {
        const nodeFlowResult = results.get(node.id);
        if (!nodeFlowResult) return;

        for (let i = 0; i < recipe.inputs.length; i++) {
          const inputEntry = recipe.inputs[i];
          if (inputEntry?.variable && !isLinkedVariablePort(recipe, 'input', i)) continue;
          const inputFlow = nodeFlowResult.inputFlows[i];
          if (inputFlow && inputFlow.hasDeficiency) {
            const rawProductId = inputEntry?.product_id;
            if (!rawProductId) continue;
            const handleId = buildHandleId(node.id, 'input', i);
            const productId = resolvedProducts[handleId] || inputEntry.product_id;
            if (!productId) continue;
            const defRate = inputFlow.deficit * rateModeFactor;
            const key = `${version}\u0000${productId}`;
            let group = deficienciesMap.get(key);
            if (!group) {
              group = {
                productId,
                gameVersion: version,
                productName: getProductName(productId, version),
                totalRate: 0,
                nodes: [],
              };
              deficienciesMap.set(key, group);
            }
            group.totalRate += defRate;
            group.nodes.push({
              nodeId: node.id,
              nodeName: machineName,
              rate: defRate,
            });
          }
        }

        for (let i = 0; i < recipe.outputs.length; i++) {
          const outDef = recipe.outputs[i];
          if (outDef?.variable && !isLinkedVariablePort(recipe, 'output', i)) continue;
          const outputFlow = nodeFlowResult.outputFlows[i];
          if (outputFlow && outputFlow.hasExcess) {
            if (!outDef) continue;
            const handleId = buildHandleId(node.id, 'output', i);
            const productId = resolvedProducts[handleId] || outDef.product_id;
            if (!productId) continue;
            const excRate = outputFlow.excess * rateModeFactor;
            const key = `${version}\u0000${productId}`;
            let group = excessesMap.get(key);
            if (!group) {
              group = {
                productId,
                gameVersion: version,
                productName: getProductName(productId, version),
                totalRate: 0,
                allVoidable: true,
                nodes: [],
              };
              excessesMap.set(key, group);
            }
            group.totalRate += excRate;
            const isVoidable = !!outDef.voidable;
            if (!isVoidable) {
              group.allVoidable = false;
            }
            group.nodes.push({
              nodeId: node.id,
              nodeName: machineName,
              rate: excRate,
              voidable: isVoidable,
            });
          }
        }
      }
    });

    const difficulty = globalSettings.difficulty || 'normal';
    const x = globalSettings.global_pollution;

    const y = getProfitMultiplier(x, difficulty, globalSettings.gameVersion);

    const finalProfit = totalProfit * (1 + y / 100);
    researchInfrastructure.optimalSatelliteDishCount = getOptimalSatelliteDishCount(
      researchInfrastructure.satelliteDishControllerCount,
      researchInfrastructure.satelliteDishResearchPoints,
    );

    set({
      totalPowerUse,
      totalPowerOutput,
      mvUse,
      mvOutput,
      hvUse,
      hvOutput,
      totalModelCount,
      totalMachineCost,
      totalMachineSpace,
      netPollution,
      totalProfit: finalProfit,
      profitMultiplier: y,
      researchInfrastructure,
      deficienciesMap,
      excessesMap,
    });
  },
}));

export function initDashboardStore(): () => void {
  const unsubSolution = useFlowStore.subscribe(
    (s) => s.solutionVersion,
    () => {
      useDashboardStore.getState().recompute();
    },
  );
  const unsubGraph = useFlowStore.subscribe(
    (s) => s.graphVersion,
    () => {
      useDashboardStore.getState().recompute();
    },
  );

  let lastRateMode = useUIStore.getState().rateMode;
  let lastIsStatsMinimized = useUIStore.getState().isStatsMinimized;
  let lastIsExtendedMinimized = useUIStore.getState().isExtendedMinimized;

  const unsubUI = useUIStore.subscribe((state) => {
    if (
      state.rateMode !== lastRateMode ||
      state.isStatsMinimized !== lastIsStatsMinimized ||
      state.isExtendedMinimized !== lastIsExtendedMinimized
    ) {
      lastRateMode = state.rateMode;
      lastIsStatsMinimized = state.isStatsMinimized;
      lastIsExtendedMinimized = state.isExtendedMinimized;
      useDashboardStore.getState().recompute();
    }
  });

  let lastGlobalSettings = useGlobalSettingsStore.getState().settings;
  const unsubGlobalSettings = useGlobalSettingsStore.subscribe((state) => {
    if (state.settings !== lastGlobalSettings) {
      lastGlobalSettings = state.settings;
      useDashboardStore.getState().recompute();
    }
  });

  useDashboardStore.getState().recompute();

  return () => {
    unsubSolution();
    unsubGraph();
    unsubUI();
    unsubGlobalSettings();
  };
}

useDashboardStore.getState().recompute();
