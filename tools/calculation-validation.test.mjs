import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';
import 'fake-indexeddb/auto';
import { createServer } from 'vite';
import {
  fixtureIds,
  fixtureOverrides,
  makeRecipeData,
  makeSpecialRecipe,
} from './synthetic-recipes.mjs';

const viteServer = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
const lookup = await viteServer.ssrLoadModule('/src/data/lookup.ts');
await lookup.initializeDatabase();
const versionManifest = await viteServer.ssrLoadModule('/src/data/versionManifest.ts');
const { DEFAULT_GAME_VERSION, makeDataOverrideId } = await viteServer.ssrLoadModule(
  '/src/data/gameVersions.ts',
);
lookup.rebuildActiveDatabase(fixtureOverrides(makeDataOverrideId));
const validation = await viteServer.ssrLoadModule('/src/utils/dataValidation.ts');
const recipeAvailability = await viteServer.ssrLoadModule('/src/utils/recipeAvailability.ts');
const researchRules = await viteServer.ssrLoadModule('/src/data/researchRules.ts');
const propagator = await viteServer.ssrLoadModule('/src/solver/temperaturePropagator.ts');
const solverPipeline = await viteServer.ssrLoadModule('/src/solver/solverPipeline.ts');
const flowSolverHook = await viteServer.ssrLoadModule('/src/hooks/useFlowSolver.ts');
const registry = await viteServer.ssrLoadModule('/src/data/registry.ts');
const resultStore = await viteServer.ssrLoadModule('/src/stores/useFlowResultStore.ts');
const freshness = await viteServer.ssrLoadModule('/src/utils/flowResultFreshness.ts');
const idGenerator = await viteServer.ssrLoadModule('/src/utils/idGenerator.ts');
const graphTraversal = await viteServer.ssrLoadModule('/src/utils/graphTraversal.ts');

afterEach(() => {
  registry.setSpecialRecipeOverrides(fixtureOverrides(makeDataOverrideId));
});

after(async () => {
  registry.setSpecialRecipeOverrides([]);
  lookup.rebuildActiveDatabase([]);
  await viteServer.close();
});

const products = lookup.getDefaultProducts();
const machines = lookup.getDefaultMachines();
const recipes = lookup.getDefaultRecipes();
const researches = lookup.getDefaultResearches();
const productIds = new Set([
  ...products.map((product) => product.id),
  fixtureIds.item,
  fixtureIds.fluid,
]);
const machineIds = new Set([...machines.map((machine) => machine.id), fixtureIds.machine]);
const researchIds = new Set(researches.map((research) => research.id));

function recipeNode(id, recipeId, settings = {}, gameVersion) {
  return {
    id,
    type: 'recipe',
    position: { x: 0, y: 0 },
    data: { recipeId, machineCount: 1, settings, ...(gameVersion ? { gameVersion } : {}) },
  };
}

function syntheticValidationRecipe() {
  return {
    id: 'r_synthetic_validation_01',
    version: '1.0',
    name: 'Synthetic validation recipe',
    machine_id: fixtureIds.machine,
    cycle_time: 1,
    power_use: 1,
    power_type: 'MV',
    pollution: 0,
    inputs: [{ product_id: fixtureIds.item, quantity: 1 }],
    outputs: [{ product_id: fixtureIds.fluid, quantity: 1, temperature: 18 }],
  };
}

function installDriftingTemperatureRecipe() {
  const recipeId = fixtureIds.thermal;
  const baseRecipe = makeRecipeData();
  const originalSpecialRecipe = makeSpecialRecipe(fixtureIds.thermal);

  registry.setSpecialRecipeOverrides([
    {
      id: makeDataOverrideId('special_recipe', recipeId, DEFAULT_GAME_VERSION),
      data: {
        ...originalSpecialRecipe,
        settings: {
          drift_temp: { type: 'number', label: 'Drift temperature', default: 18 },
        },
        thermal: { inlets: { 0: 'drift_temp' } },
        compute: ({ settings, temperatures }) => ({
          ...baseRecipe,
          inputs: [{ product_id: fixtureIds.fluid, quantity: 1 }],
          outputs: [
            {
              ...baseRecipe.outputs[0],
              product_id: fixtureIds.fluid,
              quantity: 1,
              temperature: Number(temperatures[0]) + 1,
            },
          ],
        }),
      },
    },
  ]);
}

function installAffineTemperatureRecipe(machineCountThermalEffect = 0) {
  const recipeId = fixtureIds.thermal;
  const baseRecipe = makeRecipeData();
  const originalSpecialRecipe = makeSpecialRecipe(fixtureIds.thermal);

  registry.setSpecialRecipeOverrides([
    {
      id: makeDataOverrideId('special_recipe', recipeId, DEFAULT_GAME_VERSION),
      data: {
        ...originalSpecialRecipe,
        settings: {
          ...originalSpecialRecipe.settings,
          role: {
            type: 'select',
            label: 'Role',
            default: 'loop',
            options: [
              { label: 'Source', value: 'source' },
              { label: 'Loop', value: 'loop' },
            ],
          },
          loop_temp: { type: 'number', label: 'Loop temperature', default: 18 },
        },
        thermal: { inlets: { 0: 'loop_temp' } },
        compute: ({ settings, temperatures, helpers }) => {
          const isSource = settings.role === 'source';
          return {
            ...baseRecipe,
            inputs: isSource ? [] : [{ product_id: fixtureIds.fluid, quantity: 1 }],
            outputs: [
              {
                ...baseRecipe.outputs[0],
                product_id: fixtureIds.fluid,
                quantity: isSource ? 1 : 1 + Number(temperatures[0]) / 1000,
                temperature: isSource
                  ? 200 + machineCountThermalEffect * (helpers?.machineCount ?? 1)
                  : Number(temperatures[0]) * 0.5 +
                    50 +
                    machineCountThermalEffect * (helpers?.machineCount ?? 1),
              },
            ],
          };
        },
      },
    },
  ]);
}

function installOscillatingTemperatureRecipe() {
  const recipeId = fixtureIds.thermal;
  const baseRecipe = makeRecipeData();
  const originalSpecialRecipe = makeSpecialRecipe(fixtureIds.thermal);

  registry.setSpecialRecipeOverrides([
    {
      id: makeDataOverrideId('special_recipe', recipeId, DEFAULT_GAME_VERSION),
      data: {
        ...originalSpecialRecipe,
        settings: {
          ...originalSpecialRecipe.settings,
          loop_temp: { type: 'number', label: 'Loop temperature', default: 18 },
        },
        thermal: { inlets: { 0: 'loop_temp' } },
        compute: ({ temperatures }) => ({
          ...baseRecipe,
          inputs: [{ product_id: fixtureIds.fluid, quantity: 1 }],
          outputs: [
            {
              ...baseRecipe.outputs[0],
              product_id: fixtureIds.fluid,
              quantity: 1,
              temperature: 200 - Number(temperatures[0]),
            },
          ],
        }),
      },
    },
  ]);
}

function installAlternatingTemperatureCouplingRecipe() {
  const recipeId = fixtureIds.thermal;
  const baseRecipe = makeRecipeData();
  const originalSpecialRecipe = makeSpecialRecipe(fixtureIds.thermal);

  registry.setSpecialRecipeOverrides([
    {
      id: makeDataOverrideId('special_recipe', recipeId, DEFAULT_GAME_VERSION),
      data: {
        ...originalSpecialRecipe,
        settings: {
          role: {
            type: 'select',
            label: 'Role',
            default: 'switch',
            options: [
              { label: 'Switch', value: 'switch' },
              { label: 'Hot source', value: 'hot-source' },
              { label: 'Cold source', value: 'cold-source' },
            ],
          },
          loop_temp: { type: 'number', label: 'Loop temperature', default: 0 },
        },
        thermal: { inlets: { 0: 'loop_temp' } },
        compute: ({ settings, temperatures }) => {
          if (settings.role === 'hot-source') {
            return {
              ...baseRecipe,
              inputs: [],
              outputs: [{ product_id: fixtureIds.fluid, quantity: 1, temperature: 100 }],
            };
          }
          if (settings.role === 'cold-source') {
            return {
              ...baseRecipe,
              inputs: [],
              outputs: [{ product_id: fixtureIds.fluid, quantity: 1, temperature: 18 }],
            };
          }
          return {
            ...baseRecipe,
            inputs: [
              {
                product_id: fixtureIds.fluid,
                quantity: Number(temperatures[0]) < 50 ? 1.75 : 1.25,
              },
            ],
            outputs: [],
          };
        },
      },
    },
  ]);
}

test('built-in database remains valid under finite, identity, and reference checks', () => {
  const result = validation.validateFullDatabase(products, machines, recipes, researches);
  assert.equal(result.valid, true, JSON.stringify(result, null, 2));
});

test('v1.1 machine additions use valid singular taxonomy and research references', () => {
  const expectedNames = [
    'Electric Radiator',
    'Gas Compressor',
    'Gas Condenser',
    'Gas Cryogenic Plant',
    'Gas Turbine Air Intake1',
    'Gas Turbine Air Intake2',
    'Gas Turbine Blades',
    'Gas Turbine Combustion Chamber1',
    'Gas Turbine Combustion Chamber2',
    'Gas Turbine Exhaust',
    'Gas Turbine Generator',
    'Gas Turbine Heat Exchanger',
    'Gas Turbine Large Compressor',
    'Gas Turbine Medium Compressor',
    'Turbo Expander',
  ];
  const v11Machines = lookup
    .getAllMachines('1.1')
    .filter((machine) => expectedNames.includes(machine.name));
  const v11MachineIds = new Set(v11Machines.map((machine) => machine.id));
  const v11ResearchIds = new Set(lookup.getAllResearches('1.1').map((research) => research.id));
  const taxonomy = versionManifest.getTaxonomyForVersion('1.1');

  assert.equal(v11Machines.length, expectedNames.length);
  assert.deepEqual(v11Machines.map((machine) => machine.name).sort(), expectedNames.slice().sort());
  assert.ok(taxonomy.Modular.includes('Gas Turbine'));
  for (const machine of v11Machines) {
    const result = validation.validateMachine(machine, v11ResearchIds, v11MachineIds, false, '1.1');
    assert.equal(result.valid, true, `${machine.name}: ${JSON.stringify(result.errors)}`);
  }
});

test('difficulty rules inherit by game version and consistently gate machines', () => {
  const industrialDrill = lookup.getMachine('m_industrial_drill', '1.0');
  assert.ok(industrialDrill);
  const normalSettings = {
    gameVersion: '1.0',
    difficulty: 'normal',
    unlockedResearchIds: [],
    oreNodesEnabled: false,
    showVariantLimited: false,
    global_pollution: 10,
    current_month: 'January',
  };

  assert.equal(recipeAvailability.isMachineAvailable(industrialDrill, normalSettings), false);
  assert.equal(
    recipeAvailability.isMachineAvailable(industrialDrill, {
      ...normalSettings,
      oreNodesEnabled: true,
    }),
    true,
  );

  const impossible2Rules = versionManifest.getDifficultyRulesForVersion('1.0', 'impossible2');
  assert.equal(impossible2Rules.worldSettings.forced.oreNodesEnabled, true);
  const impossible2Settings = {
    ...normalSettings,
    difficulty: 'impossible2',
    oreNodesEnabled: true,
  };
  assert.equal(recipeAvailability.isMachineAvailable(industrialDrill, impossible2Settings), false);

  const sandboxPlusSettings = {
    ...normalSettings,
    difficulty: 'sandbox_plus',
    oreNodesEnabled: false,
    showVariantLimited: false,
  };
  assert.equal(recipeAvailability.isMachineAvailable(industrialDrill, sandboxPlusSettings), true);
  const limitedVariant = {
    ...industrialDrill,
    id: 'm_test_limited_variant',
    variant: industrialDrill.id,
    limited: true,
    availability: undefined,
  };
  assert.equal(recipeAvailability.isMachineAvailable(limitedVariant, normalSettings), false);
  assert.equal(recipeAvailability.isMachineAvailable(limitedVariant, sandboxPlusSettings), true);

  const blockedV10 = researchRules.getBlockedResearchIdsForResearches(
    '1.0',
    'impossible2',
    lookup.getAllResearches('1.0'),
  );
  const blockedV11 = researchRules.getBlockedResearchIdsForResearches(
    '1.1',
    'impossible2',
    lookup.getAllResearches('1.1'),
  );
  assert.ok(blockedV10.has('s_production_advanced_copper_extraction'));
  assert.ok(blockedV11.has('s_production_advanced_copper_extraction'));

  const merelyLocked = lookup
    .getAllMachines('1.0')
    .find(
      (machine) =>
        machine.research &&
        !blockedV10.has(machine.research) &&
        !machine.availability?.requiresOreNodesEnabled,
    );
  assert.ok(merelyLocked);
  assert.equal(
    recipeAvailability.isMachineUnavailableByDifficulty(merelyLocked.id, impossible2Settings),
    false,
  );
  assert.equal(recipeAvailability.isMachineAvailable(merelyLocked, impossible2Settings), false);
});

test('convergent temperature propagation reports its iteration count', () => {
  installAffineTemperatureRecipe();
  const node = recipeNode('synthetic-temperature-source', fixtureIds.thermal, {
    role: 'source',
  });
  const result = propagator.propagateTemperatures([node], [], {}, {});

  assert.equal(result.converged, true);
  assert.equal(result.iterationsRun, 1);
});

test('directed graph components are returned in dependency order', () => {
  const graph = new Map([
    ['downstream', new Set()],
    ['loop-b', new Set(['loop-a', 'downstream'])],
    ['loop-a', new Set(['loop-b'])],
    ['upstream', new Set(['loop-a'])],
  ]);

  const components = graphTraversal.getStronglyConnectedComponentsInDependencyOrder(graph);
  assert.deepEqual(
    components.map((component) => ({ nodeIds: component.nodeIds, isCycle: component.isCycle })),
    [
      { nodeIds: ['upstream'], isCycle: false },
      { nodeIds: ['loop-a', 'loop-b'], isCycle: true },
      { nodeIds: ['downstream'], isCycle: false },
    ],
  );
});

test('temperature propagation resolves simple chains in dependency order', () => {
  installAffineTemperatureRecipe();
  const recipeId = fixtureIds.thermal;
  const nodes = [
    recipeNode('chain-final', recipeId, { role: 'loop' }),
    recipeNode('chain-source', recipeId, { role: 'source' }),
    recipeNode('chain-middle', recipeId, { role: 'loop' }),
  ];
  const edges = [
    {
      id: 'chain-middle-to-final',
      source: 'chain-middle',
      sourceHandle: idGenerator.buildHandleId('chain-middle', 'output', 0),
      target: 'chain-final',
      targetHandle: idGenerator.buildHandleId('chain-final', 'input', 0),
    },
    {
      id: 'chain-source-to-middle',
      source: 'chain-source',
      sourceHandle: idGenerator.buildHandleId('chain-source', 'output', 0),
      target: 'chain-middle',
      targetHandle: idGenerator.buildHandleId('chain-middle', 'input', 0),
    },
  ];
  const result = propagator.propagateTemperatures(nodes, edges, {
    'chain-middle-to-final': 1,
    'chain-source-to-middle': 1,
  });

  assert.equal(result.converged, true);
  assert.equal(result.edgeTemps['chain-source-to-middle'], 200);
  assert.equal(result.edgeTemps['chain-middle-to-final'], 150);
  assert.equal(result.inputTemps['chain-middle'][0], 200);
  assert.equal(result.inputTemps['chain-final'][0], 150);
  assert.deepEqual(result.loops, []);
});

test('temperature propagation converges a damped thermal loop and reports its members', () => {
  installAffineTemperatureRecipe();
  const node = recipeNode('stable-loop', fixtureIds.thermal, { role: 'loop' });
  const edge = {
    id: 'stable-loop-edge',
    source: node.id,
    sourceHandle: idGenerator.buildHandleId(node.id, 'output', 0),
    target: node.id,
    targetHandle: idGenerator.buildHandleId(node.id, 'input', 0),
  };
  const result = propagator.propagateTemperatures([node], [edge], { [edge.id]: 1 });

  assert.equal(result.converged, true);
  assert.equal(result.loops.length, 1);
  assert.deepEqual(result.loops[0].nodeIds, [node.id]);
  assert.deepEqual(result.loops[0].edgeIds, [edge.id]);
  assert.equal(result.loops[0].converged, true);
  assert.ok(result.loops[0].iterationsRun > 1);
  assert.ok(Math.abs(result.edgeTemps[edge.id] - 100) < 1e-5);
});

test('temperature damping stabilizes a loop that would otherwise oscillate', () => {
  installOscillatingTemperatureRecipe();
  const node = recipeNode('oscillating-loop', fixtureIds.thermal);
  const edge = {
    id: 'oscillating-loop-edge',
    source: node.id,
    sourceHandle: idGenerator.buildHandleId(node.id, 'output', 0),
    target: node.id,
    targetHandle: idGenerator.buildHandleId(node.id, 'input', 0),
  };
  const result = propagator.propagateTemperatures([node], [edge], { [edge.id]: 1 });

  assert.equal(result.converged, true);
  assert.equal(result.loops[0].converged, true);
  assert.equal(result.loops[0].damping, 0.5);
  assert.ok(Math.abs(result.edgeTemps[edge.id] - 100) < 1e-5);
});

test('connected thermal loops converge independently in dependency order', () => {
  installAffineTemperatureRecipe();
  const recipeId = fixtureIds.thermal;
  const nodes = ['z-loop-a', 'y-loop-b', 'a-loop-c', 'b-loop-d'].map((id) =>
    recipeNode(id, recipeId, { role: 'loop' }),
  );
  const connections = [
    ['loop-a-to-b', 'z-loop-a', 'y-loop-b'],
    ['loop-b-to-a', 'y-loop-b', 'z-loop-a'],
    ['loop-b-to-c', 'y-loop-b', 'a-loop-c'],
    ['loop-c-to-d', 'a-loop-c', 'b-loop-d'],
    ['loop-d-to-c', 'b-loop-d', 'a-loop-c'],
  ];
  const edges = connections.map(([id, source, target]) => ({
    id,
    source,
    sourceHandle: idGenerator.buildHandleId(source, 'output', 0),
    target,
    targetHandle: idGenerator.buildHandleId(target, 'input', 0),
  }));
  const edgeFlows = Object.fromEntries(edges.map((edge) => [edge.id, 1]));
  const result = propagator.propagateTemperatures(nodes, edges, edgeFlows);

  assert.equal(result.converged, true);
  assert.equal(result.loops.length, 2);
  assert.deepEqual(
    result.loops.map((loop) => loop.nodeIds),
    [
      ['y-loop-b', 'z-loop-a'],
      ['a-loop-c', 'b-loop-d'],
    ],
  );
  assert.ok(edges.every((edge) => Math.abs(result.edgeTemps[edge.id] - 100) < 1e-5));
});

test('candidate machine counts recalculate temperature-dependent recipes against candidate flows', () => {
  installAffineTemperatureRecipe(2);
  const recipeId = fixtureIds.thermal;
  const source = recipeNode('count-temperature-source', recipeId, { role: 'source' });
  const target = recipeNode('count-temperature-target', recipeId, { role: 'loop' });
  const edges = [
    {
      id: 'count-temperature-edge',
      source: source.id,
      sourceHandle: idGenerator.buildHandleId(source.id, 'output', 0),
      target: target.id,
      targetHandle: idGenerator.buildHandleId(target.id, 'input', 0),
    },
  ];
  const edgeFlows = { [edges[0].id]: 1 };
  const oneMachine = solverPipeline.resolveTemperatureStateForCandidateFlows(
    [source, target],
    edges,
    edgeFlows,
  );
  const threeMachineSource = {
    ...source,
    data: { ...source.data, machineCount: 3 },
  };
  const threeMachines = solverPipeline.resolveTemperatureStateForCandidateFlows(
    [threeMachineSource, target],
    edges,
    edgeFlows,
  );

  assert.equal(oneMachine.temperatureDiagnostics.converged, true);
  assert.equal(threeMachines.temperatureDiagnostics.converged, true);
  assert.equal(oneMachine.edgeTemps[edges[0].id], 202);
  assert.equal(threeMachines.edgeTemps[edges[0].id], 206);
  assert.equal(oneMachine.nodeRecipes[target.id].outputs[0].temperature, 153);
  assert.equal(threeMachines.nodeRecipes[target.id].outputs[0].temperature, 155);
  assert.equal(threeMachines.inputTemps[target.id][0], 206);
  assert.notEqual(
    oneMachine.nodeRecipes[target.id].outputs[0].quantity,
    threeMachines.nodeRecipes[target.id].outputs[0].quantity,
  );
});

test('temperature propagation safely handles prototype-named graph IDs', () => {
  const node = recipeNode('__proto__', 'r_synthetic_missing_recipe');
  const edge = {
    id: '__proto__',
    source: node.id,
    sourceHandle: idGenerator.buildHandleId(node.id, 'output', 0),
    target: node.id,
    targetHandle: idGenerator.buildHandleId(node.id, 'input', 0),
  };
  const edgeFlows = Object.create(null);
  edgeFlows[edge.id] = 1;
  const result = propagator.propagateTemperatures([node], [edge], edgeFlows, {});

  assert.equal(Object.hasOwn(result.inputTemps, node.id), true);
  assert.equal(Object.getPrototypeOf(result.inputTemps), null);
  assert.equal(Object.getPrototypeOf(result.inputTemps[node.id]), null);
  assert.equal(Object.hasOwn(result.edgeTemps, edge.id), true);
  assert.equal(Object.getPrototypeOf(result.edgeTemps), null);
  assert.equal(Object.getPrototypeOf(result.temperatureOverrides), null);
});

test('temperature propagation reports the iteration cap for a nonconvergent special recipe', () => {
  const recipeId = fixtureIds.thermal;
  installDriftingTemperatureRecipe();

  const node = recipeNode('drifting-steam', recipeId);
  const edge = {
    id: 'self-edge',
    source: node.id,
    sourceHandle: idGenerator.buildHandleId(node.id, 'output', 0),
    target: node.id,
    targetHandle: idGenerator.buildHandleId(node.id, 'input', 0),
  };
  const result = propagator.propagateTemperatures([node], [edge], { [edge.id]: 1 }, {});

  assert.equal(result.converged, false);
  assert.equal(result.iterationsRun, propagator.MAX_TEMPERATURE_PROPAGATION_ITERATIONS);
  assert.equal(result.loops.length, 1);
  assert.equal(result.loops[0].converged, false);
  assert.equal(result.loops[0].reason, 'iteration-limit');
});

test('pipeline diagnostics are committed into flow results and stale graph or database versions fail the commit guard', () => {
  installDriftingTemperatureRecipe();
  const node = recipeNode('steam-pipeline', fixtureIds.thermal);
  const edge = {
    id: 'pipeline-self-edge',
    source: node.id,
    sourceHandle: idGenerator.buildHandleId(node.id, 'output', 0),
    target: node.id,
    targetHandle: idGenerator.buildHandleId(node.id, 'input', 0),
  };
  const result = solverPipeline.solveFlowPipeline([node], [edge], {});
  const graphVersion = 11;
  const dataDbVersion = 7;

  assert.equal(result.temperatureDiagnostics.converged, false);
  assert.equal(result.temperatureDiagnostics.propagation.limitReached, true);
  assert.equal(result.temperatureDiagnostics.propagation.loops.length, 1);
  assert.equal(result.temperatureDiagnostics.propagation.loops[0].reason, 'iteration-limit');
  assert.equal(result.temperatureDiagnostics.coupling.converged, true);
  assert.equal(result.temperatureDiagnostics.coupling.limitReached, false);

  const beforeStaleCommit = resultStore.useFlowResultStore.getState();
  assert.equal(
    flowSolverHook.commitFlowSolverResultIfCurrent(
      result,
      graphVersion,
      dataDbVersion,
      graphVersion + 1,
      dataDbVersion,
    ),
    false,
  );
  assert.equal(
    flowSolverHook.commitFlowSolverResultIfCurrent(
      result,
      graphVersion,
      dataDbVersion,
      graphVersion,
      dataDbVersion + 1,
    ),
    false,
  );
  assert.equal(
    resultStore.useFlowResultStore.getState().temperatureDiagnostics,
    beforeStaleCommit.temperatureDiagnostics,
  );
  assert.equal(
    flowSolverHook.commitFlowSolverResultIfCurrent(
      result,
      graphVersion,
      dataDbVersion,
      graphVersion,
      dataDbVersion,
    ),
    true,
  );

  const committed = resultStore.useFlowResultStore.getState();
  assert.deepEqual(committed.temperatureDiagnostics, result.temperatureDiagnostics);
  assert.equal(committed.temperatureDiagnostics.propagation.converged, false);
  assert.equal(committed.temperatureDiagnostics.propagation.limitReached, true);
  assert.equal(committed.temperatureDiagnostics.propagation.loops[0].reason, 'iteration-limit');
  assert.equal(committed.graphVersion, graphVersion);
  assert.equal(committed.dataDbVersion, dataDbVersion);
  assert.equal(
    freshness.areFlowResultVersionsCurrent(
      graphVersion,
      dataDbVersion,
      graphVersion,
      dataDbVersion,
    ),
    true,
  );
  assert.equal(
    freshness.areFlowResultVersionsCurrent(
      graphVersion,
      dataDbVersion,
      graphVersion + 1,
      dataDbVersion,
    ),
    false,
  );
  assert.equal(
    freshness.areFlowResultVersionsCurrent(
      graphVersion,
      dataDbVersion,
      graphVersion,
      dataDbVersion + 1,
    ),
    false,
  );
});

test('temperature coupling reports its pass limit and version-current diagnostics remain nonconverged', () => {
  const recipeId = fixtureIds.thermal;
  installAlternatingTemperatureCouplingRecipe();
  const nodes = [
    recipeNode('coupled-hot-source', recipeId, { role: 'hot-source' }),
    recipeNode('coupled-cold-source', recipeId, { role: 'cold-source' }),
    recipeNode('coupled-switch', recipeId, { role: 'switch' }),
  ];
  const edges = [
    {
      id: 'coupled-cold-to-switch',
      source: 'coupled-cold-source',
      sourceHandle: idGenerator.buildHandleId('coupled-cold-source', 'output', 0),
      target: 'coupled-switch',
      targetHandle: idGenerator.buildHandleId('coupled-switch', 'input', 0),
    },
    {
      id: 'coupled-hot-to-switch',
      source: 'coupled-hot-source',
      sourceHandle: idGenerator.buildHandleId('coupled-hot-source', 'output', 0),
      target: 'coupled-switch',
      targetHandle: idGenerator.buildHandleId('coupled-switch', 'input', 0),
    },
  ];
  const result = solverPipeline.solveFlowPipeline(nodes, edges, {});
  const diagnostics = result.temperatureDiagnostics;
  const graphVersion = 21;
  const dataDbVersion = 8;

  assert.equal(
    diagnostics.coupling.converged,
    false,
    JSON.stringify({
      diagnostics,
      edgeFlows: result.edgeFlows,
      inputTemps: result.inputTemps,
      switchRecipe: result.nodeRecipes['coupled-switch'],
    }),
  );
  assert.equal(diagnostics.coupling.passesRun, diagnostics.coupling.passLimit);
  assert.equal(diagnostics.coupling.limitReached, true);
  assert.equal(diagnostics.converged, false);

  assert.equal(
    flowSolverHook.commitFlowSolverResultIfCurrent(
      result,
      graphVersion,
      dataDbVersion,
      graphVersion,
      dataDbVersion,
    ),
    true,
  );
  const committed = resultStore.useFlowResultStore.getState();
  assert.equal(committed.graphVersion, graphVersion);
  assert.equal(committed.dataDbVersion, dataDbVersion);
  assert.equal(committed.temperatureDiagnostics.coupling.converged, false);
  assert.equal(committed.temperatureDiagnostics.coupling.passesRun, diagnostics.coupling.passLimit);
  assert.equal(
    flowSolverHook.commitFlowSolverResultIfCurrent(
      result,
      graphVersion,
      dataDbVersion,
      graphVersion + 1,
      dataDbVersion,
    ),
    false,
  );
  assert.equal(
    resultStore.useFlowResultStore.getState().temperatureDiagnostics,
    committed.temperatureDiagnostics,
  );
});

test('numeric validators reject non-finite values while preserving the machine cost sentinel', () => {
  for (const value of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN]) {
    const product = {
      id: 'p_phase3_validation',
      name: 'Validation product',
      sell_price: value,
      rp_multiplier: 1,
      type: 'Item',
    };
    assert.ok(
      validation.validateProduct(product).errors.some((error) => error.field === 'sell_price'),
    );
    assert.ok(
      validation
        .validateProduct({ ...product, sell_price: 1, rp_multiplier: value })
        .errors.some((error) => error.field === 'rp_multiplier'),
    );
  }

  const validProduct = {
    id: 'p_shc_validation',
    name: 'SHC validation product',
    sell_price: 0,
    rp_multiplier: 1,
    type: 'Fluid',
    shc: 25,
  };
  assert.equal(validation.validateProduct(validProduct).valid, true);
  for (const shc of [0, -1, Number.POSITIVE_INFINITY, Number.NaN]) {
    assert.ok(
      validation
        .validateProduct({ ...validProduct, shc })
        .errors.some((error) => error.field === 'shc'),
    );
  }

  const machine = machines.find((entry) => Number.isFinite(entry.cost) && entry.cost > 0);
  assert.ok(machine);
  assert.equal(validation.validateMachine(machine, researchIds, machineIds).valid, true);
  assert.equal(
    validation.validateMachine(
      { ...machine, cost: Number.POSITIVE_INFINITY },
      researchIds,
      machineIds,
    ).valid,
    true,
  );
  assert.equal(
    validation.validateMachine({ ...machine, cost: 'infinity' }, researchIds, machineIds).valid,
    true,
  );
  for (const value of [Number.NEGATIVE_INFINITY, Number.NaN]) {
    assert.ok(
      validation
        .validateMachine({ ...machine, cost: value }, researchIds, machineIds)
        .errors.some((error) => error.field === 'cost'),
    );
  }

  const recipe = syntheticValidationRecipe();
  const recipeValidation = validation.validateRecipe(recipe, productIds, machineIds);
  assert.equal(recipeValidation.valid, true, JSON.stringify(recipeValidation.errors));

  const zeroRatePorts = {
    ...recipe,
    inputs: recipe.inputs.map((input, index) =>
      index === 0 ? { ...input, quantity: 0, allowZeroQuantity: true } : input,
    ),
    outputs: recipe.outputs.map((output, index) =>
      index === 0 ? { ...output, quantity: 0, allowZeroQuantity: true } : output,
    ),
  };
  assert.equal(validation.validateRecipe(zeroRatePorts, productIds, machineIds).valid, true);
  assert.ok(
    validation
      .validateRecipe(
        {
          ...zeroRatePorts,
          inputs: zeroRatePorts.inputs.map((input, index) =>
            index === 0 ? { ...input, allowZeroQuantity: false } : input,
          ),
        },
        productIds,
        machineIds,
      )
      .errors.some((error) => error.field === 'inputs[0].quantity'),
  );

  const emptyPortMappings = {
    ...recipe,
    inputs: recipe.inputs.map((input) => ({
      ...input,
      port_ids: [],
    })),
    outputs: recipe.outputs.map((output) => ({
      ...output,
      port_ids: [],
    })),
  };

  assert.equal(validation.validateRecipe(emptyPortMappings, productIds, machineIds).valid, true);

  const mappedRecipe = {
    ...recipe,
    inputs: recipe.inputs.map((input, index) =>
      index === 0 ? { ...input, port_ids: ['test-input-port'] } : input,
    ),
    outputs: recipe.outputs.map((output, index) =>
      index === 0 ? { ...output, port_ids: ['test-output-port'] } : output,
    ),
  };

  assert.equal(validation.validateRecipe(mappedRecipe, productIds, machineIds).valid, true);

  const invalidInputPortIds = {
    ...recipe,
    inputs: recipe.inputs.map((input, index) =>
      index === 0 ? { ...input, port_ids: 'test-input-port' } : input,
    ),
  };

  assert.ok(
    validation
      .validateRecipe(invalidInputPortIds, productIds, machineIds)
      .errors.some((error) => error.field === 'inputs[0].port_ids'),
  );

  const invalidOutputPortIds = {
    ...recipe,
    outputs: recipe.outputs.map((output, index) =>
      index === 0 ? { ...output, port_ids: [''] } : output,
    ),
  };

  assert.ok(
    validation
      .validateRecipe(invalidOutputPortIds, productIds, machineIds)
      .errors.some((error) => error.field === 'outputs[0].port_ids[0]'),
  );
  for (const field of ['cycle_time', 'power_use', 'pollution']) {
    for (const value of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN]) {
      assert.ok(
        validation
          .validateRecipe({ ...recipe, [field]: value }, productIds, machineIds)
          .errors.some((error) => error.field === field),
      );
    }
  }

  const nestedRecipeFields = [
    ['inputs[0].quantity', (value) => ({ inputs: [{ ...recipe.inputs[0], quantity: value }] })],
    ['outputs[0].quantity', (value) => ({ outputs: [{ ...recipe.outputs[0], quantity: value }] })],
    [
      'outputs[0].temperature',
      (value) => ({ outputs: [{ ...recipe.outputs[0], temperature: value }] }),
    ],
    [
      'powerEffects[0].power_use',
      (value) => ({ powerEffects: [{ power_type: 'MV', power_use: value }] }),
    ],
  ];
  for (const [field, update] of nestedRecipeFields) {
    for (const value of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN]) {
      assert.ok(
        validation
          .validateRecipe({ ...recipe, ...update(value) }, productIds, machineIds)
          .errors.some((error) => error.field === field),
      );
    }
  }

  const validResearch = researches.find((entry) => entry.prerequisites.length === 0);
  assert.ok(validResearch);
  for (const value of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN]) {
    assert.ok(
      validation
        .validateResearch({ ...validResearch, rp_cost: value }, researchIds)
        .errors.some((error) => error.field === 'rp_cost'),
    );
  }
});

test('recipe and research references are checked while optional fields and text prerequisites remain valid', () => {
  const recipe = syntheticValidationRecipe();
  const research = researches.find((entry) => entry.prerequisites.length === 0);
  assert.ok(recipe);
  assert.ok(research);

  const missingProduct = {
    ...recipe,
    inputs: [{ ...recipe.inputs[0], product_id: 'p_missing_phase3' }],
  };
  assert.ok(
    validation
      .validateRecipe(missingProduct, productIds, machineIds)
      .errors.some((error) => error.field === 'inputs[0].product_id'),
  );

  const invalidDependency = {
    ...recipe,
    inputs: [
      {
        ...recipe.inputs[0],
        flowDependencies: [{ sourceInputIndex: 4, coefficient: Number.POSITIVE_INFINITY }],
      },
    ],
  };
  const dependencyErrors = validation.validateRecipe(
    invalidDependency,
    productIds,
    machineIds,
  ).errors;
  assert.ok(dependencyErrors.some((error) => error.field.endsWith('.sourceInputIndex')));
  assert.ok(dependencyErrors.some((error) => error.field.endsWith('.coefficient')));

  const optionalInput = {
    ...recipe,
    inputs: [{ ...recipe.inputs[0], flowDependencies: undefined, pollutionPerFlow: undefined }],
  };
  const optionalValidation = validation.validateRecipe(optionalInput, productIds, machineIds);
  assert.equal(optionalValidation.valid, true, JSON.stringify(optionalValidation.errors));
  assert.equal(
    validation.validateRecipe(
      { ...recipe, inputs: [{ product_id: 'any_fluid', quantity: 1 }] },
      productIds,
      machineIds,
    ).valid,
    true,
  );

  const textPrerequisite = { ...research, prerequisites: ['Sell 1 validation item'] };
  assert.equal(validation.validateResearch(textPrerequisite, researchIds).valid, true);
  const unresolvedPrerequisite = { ...research, prerequisites: ['s_missing_phase3'] };
  assert.ok(
    validation
      .validateResearch(unresolvedPrerequisite, researchIds)
      .errors.some((error) => error.field === 'prerequisites[0]'),
  );
});

test('duplicate identifiers are reported with both database context and record indexes', () => {
  const result = validation.validateFullDatabase(
    [...products, { ...products[0] }],
    machines,
    recipes,
    researches,
  );

  assert.equal(result.valid, false);
  assert.ok(
    result.productErrors.some((entry) =>
      entry.errors.some((error) => /Duplicate product ID/.test(error.message)),
    ),
  );

  const duplicateCases = [
    ['machines', 'machineErrors', 'Duplicate machine ID'],
    ['recipes', 'recipeErrors', 'Duplicate recipe ID'],
    ['researches', 'researchErrors', 'Duplicate research ID'],
  ];
  for (const [recordsKey, errorsKey, expectedMessage] of duplicateCases) {
    const database = { products, machines, recipes, researches };
    const records = database[recordsKey];
    const duplicateDatabase = {
      products: recordsKey === 'products' ? [...records, { ...records[0] }] : products,
      machines: recordsKey === 'machines' ? [...records, { ...records[0] }] : machines,
      recipes: recordsKey === 'recipes' ? [...records, { ...records[0] }] : recipes,
      researches: recordsKey === 'researches' ? [...records, { ...records[0] }] : researches,
    };
    const duplicateResult = validation.validateFullDatabase(
      duplicateDatabase.products,
      duplicateDatabase.machines,
      duplicateDatabase.recipes,
      duplicateDatabase.researches,
    );
    assert.ok(
      duplicateResult[errorsKey].some((entry) =>
        entry.errors.some((error) => error.message.includes(expectedMessage)),
      ),
      expectedMessage,
    );
  }

  assert.deepEqual(validation.findDuplicateIdentifiers(['product:a', 'product:a', 'machine:a']), [
    { id: 'product:a', index: 1, firstIndex: 0 },
  ]);
});

test('special recipe contexts keep manual settings separate from effective temperatures', async () => {
  const recipeId = fixtureIds.thermal;
  const baseRecipe = makeRecipeData();
  const originalSpecialRecipe = makeSpecialRecipe(fixtureIds.thermal);
  let lastComputeContext;

  const specialRecipe = {
    ...originalSpecialRecipe,
    settings: {
      inlet_a: {
        type: 'number',
        label: 'Inlet A',
        default: 18,
        min: 0,
        max: 200,
        dynamicLabel: (_settings, _globalSettings, context) =>
          `Inlet A: ${context.temperatures[0]}`,
      },
      inlet_b: { type: 'number', label: 'Inlet B', default: 18, min: 0, max: 300 },
      temperature_limit: {
        type: 'number',
        label: 'Temperature limit',
        default: 500,
        min: 0,
        getMax: (_settings, _globalSettings, context) => (context?.temperatures[0] ?? 0) + 100,
      },
    },
    thermal: {
      inlets: { 0: 'inlet_a', 1: 'inlet_b' },
      requirements: {
        0: { min: 0, max: 200 },
        1: { min: ({ temperatures }) => (temperatures[0] ?? 0) + 10, max: 300 },
      },
    },
    compatibilityAliases: [
      {
        id: 'r_synthetic_temperature_alias',
        name: 'Synthetic Temperature Alias',
        defaultSettings: { inlet_a: 35, inlet_b: 45, temperature_limit: 90 },
      },
    ],
    getAutocompleteInputTemperatureRange: (_settings, inputIndex, _productId, context) =>
      inputIndex === 1 ? { min: (context.temperatures[0] ?? 0) + 10, max: 300 } : null,
    compute: (context) => {
      lastComputeContext = context;
      return {
        ...baseRecipe,
        inputs: [
          { product_id: fixtureIds.otherFluid, quantity: 1 },
          { product_id: fixtureIds.fluid, quantity: 1 },
        ],
        outputs: [
          {
            ...baseRecipe.outputs[0],
            temperature: (context.temperatures[0] ?? 0) + (context.temperatures[1] ?? 0),
          },
        ],
      };
    },
  };
  const overrides = [
    {
      id: makeDataOverrideId('special_recipe', recipeId, '1.0'),
      data: specialRecipe,
    },
  ];
  lookup.rebuildActiveDatabase([
    ...fixtureOverrides(makeDataOverrideId).filter((row) => row.id !== overrides[0].id),
    ...overrides,
  ]);

  const settings = { inlet_a: 25, inlet_b: 40, temperature_limit: 500 };
  const resolved = lookup.resolveActiveRecipe(
    recipeId,
    settings,
    'context-test',
    {
      resolveProduct: () => '',
      hasConnection: (_side, index) => index === 0,
    },
    {
      temperatureInputOverrides: { 0: 250 },
      suppressStoreTemperatureOverrides: true,
      gameVersion: '1.0',
      globalSettings: { gameVersion: '1.0' },
    },
  );

  assert.ok(resolved);
  const directComputeContext = lastComputeContext;
  assert.deepEqual(directComputeContext.settings, {
    inlet_a: 25,
    inlet_b: 40,
    temperature_limit: 350,
  });
  assert.deepEqual(directComputeContext.temperatures, { 0: 250, 1: 40 });
  assert.equal(resolved.outputs[0].temperature, 290);
  assert.deepEqual(settings, { inlet_a: 25, inlet_b: 40, temperature_limit: 500 });
  assert.equal(
    specialRecipe.settings.inlet_a.dynamicLabel(
      {},
      {},
      {
        researchInfrastructure: {},
        temperatures: directComputeContext.temperatures,
        helpers: directComputeContext.helpers,
      },
    ),
    'Inlet A: 250',
  );

  const autocomplete = await viteServer.ssrLoadModule('/src/solver/autocomplete.ts');
  assert.deepEqual(
    autocomplete.resolveAutocompleteInputTemperatureRange(
      recipeId,
      settings,
      1,
      fixtureIds.fluid,
      '1.0',
      {
        0: 250,
        1: 40,
      },
    ),
    { min: 260, max: 300 },
  );

  const alias = lookup.resolveActiveRecipe(
    'r_synthetic_temperature_alias',
    {},
    undefined,
    undefined,
    { gameVersion: '1.0', suppressStoreTemperatureOverrides: true },
  );
  assert.ok(
    alias,
    JSON.stringify({
      registeredAlias: Boolean(registry.getSpecialRecipe('r_synthetic_temperature_alias', '1.0')),
      databaseAlias: Boolean(lookup.getRecipe('r_synthetic_temperature_alias', '1.0')),
      aliases: registry
        .getAllSpecialRecipeCompatibilityAliases('1.0')
        .map((recipe) => recipe.base.id)
        .filter((id) => id.includes('synthetic')),
    }),
  );
  assert.equal(alias.id, 'r_synthetic_temperature_alias');
  assert.equal(alias.version, '1.0');

  lookup.rebuildActiveDatabase(fixtureOverrides(makeDataOverrideId));
});

test('thermal bounds can depend on another connected inlet temperature', () => {
  const recipeId = fixtureIds.thermal;
  const baseRecipe = makeRecipeData();
  const originalSpecialRecipe = makeSpecialRecipe(fixtureIds.thermal);

  registry.setSpecialRecipeOverrides([
    {
      id: makeDataOverrideId('special_recipe', recipeId, '1.0'),
      data: {
        ...originalSpecialRecipe,
        settings: {
          role: {
            type: 'select',
            label: 'Role',
            default: 'target',
            options: [
              { label: 'Source A', value: 'source-a' },
              { label: 'Source B', value: 'source-b' },
              { label: 'Target', value: 'target' },
            ],
          },
          source_temperature: { type: 'number', label: 'Source temperature', default: 18 },
          inlet_a: { type: 'number', label: 'Inlet A', default: 18, min: 0, max: 200 },
          inlet_b: { type: 'number', label: 'Inlet B', default: 18, min: 0, max: 300 },
        },
        thermal: {
          inlets: { 0: 'inlet_a', 1: 'inlet_b' },
          requirements: {
            0: { min: 0, max: 200 },
            1: { min: ({ temperatures }) => (temperatures[0] ?? 0) + 10, max: 300 },
          },
        },
        compute: ({ settings, temperatures }) => {
          if (settings.role === 'source-a' || settings.role === 'source-b') {
            return {
              ...baseRecipe,
              inputs: [],
              outputs: [
                {
                  product_id: fixtureIds.otherFluid,
                  quantity: 1,
                  temperature: settings.source_temperature,
                },
              ],
            };
          }
          return {
            ...baseRecipe,
            inputs: [
              { product_id: fixtureIds.otherFluid, quantity: 1 },
              { product_id: fixtureIds.fluid, quantity: 1 },
            ],
            outputs: [
              {
                product_id: fixtureIds.fluid,
                quantity: 1,
                temperature: (temperatures[0] ?? 0) + (temperatures[1] ?? 0),
              },
            ],
          };
        },
      },
    },
  ]);

  const sourceA = recipeNode(
    'source-a',
    recipeId,
    { role: 'source-a', source_temperature: 50 },
    '1.0',
  );
  const sourceB = recipeNode(
    'source-b',
    recipeId,
    { role: 'source-b', source_temperature: 55 },
    '1.0',
  );
  const target = recipeNode(
    'thermal-target',
    recipeId,
    { role: 'target', inlet_a: 18, inlet_b: 18 },
    '1.0',
  );
  const edges = [
    {
      id: 'source-a-to-target',
      source: sourceA.id,
      sourceHandle: idGenerator.buildHandleId(sourceA.id, 'output', 0),
      target: target.id,
      targetHandle: idGenerator.buildHandleId(target.id, 'input', 0),
    },
    {
      id: 'source-b-to-target',
      source: sourceB.id,
      sourceHandle: idGenerator.buildHandleId(sourceB.id, 'output', 0),
      target: target.id,
      targetHandle: idGenerator.buildHandleId(target.id, 'input', 1),
    },
  ];
  const result = propagator.propagateTemperatures([sourceA, sourceB, target], edges, {
    'source-a-to-target': 1,
    'source-b-to-target': 1,
  });

  assert.equal(result.inputTemps[target.id][0], 50);
  assert.equal(result.inputTemps[target.id][1], 55);
  assert.deepEqual(
    result.temperatureInputLimitViolations.filter((violation) => violation.nodeId === target.id),
    [{ nodeId: target.id, inputIndex: 1, temperature: 55, min: 60, max: 300 }],
  );
  assert.equal(result.temperatureOverrides[target.id][0], 50);
  assert.equal(result.temperatureOverrides[target.id][1], 55);
  registry.setSpecialRecipeOverrides([]);
});
