import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import 'fake-indexeddb/auto';
import { createServer } from 'vite';
import { fixtureIds, fixtureOverrides } from './synthetic-recipes.mjs';

const viteServer = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
const lookup = await viteServer.ssrLoadModule('/src/data/lookup.ts');
await lookup.initializeDatabase();
const { makeDataOverrideId } = await viteServer.ssrLoadModule('/src/data/gameVersions.ts');
lookup.rebuildActiveDatabase(fixtureOverrides(makeDataOverrideId));
const { calculateBalancedMachineCount, calculateBalancedRate } = await viteServer.ssrLoadModule(
  '/src/solver/systemicBalancer.ts',
);
const { solveFlowPipeline } = await viteServer.ssrLoadModule('/src/solver/solverPipeline.ts');
const idGenerator = await viteServer.ssrLoadModule('/src/utils/idGenerator.ts');
const { useGlobalSettingsStore } = await viteServer.ssrLoadModule(
  '/src/stores/useGlobalSettingsStore.ts',
);

after(async () => {
  lookup.rebuildActiveDatabase([]);
  await viteServer.close();
});

function edge(id, sourceId, sourceSide, sourceIndex, targetId, targetIndex) {
  return {
    id,
    source: sourceId,
    sourceHandle: idGenerator.buildHandleId(sourceId, sourceSide, sourceIndex),
    target: targetId,
    targetHandle: idGenerator.buildHandleId(targetId, 'input', targetIndex),
  };
}

function recipeNode(id, recipeId, machineCount, settings = {}) {
  return {
    id,
    type: 'recipe',
    position: { x: 0, y: 0 },
    data: { recipeId, machineCount, settings, gameVersion: '1.1' },
  };
}

function assertClose(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-7, `${message}: expected ${expected}, got ${actual}`);
}

test('mixed-direction self-feed plus an external incoming edge balances with the full flow model', () => {
  const nodes = [
    {
      id: 'self-feeding-reactor',
      type: 'recipe',
      position: { x: 0, y: 0 },
      data: { recipeId: fixtureIds.selfFeed, machineCount: 1, settings: {} },
    },
    {
      id: 'acid-source',
      type: 'recipe',
      position: { x: -250, y: 0 },
      data: { recipeId: fixtureIds.selfFeed, machineCount: 1, settings: {} },
    },
  ];
  const edges = [
    edge('fluid-self-feed', 'self-feeding-reactor', 'output', 0, 'self-feeding-reactor', 0),
    edge('fluid-external-feed', 'acid-source', 'output', 0, 'self-feeding-reactor', 0),
  ];
  const settings = useGlobalSettingsStore.getState().settings;
  const solution = solveFlowPipeline(nodes, edges, settings);
  const rate = calculateBalancedRate(
    'self-feeding-reactor',
    { side: 'input', index: 0 },
    solution.nodeRecipes['self-feeding-reactor'],
    nodes,
    edges,
    solution.results,
    solution.resolvedProducts,
    settings,
  );
  const externalRate = solution.results.get('acid-source')?.outputFlows[0]?.rate ?? 0;

  assert.ok(rate > externalRate, `expected ${rate} to include self-feed above ${externalRate}`);
});

test('same-direction shared output handles retain analytic balancing', () => {
  const recipe = {
    cycle_time: 1,
    inputs: [],
    outputs: [{ quantity: 1 }, { quantity: 1 }],
  };
  const nodes = [{ id: 'shared-output-node', type: 'recipe', data: { machineCount: 1 } }];
  const edges = [
    edge('shared-output-a', 'shared-output-node', 'output', 0, 'consumer-a', 0),
    edge('shared-output-b', 'shared-output-node', 'output', 1, 'consumer-b', 0),
  ];
  const handleId = (nodeId, side, index) => idGenerator.buildHandleId(nodeId, side, index);
  const resolvedProducts = {
    [handleId('shared-output-node', 'output', 0)]: 'shared-product',
    [handleId('shared-output-node', 'output', 1)]: 'shared-product',
    [handleId('consumer-a', 'input', 0)]: 'shared-product',
    [handleId('consumer-b', 'input', 0)]: 'shared-product',
  };
  const flowResults = new Map([
    ['consumer-a', { inputFlows: [{ rate: 10, deficit: 0 }] }],
    ['consumer-b', { inputFlows: [{ rate: 20, deficit: 0 }] }],
  ]);

  assert.equal(
    calculateBalancedRate(
      'shared-output-node',
      { side: 'output', index: 0 },
      recipe,
      nodes,
      edges,
      flowResults,
      resolvedProducts,
    ),
    10,
  );
});

test('linked stream balancing uses configured stream flow and the lesser side rate', () => {
  const settings = useGlobalSettingsStore.getState().settings;
  const makeNetwork = (sourceRate, targetRate) => {
    const nodes = [
      recipeNode('source', fixtureIds.fluidSource, 1, { rate: sourceRate, temperature: 18 }),
      recipeNode('boiler', fixtureIds.linked, 1),
      recipeNode('target', fixtureIds.fluidSink, targetRate / 5),
    ];
    const edges = [
      edge('source-to-boiler', 'source', 'output', 0, 'boiler', 0),
      edge('boiler-to-target', 'boiler', 'output', 0, 'target', 0),
    ];
    const snapshot = solveFlowPipeline(nodes, edges, settings);
    const getMachineCount = (nodeId, side, index) =>
      calculateBalancedMachineCount(
        nodeId,
        { side, index },
        snapshot.nodeRecipes[nodeId],
        nodes,
        edges,
        snapshot.results,
        snapshot.resolvedProducts,
        settings,
        snapshot.nodeRecipes,
      );
    return { getMachineCount };
  };

  const sourceHigh = makeNetwork(40, 8);
  assertClose(
    sourceHigh.getMachineCount('source', 'output', 0),
    21.53 / 40,
    'high-side source balances to boiler water capacity',
  );
  assertClose(
    sourceHigh.getMachineCount('target', 'input', 0),
    21.53 / 5,
    'low-side target balances to boiler water capacity',
  );
  assertClose(
    sourceHigh.getMachineCount('boiler', 'input', 0),
    40 / 21.53,
    'boiler input balances to connected source rate',
  );
  assertClose(
    sourceHigh.getMachineCount('boiler', 'output', 0),
    8 / 21.53,
    'boiler output balances to connected target rate',
  );

  const targetHigh = makeNetwork(5, 10);
  assertClose(
    targetHigh.getMachineCount('source', 'output', 0),
    10 / 5,
    'low-side source balances to the target-side rate',
  );
  assertClose(
    targetHigh.getMachineCount('target', 'input', 0),
    21.53 / 5,
    'high-side target balances to boiler water capacity',
  );
  assertClose(
    targetHigh.getMachineCount('boiler', 'input', 0),
    5 / 21.53,
    'boiler input balances to connected source rate',
  );
  assertClose(
    targetHigh.getMachineCount('boiler', 'output', 0),
    10 / 21.53,
    'boiler output balances to connected target rate',
  );
});
