import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import 'fake-indexeddb/auto';
import { createServer } from 'vite';

const viteServer = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true },
  appType: 'custom',
});
const lookup = await viteServer.ssrLoadModule('/src/data/lookup.ts');
await lookup.initializeDatabase();
const versionManifest = await viteServer.ssrLoadModule('/src/data/versionManifest.ts');
const { DEFAULT_GAME_VERSION, makeDataOverrideId } = await viteServer.ssrLoadModule(
  '/src/data/gameVersions.ts',
);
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

after(async () => {
  registry.setSpecialRecipeOverrides([]);
  await viteServer.close();
});

const products = lookup.getDefaultProducts();
const machines = lookup.getDefaultMachines();
const recipes = lookup.getDefaultRecipes();
const researches = lookup.getDefaultResearches();
const productIds = new Set(products.map((product) => product.id));
const machineIds = new Set(machines.map((machine) => machine.id));
const researchIds = new Set(researches.map((research) => research.id));

function recipeNode(id, recipeId, settings = {}, gameVersion) {
  return {
    id,
    type: 'recipe',
    position: { x: 0, y: 0 },
    data: { recipeId, machineCount: 1, settings, ...(gameVersion ? { gameVersion } : {}) },
  };
}

function installDriftingSteamRecipe() {
  const recipeId = 'r_steam_turbine_01';
  const baseRecipe = lookup.getRecipe(recipeId);
  const originalSpecialRecipe = registry.getSpecialRecipe(recipeId);
  assert.ok(baseRecipe);
  assert.ok(originalSpecialRecipe);

  registry.setSpecialRecipeOverrides([
    {
      id: makeDataOverrideId('special_recipe', recipeId, DEFAULT_GAME_VERSION),
      data: {
        ...originalSpecialRecipe,
        settings: {
          drift_temp: { type: 'number', label: 'Drift temperature', default: 18 },
        },
        inputTemperatureSettings: { 0: 'drift_temp' },
        compute: (settings) => ({
          ...baseRecipe,
          inputs: [{ product_id: 'p_steam', quantity: 1 }],
          outputs: [
            {
              ...baseRecipe.outputs[0],
              product_id: 'p_steam',
              quantity: 1,
              temperature: Number(settings.drift_temp) + 1,
            },
          ],
        }),
      },
    },
  ]);
}

function installAffineSteamTemperatureRecipe(machineCountThermalEffect = 0) {
  const recipeId = 'r_steam_turbine_01';
  const baseRecipe = lookup.getRecipe(recipeId);
  const originalSpecialRecipe = registry.getSpecialRecipe(recipeId);
  assert.ok(baseRecipe);
  assert.ok(originalSpecialRecipe);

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
        inputTemperatureSettings: { 0: 'loop_temp' },
        compute: (settings, _globalSettings, _nodeId, helpers) => {
          const isSource = settings.role === 'source';
          return {
            ...baseRecipe,
            inputs: isSource ? [] : [{ product_id: 'p_steam', quantity: 1 }],
            outputs: [
              {
                ...baseRecipe.outputs[0],
                product_id: 'p_steam',
                quantity: isSource ? 1 : 1 + Number(settings.loop_temp) / 1000,
                temperature: isSource
                  ? 200 + machineCountThermalEffect * (helpers?.machineCount ?? 1)
                  : Number(settings.loop_temp) * 0.5 +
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

function installOscillatingSteamRecipe() {
  const recipeId = 'r_steam_turbine_01';
  const baseRecipe = lookup.getRecipe(recipeId);
  const originalSpecialRecipe = registry.getSpecialRecipe(recipeId);
  assert.ok(baseRecipe);
  assert.ok(originalSpecialRecipe);

  registry.setSpecialRecipeOverrides([
    {
      id: makeDataOverrideId('special_recipe', recipeId, DEFAULT_GAME_VERSION),
      data: {
        ...originalSpecialRecipe,
        settings: {
          ...originalSpecialRecipe.settings,
          loop_temp: { type: 'number', label: 'Loop temperature', default: 18 },
        },
        inputTemperatureSettings: { 0: 'loop_temp' },
        compute: (settings) => ({
          ...baseRecipe,
          inputs: [{ product_id: 'p_steam', quantity: 1 }],
          outputs: [
            {
              ...baseRecipe.outputs[0],
              product_id: 'p_steam',
              quantity: 1,
              temperature: 200 - Number(settings.loop_temp),
            },
          ],
        }),
      },
    },
  ]);
}

function installAlternatingTemperatureCouplingRecipe() {
  const recipeId = 'r_steam_turbine_01';
  const baseRecipe = lookup.getRecipe(recipeId);
  const originalSpecialRecipe = registry.getSpecialRecipe(recipeId);
  assert.ok(baseRecipe);
  assert.ok(originalSpecialRecipe);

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
        inputTemperatureSettings: { 0: 'loop_temp' },
        compute: (settings) => {
          if (settings.role === 'hot-source') {
            return {
              ...baseRecipe,
              inputs: [],
              outputs: [{ product_id: 'p_steam', quantity: 1, temperature: 100 }],
            };
          }
          if (settings.role === 'cold-source') {
            return {
              ...baseRecipe,
              inputs: [],
              outputs: [{ product_id: 'p_steam', quantity: 1, temperature: 18 }],
            };
          }
          return {
            ...baseRecipe,
            inputs: [
              {
                product_id: 'p_steam',
                quantity: Number(settings.loop_temp) < 50 ? 1.75 : 1.25,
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
  const node = recipeNode('steam', 'r_steam_turbine_01');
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
  installAffineSteamTemperatureRecipe();
  const recipeId = 'r_steam_turbine_01';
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

test('temperature propagation accepts connected temperatures above the old gas input caps', () => {
  installAffineSteamTemperatureRecipe(400);
  const source = recipeNode(
    'out-of-range-source',
    'r_steam_turbine_01',
    { role: 'source' },
    DEFAULT_GAME_VERSION,
  );
  const target = recipeNode(
    'bounded-temperature-input',
    'r_gas_compressor_01',
    {},
    DEFAULT_GAME_VERSION,
  );
  const edge = {
    id: 'out-of-range-temperature-edge',
    source: source.id,
    sourceHandle: idGenerator.buildHandleId(source.id, 'output', 0),
    target: target.id,
    targetHandle: idGenerator.buildHandleId(target.id, 'input', 0),
  };
  const result = propagator.propagateTemperatures([source, target], [edge], { [edge.id]: 1 });

  assert.equal(result.converged, true);
  assert.deepEqual(result.temperatureInputLimitViolations, []);
  assert.equal(result.inputTemps[target.id][0], 600);
  assert.equal(result.settingsOverrides[target.id].input_temp, 600);
  assert.deepEqual(result.loops, []);
});

test('temperature propagation converges a damped thermal loop and reports its members', () => {
  installAffineSteamTemperatureRecipe();
  const node = recipeNode('stable-loop', 'r_steam_turbine_01', { role: 'loop' });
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
  installOscillatingSteamRecipe();
  const node = recipeNode('oscillating-loop', 'r_steam_turbine_01');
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
  installAffineSteamTemperatureRecipe();
  const recipeId = 'r_steam_turbine_01';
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

test('gas compression and heat-exchanger feedback loop converges within the iteration limit', () => {
  const nodes = [
    recipeNode('gas-compressor', 'r_gas_compressor_01', {}, '1.1'),
    recipeNode(
      'heat-exchanger-a',
      'r_boiler_02',
      { stream_a_product: 'p_pressurized_nitrogen', stream_a_flow: 12 },
      '1.1',
    ),
    recipeNode('turbo-expander', 'r_turbo_expander_01', {}, '1.1'),
    recipeNode(
      'heat-exchanger-b',
      'r_boiler_02',
      { stream_a_product: 'p_pressurized_nitrogen', stream_a_flow: 12 },
      '1.1',
    ),
  ];
  const connections = [
    ['compressor-to-exchanger-a', 'gas-compressor', 0, 'heat-exchanger-a', 0],
    ['exchanger-a-to-exchanger-b', 'heat-exchanger-a', 0, 'heat-exchanger-b', 0],
    ['exchanger-b-to-expander', 'heat-exchanger-b', 0, 'turbo-expander', 0],
    ['expander-to-compressor', 'turbo-expander', 0, 'gas-compressor', 0],
  ];
  const edges = connections.map(([id, source, sourceIndex, target, targetIndex]) => ({
    id,
    source,
    sourceHandle: idGenerator.buildHandleId(source, 'output', sourceIndex),
    target,
    targetHandle: idGenerator.buildHandleId(target, 'input', targetIndex),
  }));
  nodes[0].data.machineCount = 4;

  const result = solverPipeline.solveFlowPipeline(nodes, edges, { gameVersion: '1.1' });
  const thermalDiagnostics = result.temperatureDiagnostics.propagation;

  assert.equal(result.temperatureDiagnostics.converged, true);
  assert.equal(thermalDiagnostics.loops.length, 1);
  assert.equal(thermalDiagnostics.loops[0].converged, true);
  assert.ok(thermalDiagnostics.loops[0].iterationsRun < thermalDiagnostics.iterationLimit);
  assert.equal(result.edgeFlows['compressor-to-exchanger-a'], 12);
  assert.equal(result.edgeFlows['expander-to-compressor'], 120);
  assert.ok(Math.abs(result.edgeTemps['compressor-to-exchanger-a'] - 83.5811) < 1e-3);
  assert.ok(Math.abs(result.edgeTemps['expander-to-compressor'] + 98.6959) < 1e-3);
  assert.equal(
    result.nodeRecipes['gas-compressor'].outputs[0].temperature,
    result.edgeTemps['compressor-to-exchanger-a'],
  );
  assert.equal(
    result.nodeRecipes['turbo-expander'].outputs[0].temperature,
    result.edgeTemps['expander-to-compressor'],
  );
});

test('recirculating heat-exchanger feedback converges above the old gas input caps', () => {
  const nodes = [
    recipeNode('gas-compressor', 'r_gas_compressor_01', {}, '1.1'),
    recipeNode(
      'heat-exchanger-a',
      'r_boiler_02',
      { stream_a_product: 'p_pressurized_nitrogen', stream_a_flow: 12 },
      '1.1',
    ),
    recipeNode('turbo-expander', 'r_turbo_expander_01', {}, '1.1'),
    recipeNode(
      'heat-exchanger-b',
      'r_boiler_02',
      { stream_a_product: 'p_pressurized_nitrogen', stream_a_flow: 12 },
      '1.1',
    ),
  ];
  const connections = [
    ['compressor-to-exchanger-a', 'gas-compressor', 0, 'heat-exchanger-a', 0],
    ['expander-to-compressor', 'turbo-expander', 0, 'gas-compressor', 0],
    ['exchanger-a-to-exchanger-b-a', 'heat-exchanger-a', 0, 'heat-exchanger-b', 0],
    ['exchanger-a-to-exchanger-b-b', 'heat-exchanger-a', 1, 'heat-exchanger-b', 1],
    ['exchanger-b-to-expander', 'heat-exchanger-b', 0, 'turbo-expander', 0],
    ['exchanger-b-to-exchanger-a-b', 'heat-exchanger-b', 1, 'heat-exchanger-a', 1],
  ];
  const edges = connections.map(([id, source, sourceIndex, target, targetIndex]) => ({
    id,
    source,
    sourceHandle: idGenerator.buildHandleId(source, 'output', sourceIndex),
    target,
    targetHandle: idGenerator.buildHandleId(target, 'input', targetIndex),
  }));
  nodes[0].data.machineCount = 4;

  const result = solverPipeline.solveFlowPipeline(nodes, edges, { gameVersion: '1.1' });
  const propagation = result.temperatureDiagnostics.propagation;
  const [loop] = propagation.loops;

  assert.equal(result.temperatureDiagnostics.converged, true);
  assert.equal(propagation.limitReached, false);
  assert.equal(loop.converged, true);
  assert.deepEqual(propagation.temperatureInputLimitViolations, []);
  assert.ok(loop.iterationsRun < propagation.iterationLimit);
  assert.ok(loop.iterationsRun < 300);
  assert.ok(result.inputTemps['turbo-expander'][0] > 501.999);
  assert.equal(
    result.nodeRecipes['turbo-expander'].outputs[0].temperature,
    result.edgeTemps['expander-to-compressor'],
  );
});

test('candidate machine counts recalculate temperature-dependent recipes against candidate flows', () => {
  installAffineSteamTemperatureRecipe(2);
  const recipeId = 'r_steam_turbine_01';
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
  const recipe = recipes.find(
    (candidate) =>
      !registry.getSpecialRecipe(candidate.id) &&
      candidate.inputs.length > 0 &&
      candidate.outputs.length > 0,
  );
  assert.ok(recipe);
  const node = recipeNode('__proto__', recipe.id);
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
  assert.equal(Object.getPrototypeOf(result.settingsOverrides), null);
});

test('temperature propagation reports the iteration cap for a nonconvergent special recipe', () => {
  const recipeId = 'r_steam_turbine_01';
  installDriftingSteamRecipe();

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
  installDriftingSteamRecipe();
  const node = recipeNode('steam-pipeline', 'r_steam_turbine_01');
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
  const recipeId = 'r_steam_turbine_01';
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

  const recipe = recipes.find((entry) => entry.id === 'r_steam_turbine_01');
  assert.ok(recipe);
  assert.equal(validation.validateRecipe(recipe, productIds, machineIds).valid, true);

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
  const recipe = recipes.find((entry) => entry.id === 'r_steam_turbine_01');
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
  assert.equal(validation.validateRecipe(optionalInput, productIds, machineIds).valid, true);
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

test('natural gas well boosters calculate partial production, power, and consumption', () => {
  const computeWell = (recipeId, settings = {}) =>
    lookup.resolveActiveRecipe(recipeId, settings, undefined, undefined, {
      gameVersion: '1.1',
    });

  const base = computeWell('r_natural_gas_well_01');
  assert.equal(base.outputs[0].quantity, 30);
  assert.equal(base.power_use, 45000);
  assert.deepEqual(base.inputs, []);

  const nitrogen = computeWell('r_natural_gas_well_02', {
    fluid_booster: 'p_nitrogen',
    fluid_input_per_second: 20,
  });
  assert.equal(nitrogen.outputs[0].quantity, 50);
  assert.equal(nitrogen.power_use, 78750);
  assert.equal(nitrogen.inputs[0].quantity, 20);

  const quantizedNitrogen = computeWell('r_natural_gas_well_02', {
    fluid_booster: 'p_nitrogen',
    fluid_input_per_second: 10.005,
  });
  assert.ok(Math.abs(quantizedNitrogen.outputs[0].quantity - 40.01) < 1e-10);
  assert.equal(quantizedNitrogen.power_use, 61891.875);
  assert.equal(quantizedNitrogen.inputs[0].quantity, 10.01);

  const quantizedTie = computeWell('r_natural_gas_well_02', {
    fluid_booster: 'p_nitrogen',
    fluid_input_per_second: 1.005,
  });
  assert.ok(Math.abs(quantizedTie.outputs[0].quantity - 31.01) < 1e-10);
  assert.equal(quantizedTie.inputs[0].quantity, 1.01);

  const partialSand = computeWell('r_natural_gas_well_07', {
    fluid_booster: 'p_nitrogen',
    fluid_input_per_second: 20,
    item_booster: 'p_sand',
    item_input_per_second: 0.5,
  });
  assert.equal(partialSand.outputs[0].quantity, 56.25);
  assert.equal(partialSand.power_use, 118125);
  assert.deepEqual(
    partialSand.inputs.map(({ product_id, quantity }) => ({ product_id, quantity })),
    [
      { product_id: 'p_nitrogen', quantity: 15 },
      { product_id: 'p_sand', quantity: 0.5 },
    ],
  );

  const carriedSandSurplus = computeWell('r_natural_gas_well_07', {
    fluid_booster: 'p_nitrogen',
    fluid_input_per_second: 15,
    item_booster: 'p_sand',
    item_input_per_second: 0.75,
  });
  assert.ok(Math.abs(carriedSandSurplus.outputs[0].quantity - 59.375) < 1e-10);
  assert.equal(carriedSandSurplus.power_use, 137812.5);
  assert.deepEqual(
    carriedSandSurplus.inputs.map(({ product_id, quantity }) => ({ product_id, quantity })),
    [
      { product_id: 'p_nitrogen', quantity: 12.5 },
      { product_id: 'p_sand', quantity: 0.75 },
    ],
  );

  const aggregate = computeWell('r_natural_gas_well_10', {
    fluid_booster: 'p_nitrogen',
    fluid_input_per_second: 10,
    item_booster: 'p_aggregate',
    item_input_per_second: 1,
  });
  assert.equal(aggregate.outputs[0].quantity, 100);
  assert.equal(aggregate.power_use, 123750);
  assert.deepEqual(
    aggregate.inputs.map(({ product_id, quantity }) => ({ product_id, quantity })),
    [
      { product_id: 'p_nitrogen', quantity: 10 },
      { product_id: 'p_aggregate', quantity: 1 },
    ],
  );

  const overlappingAggregate = computeWell('r_natural_gas_well_10', {
    fluid_booster: 'p_nitrogen',
    fluid_input_per_second: 5,
    item_booster: 'p_aggregate',
    item_input_per_second: 0.5,
  });
  assert.ok(Math.abs(overlappingAggregate.outputs[0].quantity - 65) < 1e-10);
  assert.equal(overlappingAggregate.power_use, 84375);
  assert.deepEqual(
    overlappingAggregate.inputs.map(({ product_id, quantity }) => ({ product_id, quantity })),
    [
      { product_id: 'p_nitrogen', quantity: 5 },
      { product_id: 'p_aggregate', quantity: 0.5 },
    ],
  );

  const cappedInput = computeWell('r_natural_gas_well_08', {
    fluid_booster: 'p_pressurized_nitrogen',
    fluid_input_per_second: 2,
    item_booster: 'p_sand',
    item_input_per_second: 1,
  });
  assert.equal(cappedInput.outputs[0].quantity, 93.75);
  assert.equal(cappedInput.power_use, 225000);
  assert.deepEqual(
    cappedInput.inputs.map(({ product_id, quantity }) => ({ product_id, quantity })),
    [
      { product_id: 'p_pressurized_nitrogen', quantity: 1 },
      { product_id: 'p_sand', quantity: 1 },
    ],
  );
});

test('v1.1 natural gas well recipe IDs and legacy input ordering remain compatible', () => {
  const recipesV11 = lookup.getAllRecipes('1.1');
  const computeWell = (recipeId) =>
    lookup.resolveActiveRecipe(recipeId, {}, undefined, undefined, {
      gameVersion: '1.1',
    });

  assert.deepEqual(
    recipesV11
      .filter((recipe) => recipe.machine_id === 'm_natural_gas_well')
      .map((recipe) => recipe.id),
    ['r_natural_gas_well_01'],
  );
  for (let recipeNumber = 2; recipeNumber <= 12; recipeNumber++) {
    const recipeId = `r_natural_gas_well_${String(recipeNumber).padStart(2, '0')}`;
    assert.equal(computeWell(recipeId).id, recipeId, `${recipeId} remains compatible`);
  }

  assert.deepEqual(
    computeWell('r_natural_gas_well_05').inputs.map((input) => input.product_id),
    ['p_sand'],
  );
  assert.deepEqual(
    computeWell('r_natural_gas_well_07').inputs.map((input) => input.product_id),
    ['p_nitrogen', 'p_sand'],
  );
  assert.ok(Math.abs(computeWell('r_natural_gas_well_07').outputs[0].quantity - 62.5) < 1e-10);
});

test('industrial firebox uses fractional cycle times and defaults to Coke Fuel', () => {
  const firebox = registry.getSpecialRecipe('r_industrial_firebox_01', '1.0');
  assert.ok(firebox);
  assert.equal(firebox.settings.fuel_type.default, 'Coke Fuel');

  const missingFuel = firebox.compute({});
  assert.equal(missingFuel.inputs[0].product_id, 'p_coke_fuel');
  assert.equal(missingFuel.name, 'Sulfur Dioxide (Coke Fuel)');
  assert.equal(missingFuel.cycle_time, 1.5);
  assert.equal(missingFuel.inputs[0].quantity, 1.5);

  const invalidFuel = firebox.compute({ fuel_type: 'invalid' });
  assert.equal(invalidFuel.inputs[0].product_id, 'p_coke_fuel');
  assert.equal(invalidFuel.name, 'Sulfur Dioxide (Coke Fuel)');
});

test('Oak Log adds 16/s Sodium Carbonate only to single-fluid-output firebox recipes', () => {
  const computeFirebox = (recipeId) =>
    lookup.resolveActiveRecipe(recipeId, { fuel_type: 'Oak Log' }, undefined, undefined, {
      gameVersion: '1.0',
    });
  const sodiumOutput = (recipe) =>
    recipe.outputs.find((output) => output.product_id === 'p_sodium_carbonate');

  const sulfurDioxide = computeFirebox('r_industrial_firebox_01');
  const sulfurDioxideByproduct = sodiumOutput(sulfurDioxide);
  assert.ok(sulfurDioxideByproduct);
  assert.equal(sulfurDioxide.cycle_time, 56.25);
  assert.equal(sulfurDioxide.inputs[0].quantity, 56.25);
  assert.equal(sulfurDioxideByproduct.quantity / sulfurDioxide.cycle_time, 16);
  assert.equal(sulfurDioxideByproduct.temperature, 18);
  assert.deepEqual(sulfurDioxideByproduct.port_ids, ['m_industrial_firebox_port_1']);

  const waterHeating = computeFirebox('r_industrial_firebox_03');
  assert.equal(sodiumOutput(waterHeating).quantity / waterHeating.cycle_time, 16);

  assert.equal(sodiumOutput(computeFirebox('r_industrial_firebox_02')), undefined);
  assert.equal(sodiumOutput(computeFirebox('r_industrial_firebox_06')), undefined);
});
