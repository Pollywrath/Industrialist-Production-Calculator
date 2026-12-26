import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import 'fake-indexeddb/auto';
import { createServer } from 'vite';
import { fixtureIds, fixtureOverrides, makeSpecialRecipe } from './synthetic-recipes.mjs';

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  logLevel: 'silent',
});
const lookup = await vite.ssrLoadModule('/src/data/lookup.ts');
await lookup.initializeDatabase();
const { makeDataOverrideId } = await vite.ssrLoadModule('/src/data/gameVersions.ts');
const { createSolveContext } = await vite.ssrLoadModule('/src/solver/solveContext.ts');
const { propagateTemperatures } = await vite.ssrLoadModule('/src/solver/temperaturePropagator.ts');
const { solveFlowPipeline, solveFlowPipelineUncached } = await vite.ssrLoadModule(
  '/src/solver/solverPipeline.ts',
);
const { profileSolve } = await vite.ssrLoadModule('/src/utils/solveProfiling.ts');
const { buildHandleId } = await vite.ssrLoadModule('/src/utils/idGenerator.ts');

const overrides = fixtureOverrides(makeDataOverrideId);
const thermal = makeSpecialRecipe(fixtureIds.thermal, {
  settings: { temperature: { type: 'number', label: 'Temperature', default: 18 } },
  thermal: { inlets: { 0: 'temperature' } },
  flowDependentInputs: true,
  compute: ({ temperatures }) => ({
    inputs: [{ product_id: fixtureIds.fluid, quantity: 1 }],
    outputs: [
      {
        product_id: fixtureIds.fluid,
        quantity: 1 + (temperatures[0] ?? 18) / 100,
        temperature: temperatures[0] ?? 18,
      },
    ],
  }),
});
const follower = makeSpecialRecipe(fixtureIds.process, {
  compute: ({ helpers }) => {
    const rate = helpers.getFlowRate?.('input', 0) ?? 0;
    const scale = (helpers.machineCount ?? 1) + (helpers.globalSettings?.global_pollution ?? 0);
    const product = helpers.resolveProduct('input', 0) || fixtureIds.fluid;
    return {
      inputs: [{ product_id: product, quantity: rate * scale }],
      outputs: [{ product_id: product, quantity: rate * scale, temperature: 18 }],
    };
  },
});
const switchingSource = makeSpecialRecipe(fixtureIds.multi, {
  settings: { alternate: { type: 'number', label: 'Alternate', default: 0 } },
  compute: ({ settings }) => ({
    inputs: [],
    outputs: [
      {
        product_id: settings.alternate ? fixtureIds.otherFluid : fixtureIds.fluid,
        quantity: 1,
        temperature: 18,
      },
    ],
  }),
});
for (const definition of [thermal, follower, switchingSource]) {
  const id = makeDataOverrideId('special_recipe', definition.base.id, '1.0');
  const row = overrides.find((entry) => entry.id === id);
  assert.ok(row);
  row.data = definition;
}
lookup.rebuildActiveDatabase(overrides);
after(async () => {
  lookup.rebuildActiveDatabase([]);
  await vite.close();
});

function node(id, recipeId, settings = {}, machineCount = 1) {
  return {
    id,
    type: 'recipe',
    position: { x: 0, y: 0 },
    data: { recipeId, settings, machineCount, gameVersion: '1.0' },
  };
}
function edge(id, source, target) {
  return {
    id,
    source,
    target,
    sourceHandle: buildHandleId(source, 'output', 0),
    targetHandle: buildHandleId(target, 'input', 0),
  };
}
function graph(temperature = 100, machineCount = 1) {
  const nodes = [
    node('source', fixtureIds.fluidSource, { rate: 10, temperature }),
    node('thermal', fixtureIds.thermal),
    node('follower', fixtureIds.process, {}, machineCount),
    node('sink-a', fixtureIds.fluidSink),
    node('sink-b', fixtureIds.fluidSink),
  ];
  const edges = [
    edge('in', 'source', 'thermal'),
    edge('middle', 'thermal', 'follower'),
    edge('branch-a', 'follower', 'sink-a'),
    edge('branch-b', 'follower', 'sink-b'),
  ];
  return { nodes, edges };
}

test('cached propagation respects flow changes through a nonthermal recipe', () => {
  const { nodes, edges } = graph();
  const context = createSolveContext(nodes, edges);
  const first = { in: 10, middle: 4, 'branch-a': 2, 'branch-b': 2 };
  const second = { in: 10, middle: 0, 'branch-a': 0, 'branch-b': 0 };
  for (const flows of [first, second, first]) {
    const cached = propagateTemperatures(nodes, edges, flows, {}, context);
    assert.deepEqual(cached, propagateTemperatures(nodes, edges, flows, {}));
  }
  const profile = profileSolve(() => propagateTemperatures(nodes, edges, first, {}, context));
  assert.ok(profile.stages.recipeCacheHit.calls > 0);
  assert.ok(profile.stages.recipeCacheMiss.calls > 0);
});

test('coupled solves match the uncached path across temperatures, counts, and settings', () => {
  const middleFlows = [];
  for (const [temperature, count, pollution] of [
    [18, 1, 0],
    [100, 2, 1],
    [-100, 3, 2],
  ]) {
    const { nodes, edges } = graph(temperature, count);
    const settings = { gameVersion: '1.0', global_pollution: pollution };
    const actual = solveFlowPipeline(nodes, edges, settings);
    assert.deepEqual(actual, solveFlowPipelineUncached(nodes, edges, settings));
    const followerRecipe = actual.nodeRecipes.follower;
    middleFlows.push(actual.edgeFlows.middle);
    assert.equal(followerRecipe.inputs[0].quantity, actual.edgeFlows.middle * (count + pollution));
  }
  assert.ok(middleFlows.some((flow) => flow > 0));
  assert.notEqual(middleFlows[0], middleFlows[1]);
});

test('product changes are resolved again on a new solve', () => {
  for (const alternate of [0, 1, 0]) {
    const nodes = [
      node('switch', fixtureIds.multi, { alternate }),
      node('sink', fixtureIds.wildcardFluid),
    ];
    const edges = [edge('pipe', 'switch', 'sink')];
    const actual = solveFlowPipeline(nodes, edges);
    assert.deepEqual(actual, solveFlowPipelineUncached(nodes, edges));
    assert.equal(
      actual.resolvedProducts[buildHandleId('sink', 'input', 0)],
      alternate ? fixtureIds.otherFluid : fixtureIds.fluid,
    );
  }
});

test('self connections and reordered edges retain uncached thermal diagnostics', () => {
  const nodes = [node('loop', fixtureIds.thermal)];
  const edges = [edge('self', 'loop', 'loop')];
  const context = createSolveContext(nodes, edges);
  for (const flow of [0, 1]) {
    assert.deepEqual(
      propagateTemperatures(nodes, edges, { self: flow }, {}, context),
      propagateTemperatures(nodes, edges, { self: flow }, {}),
    );
  }
  const graphData = graph();
  graphData.edges.reverse();
  assert.deepEqual(
    solveFlowPipeline(graphData.nodes, graphData.edges, {}),
    solveFlowPipelineUncached(graphData.nodes, graphData.edges, {}),
  );
});

test('thermal dependencies follow positive flow and retain zero-flow fallback cycles', () => {
  const nodes = [
    node('source', fixtureIds.fluidSource, { rate: 10, temperature: 100 }),
    node('b', fixtureIds.thermal),
    node('c', fixtureIds.thermal),
  ];
  const edges = [
    edge('source-b', 'source', 'b'),
    edge('b-c', 'b', 'c'),
    edge('c-b', 'c', 'b'),
    edge('c-b-extra', 'c', 'b'),
  ];
  const context = createSolveContext(nodes, edges);
  const flowing = { 'source-b': 10, 'b-c': 10, 'c-b': 0, 'c-b-extra': 0 };
  const stopped = { 'source-b': 0, 'b-c': 10, 'c-b': 0, 'c-b-extra': 0 };
  const circulating = { 'source-b': 0, 'b-c': 10, 'c-b': 10, 'c-b-extra': 0 };
  const results = [flowing, flowing, stopped, circulating, flowing].map((flows) => {
    const result = propagateTemperatures(nodes, edges, flows, {}, context);
    assert.deepEqual(result, propagateTemperatures(nodes, edges, flows, {}));
    return result;
  });
  assert.deepEqual(results[0].loops, []);
  assert.deepEqual(results[2].loops[0].edgeIds, ['b-c', 'c-b', 'c-b-extra']);
  assert.deepEqual(results[3].loops[0].edgeIds, ['b-c', 'c-b']);
  assert.deepEqual(results[4], results[0]);

  const fresh = createSolveContext(nodes, edges);
  const profile = profileSolve(() => {
    for (const flows of [flowing, flowing, stopped, circulating, flowing]) {
      propagateTemperatures(nodes, edges, flows, {}, fresh);
    }
  });
  assert.equal(profile.stages.thermalDependencyBuild.calls, 4);
});
