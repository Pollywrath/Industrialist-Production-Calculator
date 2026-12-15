import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, beforeEach, test } from 'node:test';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import 'fake-indexeddb/auto';
import { createServer } from 'vite';

const fetchInNode = globalThis.fetch;
const publicScipUrl = pathToFileURL(join(process.cwd(), 'public')).href;
globalThis.window ??= {
  location: { origin: publicScipUrl },
  addEventListener() {},
  removeEventListener() {},
};
window.location.origin = publicScipUrl;
const optimizationStorage = new Map([
  [
    'industrialist_optimization_config_v4',
    JSON.stringify({
      version: 4,
      mode: 'autocomplete',
      modes: {
        ratios: {},
        autocomplete: {
          machineCountBasis: 'continuous',
          roundingBiasStrength: 'high',
          metrics: {
            machineCost: { enabled: true, weight: 2, tier: 2 },
            machineSpace: { enabled: true, weight: 1, tier: 1 },
          },
          metricOrder: ['machineCost', 'machineSpace'],
        },
      },
    }),
  ],
]);
globalThis.localStorage = {
  getItem: (key) => optimizationStorage.get(key) ?? null,
  setItem: (key, value) => optimizationStorage.set(key, String(value)),
  removeItem: (key) => optimizationStorage.delete(key),
};
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  if (url.protocol !== 'file:') return fetchInNode(input, init);
  const body = await readFile(fileURLToPath(url));
  const contentType = url.pathname.endsWith('.wasm')
    ? 'application/wasm'
    : 'application/octet-stream';
  return new Response(body, { headers: { 'content-type': contentType } });
};

const viteServer = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});

let activeLocalWorker;
const workerScope = {
  onmessage: null,
  postMessage(data) {
    const worker = activeLocalWorker;
    if (worker?.onmessage) queueMicrotask(() => worker.onmessage({ data }));
  },
};
globalThis.self = workerScope;
globalThis.Worker = class LocalRatioWorker {
  constructor() {
    this.onmessage = null;
    this.onerror = null;
    activeLocalWorker = this;
    this.ready = viteServer.ssrLoadModule('/src/solver/ratioOptimizerWorker.ts');
  }

  postMessage(data) {
    void this.ready
      .then(() => {
        activeLocalWorker = this;
        workerScope.onmessage?.({ data });
      })
      .catch((error) => this.onerror?.({ error, message: String(error) }));
  }

  terminate() {
    if (activeLocalWorker === this) activeLocalWorker = null;
  }
};
const lookup = await viteServer.ssrLoadModule('/src/data/lookup.ts');
await lookup.initializeDatabase();
const { useGlobalSettingsStore } = await viteServer.ssrLoadModule(
  '/src/stores/useGlobalSettingsStore.ts',
);
const idGenerator = await viteServer.ssrLoadModule('/src/utils/idGenerator.ts');
const autocomplete = await viteServer.ssrLoadModule('/src/solver/autocomplete.ts');
const solverPipeline = await viteServer.ssrLoadModule('/src/solver/solverPipeline.ts');
const optimizationConfig = await viteServer.ssrLoadModule('/src/solver/optimizationConfig.ts');
const { useOptimizationConfigStore } = await viteServer.ssrLoadModule(
  '/src/stores/useOptimizationConfigStore.ts',
);
const defaultSettings = structuredClone(useGlobalSettingsStore.getState().settings);
const configuration = {
  ...structuredClone(optimizationConfig.getDefaultOptimizationConfiguration('autocomplete')),
  machineCountBasis: 'continuous',
};

after(async () => {
  autocomplete.cancelAutocomplete();
  await viteServer.close();
});

beforeEach(() => {
  useGlobalSettingsStore.setState({
    settings: {
      ...defaultSettings,
      difficulty: 'sandbox',
      unlockedResearchIds: lookup.getAllResearches().map((research) => research.id),
      oreNodesEnabled: false,
      showVariantLimited: false,
    },
  });
});

function recipeNode(id, recipeId, machineCount, extraData = {}) {
  return {
    id,
    type: 'recipe',
    position: { x: 0, y: 0 },
    data: { recipeId, machineCount, settings: {}, ...extraData },
  };
}

function edge(id, sourceId, sourceIndex, targetId, targetIndex) {
  return {
    id,
    source: sourceId,
    sourceHandle: idGenerator.buildHandleId(sourceId, 'output', sourceIndex),
    target: targetId,
    targetHandle: idGenerator.buildHandleId(targetId, 'input', targetIndex),
  };
}

function debugGraph(alloyerConstraint) {
  const alloyerData = alloyerConstraint ? { machineCountConstraint: alloyerConstraint } : {};
  const nodes = [
    recipeNode('molder-target', 'r_ingot_molder_06', 1, { isTarget: true }),
    recipeNode('purple-gold-alloyer', 'r_alloyer_02', 5, alloyerData),
    recipeNode('molder-input', 'r_ingot_molder_04', 1),
    recipeNode('furnace-input', 'r_industrial_electric_furnace_01', 5),
    recipeNode('water-filter', 'r_pressurized_water_filter_03', 2.5),
    recipeNode('acid-refinery', 'r_gold_acid_refinery_02', 10),
  ];
  const edges = [
    edge('alloyer-to-target', 'purple-gold-alloyer', 0, 'molder-target', 0),
    edge('molder-to-alloyer', 'molder-input', 0, 'purple-gold-alloyer', 0),
    edge('furnace-to-molder', 'furnace-input', 0, 'molder-input', 0),
    edge('filter-to-furnace', 'water-filter', 1, 'furnace-input', 0),
    edge('refinery-to-filter', 'acid-refinery', 1, 'water-filter', 0),
  ];
  return { nodes, edges };
}

async function solve(nodes, edges) {
  const progress = [];
  const result = await autocomplete.solveAutocomplete(nodes, edges, {
    configuration,
    onProgress: (event) => progress.push(event.message),
  }).promise;
  assert.equal(
    result.feasible,
    true,
    JSON.stringify(
      {
        error: result.error,
        verificationDeficits: result.verificationDeficits,
        cycleRecoveryAttempts: result.cycleRecoveryAttempts?.map(
          ({ pass, attempt, error, verified, deficientInputs }) => ({
            pass,
            attempt,
            error,
            verified,
            deficientInputs,
          }),
        ),
        debugTrace: result.debugTrace?.map(
          ({ pass, candidateCount, selectedCandidateCount, temperatureConverged }) => ({
            pass,
            candidateCount,
            selectedCandidateCount,
            temperatureConverged,
          }),
        ),
        progress,
      },
      null,
      2,
    ),
  );
  assert.equal(Object.hasOwn(result, 'roundedCountBiasApplied'), false);
  assert.equal(Object.hasOwn(result, 'roundedCountNeighborhoodSearch'), false);
  assert.equal(
    progress.some((message) => /rounded-count recipe neighborhood/i.test(message)),
    false,
  );
  assert.ok(result.plan);
  assert.equal(result.roundedCountRefinementApplied, true, result.roundedCountRefinementWarning);
  return result.plan;
}

function plannedNode(plan, id) {
  const node = plan.nodes.find((candidate) => candidate.id === id);
  assert.ok(node, `missing materialized node ${id}`);
  return node;
}

test('optimization settings migrate v4 preferences and discard fractional bias', () => {
  const state = useOptimizationConfigStore.getState();
  assert.equal(state.version, 5);
  assert.equal(state.mode, 'autocomplete');
  assert.equal(state.machineCountBasis, 'continuous');
  assert.equal(state.metrics.machineCost.enabled, true);
  assert.equal(state.metrics.machineCost.weight, 2);
  assert.deepEqual(state.metricOrder.slice(0, 2), ['machineCost', 'machineSpace']);
  assert.equal(Object.hasOwn(state, 'roundingBiasStrength'), false);

  state.setMode('autocomplete');
  const persisted = JSON.parse(optimizationStorage.get('industrialist_optimization_config_v5'));
  assert.equal(persisted.version, 5);
  assert.equal(Object.hasOwn(persisted.modes.autocomplete, 'roundingBiasStrength'), false);
  assert.equal(optimizationStorage.has('industrialist_optimization_config_v4'), false);
});

test('autocomplete retains existing non-target counts and applies lock and cap constraints', async () => {
  const baseGraph = debugGraph();
  const basePlan = await solve(baseGraph.nodes, baseGraph.edges);
  for (const original of baseGraph.nodes.filter((node) => !node.data.isTarget)) {
    assert.ok(
      plannedNode(basePlan, original.id).data.machineCount >= original.data.machineCount,
      `${original.data.recipeId} should retain its current machine count as a floor`,
    );
  }

  const lockedGraph = debugGraph({ kind: 'locked', value: 4 });
  lockedGraph.nodes[0].data.machineCount = 0.5;
  const lockedPlan = await solve(lockedGraph.nodes, lockedGraph.edges);
  assert.equal(plannedNode(lockedPlan, 'purple-gold-alloyer').data.machineCount, 4);

  const cappedGraph = debugGraph({ kind: 'capped', value: 4 });
  cappedGraph.nodes[0].data.machineCount = 0.5;
  const cappedPlan = await solve(cappedGraph.nodes, cappedGraph.edges);
  const cappedCount = plannedNode(cappedPlan, 'purple-gold-alloyer').data.machineCount;
  assert.ok(cappedCount <= 4);
  assert.equal(cappedCount, 4);
});

test('autocomplete completes missing inputs on an existing target node', async () => {
  const nodeId = 'unconnected-existing';
  const plan = await solve([recipeNode(nodeId, 'r_ingot_molder_04', 1, { isTarget: true })], []);

  assert.ok(plannedNode(plan, nodeId).data.machineCount >= 1);
  assert.ok(
    plan.edges.some((candidate) => candidate.target === nodeId),
    'the existing node’s missing liquid-gold input should be connected',
  );
});

test('autocomplete only routes crude oil at 550°C or hotter to the v1.1 separator', async () => {
  const coldSource = recipeNode('cold-crude-source', 'r_fluid_spawner_01', 1, {
    gameVersion: '1.1',
    settings: {
      product_id: 'p_crude_oil',
      quantity: 1.5,
      temperature: 549,
    },
  });
  const separator = recipeNode('separator-target', 'r_crude_oil_separator_01', 1, {
    gameVersion: '1.1',
    settings: { input_temperature: 600 },
    isTarget: true,
  });
  const plan = await solve([coldSource, separator], []);
  const separatorInputHandle = idGenerator.buildHandleId(separator.id, 'input', 0);
  const crudeInputEdge = plan.edges.find(
    (candidate) => candidate.targetHandle === separatorInputHandle,
  );

  assert.ok(crudeInputEdge, 'the separator should receive a crude oil source');
  assert.notEqual(crudeInputEdge.source, coldSource.id, 'cold crude must not feed the separator');

  const selectedSource = plannedNode(plan, crudeInputEdge.source);
  const resolvedSource = solverPipeline.solveFlowPipeline(
    plan.nodes,
    plan.edges,
    useGlobalSettingsStore.getState().settings,
  ).nodeRecipes[selectedSource.id];
  const outputIndex = idGenerator.parseHandleId(crudeInputEdge.sourceHandle).index;
  assert.equal(resolvedSource.outputs[outputIndex].product_id, 'p_crude_oil');
  assert.ok(resolvedSource.outputs[outputIndex].temperature >= 550);
});

test('autocomplete routes water-free gas only within the selected cryogenic recipe temperature band', async () => {
  const tooColdSource = recipeNode('too-cold-water-free-gas-source', 'r_fluid_spawner_01', 1, {
    gameVersion: '1.1',
    settings: {
      product_id: 'p_water-free_gas',
      quantity: 100,
      temperature: -95,
    },
  });
  const validSource = recipeNode('valid-water-free-gas-source', 'r_fluid_spawner_01', 1, {
    gameVersion: '1.1',
    settings: {
      product_id: 'p_water-free_gas',
      quantity: 100,
      temperature: -94,
    },
  });
  const plant = recipeNode('cryogenic-plant-target', 'r_gas_cryogenic_plant_01', 1, {
    gameVersion: '1.1',
    settings: { input_temperature: -45 },
    isTarget: true,
  });
  const plan = await solve([tooColdSource, validSource, plant], []);
  const inputHandle = idGenerator.buildHandleId(plant.id, 'input', 0);
  const inputEdge = plan.edges.find((candidate) => candidate.targetHandle === inputHandle);

  assert.ok(inputEdge, 'the cryogenic plant should receive water-free gas');
  assert.equal(inputEdge.source, validSource.id, 'the colder sibling boundary must be excluded');
});

test('autocomplete completes unconnected inputs on an existing non-target special recipe', async () => {
  const targetId = 'purple-gold-molder-target';
  const alloyerId = 'existing-purple-gold-alloyer';
  const nodes = [
    recipeNode(targetId, 'r_ingot_molder_06', 1.8, { isTarget: true }),
    recipeNode(alloyerId, 'r_alloyer_02', 9),
  ];
  const edges = [edge('existing-alloyer-output', alloyerId, 0, targetId, 0)];

  const plan = await solve(nodes, edges);

  for (const inputIndex of [0, 1, 2]) {
    assert.ok(
      plan.edges.some(
        (candidate) =>
          candidate.targetHandle === idGenerator.buildHandleId(alloyerId, 'input', inputIndex),
      ),
      `the existing alloyer’s input ${inputIndex} should be connected`,
    );
  }
});

test('autocomplete settles generated temperatures for a single high-tier target', async () => {
  const plan = await solve(
    [recipeNode('single-target', 'r_ingot_molder_06', 2, { isTarget: true })],
    [],
  );
  assert.equal(plannedNode(plan, 'single-target').data.machineCount, 2);
});
