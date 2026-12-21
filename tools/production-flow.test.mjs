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
const boilerV10 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.0/special_recipes/boiler.ts',
);
const steamCondenserV10 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.0/special_recipes/steam_condenser.ts',
);
const boilerV11 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.1/special_recipes/boiler.ts',
);
const electricWaterHeaterV11 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.1/special_recipes/electric_water_heater.ts',
);
const electricRadiatorV11 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.1/special_recipes/electric_radiator.ts',
);
const crudeOilSeparatorV11 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.1/special_recipes/crude_oil_separator.ts',
);
const gasCryogenicPlantV11 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.1/special_recipes/gas_cryogenic_plant.ts',
);
const gasCompressorV11 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.1/special_recipes/gas_compressor.ts',
);
const turboExpanderV11 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.1/special_recipes/turbo_expander.ts',
);
const coalPowerPlantV11 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.1/special_recipes/coal_power_plant.ts',
);
const festiveCoalPowerPlantV11 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.1/special_recipes/festive_coal_power_plant.ts',
);
const modularTurbineV11 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.1/special_recipes/modular_turbine.ts',
);
const heatExchangerV11 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.1/special_recipes/heat_exchanger.ts',
);
const foundryV11 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.1/special_recipes/foundry.ts',
);
const verticalHeatExchangerV11 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.1/special_recipes/vertical_heat_exchanger.ts',
);
const nuclearPowerPlantV10 = await viteServer.ssrLoadModule(
  '/src/data/versions/1.0/special_recipes/nuclear_power_plant.ts',
);
const gasThermodynamicsV11 = await viteServer.ssrLoadModule('/src/utils/gasThermodynamics.ts');
const solverPipeline = await viteServer.ssrLoadModule('/src/solver/solverPipeline.ts');
const flowSolver = await viteServer.ssrLoadModule('/src/solver/flowSolver.ts');
const temperaturePropagator = await viteServer.ssrLoadModule(
  '/src/solver/temperaturePropagator.ts',
);
const idGenerator = await viteServer.ssrLoadModule('/src/utils/idGenerator.ts');
const precision = await viteServer.ssrLoadModule('/src/utils/precision.ts');
const registry = await viteServer.ssrLoadModule('/src/data/registry.ts');
const recipeNodeVersion = await viteServer.ssrLoadModule('/src/utils/recipeNodeVersion.ts');
const flowStore = await viteServer.ssrLoadModule('/src/stores/useFlowStore.ts');
const flowResultStore = await viteServer.ssrLoadModule('/src/stores/useFlowResultStore.ts');
const dashboardStore = await viteServer.ssrLoadModule('/src/stores/useDashboardStore.ts');
const globalSettingsStore = await viteServer.ssrLoadModule('/src/stores/useGlobalSettingsStore.ts');
const uiStore = await viteServer.ssrLoadModule('/src/stores/useUIStore.ts');
const dataStore = await viteServer.ssrLoadModule('/src/stores/useDataStore.ts');

after(async () => {
  registry.setSpecialRecipeOverrides([]);
  flowSolver.clearFlowCache();
  await viteServer.close();
});

function recipeNode(id, recipeId, settings = {}, machineCount = 1) {
  return {
    id,
    type: 'recipe',
    position: { x: 0, y: 0 },
    data: { recipeId, machineCount, settings },
  };
}

function itemSpawner(id, quantity, productId = 'p_oak_log') {
  return recipeNode(id, 'r_item_spawner_01', { product_id: productId, quantity });
}

function fluidSpawner(id, quantity, productId = 'p_water') {
  return recipeNode(id, 'r_fluid_spawner_01', {
    product_id: productId,
    quantity,
    temperature: 18,
  });
}

function paperMill(id) {
  return recipeNode(id, 'r_paper_mill_01');
}

function edge(id, source, target, targetInputIndex = 0, sourceOutputIndex = 0) {
  return {
    id,
    source,
    sourceHandle: idGenerator.buildHandleId(source, 'output', sourceOutputIndex),
    target,
    targetHandle: idGenerator.buildHandleId(target, 'input', targetInputIndex),
  };
}

function solve(nodes, edges) {
  flowSolver.clearFlowCache();
  return solverPipeline.solveFlowPipeline(nodes, edges, {});
}

function publishDashboardSnapshot(nodes, edges, snapshot) {
  const graphVersion = 42;
  flowStore.useFlowStore.setState({ nodes, edges, graphVersion });
  flowResultStore.useFlowResultStore.setState({
    results: snapshot.results,
    edgeFlows: snapshot.edgeFlows,
    edgeTemps: snapshot.edgeTemps,
    inputTemps: snapshot.inputTemps,
    resolvedProducts: snapshot.resolvedProducts,
    nodeRecipes: snapshot.nodeRecipes,
    graphVersion,
    dataDbVersion: dataStore.useDataStore.getState().dbVersion,
    temperatureDiagnostics: snapshot.temperatureDiagnostics,
  });
  globalSettingsStore.useGlobalSettingsStore.setState({
    settings: {
      ...globalSettingsStore.useGlobalSettingsStore.getState().settings,
      gameVersion: '1.1',
    },
  });
  uiStore.useUIStore.setState({ isExtendedMinimized: false, rateMode: 'second' });
  dashboardStore.useDashboardStore.getState().recompute();
}

function assertRatesEquivalent(actual, expected, context) {
  assert.ok(
    precision.areRatesEquivalent(actual, expected),
    `${context}: expected ${expected}, received ${actual}`,
  );
}

test('boiler coolant fluid setting controls its linked input and output in both versions', () => {
  const connectedHelpers = {
    hasConnection: (side, index) =>
      (side === 'input' && index === 1) || (side === 'output' && index === 0),
    resolveProduct: () => 'p_filtered_water',
  };

  for (const boiler of [boilerV10, boilerV11]) {
    const specialRecipe = boiler.boiler_standard;
    assert.equal(specialRecipe.settings.coolant_fluid.default, 'p_water');
    assert.equal(specialRecipe.settings.coolant_fluid.productType, 'Fluid');

    const defaultRecipe = specialRecipe.compute({ enable_coolant: 'yes' });
    assert.equal(defaultRecipe.inputs[1].product_id, 'p_water');
    assert.equal(defaultRecipe.outputs[0].product_id, 'p_water');

    const selectedRecipe = specialRecipe.compute(
      { enable_coolant: 'yes', coolant_fluid: 'p_distilled_water' },
      undefined,
      undefined,
      connectedHelpers,
    );
    assert.equal(selectedRecipe.inputs[1].product_id, 'p_distilled_water');
    assert.equal(selectedRecipe.outputs[0].product_id, 'p_distilled_water');
    assert.equal(selectedRecipe.inputs[1].product_link_id, 'coolant');
    assert.equal(selectedRecipe.outputs[0].product_link_id, 'coolant');
  }
});

test('1.1 standard boiler uses its thermal capacity without a heat-loss setting', () => {
  assert.equal(boilerV11.BoilerCapacity, 300_000);
  assert.equal(boilerV11.boiler_standard.settings.heat_loss, undefined);

  const settings = { enable_coolant: 'yes', coolant_temp: 240, water_temp: 18 };
  const recipe = boilerV11.boiler_standard.compute(settings);
  const recipeWithLegacyHeatLoss = boilerV11.boiler_standard.compute({
    ...settings,
    heat_loss: 100,
  });
  assert.deepEqual(recipe.outputs, recipeWithLegacyHeatLoss.outputs);
});

test('1.0 steam condenser coolant flow controls water use and condensation temperatures', () => {
  const condenser = steamCondenserV10.steam_condenser_01;
  assert.equal(condenser.settings.coolant_flow.default, 800);
  assert.equal(condenser.settings.coolant_flow.min, 0);
  assert.equal(condenser.settings.coolant_flow.max, 800);

  const fullFlow = condenser.compute({
    coolant_temp: 21,
    steam_temp: 198,
    steam_flow: 24000,
    coolant_flow: 800,
  });
  const reducedFlow = condenser.compute({
    coolant_temp: 21,
    steam_temp: 198,
    steam_flow: 24000,
    coolant_flow: 400,
  });
  assert.equal(fullFlow.inputs[0].quantity, 800);
  assert.equal(fullFlow.outputs[0].quantity, 800);
  assert.equal(reducedFlow.inputs[0].quantity, 400);
  assert.equal(reducedFlow.outputs[0].quantity, 400);
  assert.ok(reducedFlow.outputs[1].temperature > fullFlow.outputs[1].temperature);
  assert.ok(Math.abs(reducedFlow.outputs[1].temperature - 3558 / 43) < 1e-10);

  const noCoolant = condenser.compute({
    coolant_temp: 21,
    steam_temp: 198,
    steam_flow: 24000,
    coolant_flow: 0,
  });
  assert.equal(noCoolant.inputs[0].quantity, 0);
  assert.equal(noCoolant.outputs[0].quantity, 0);
  assert.equal(noCoolant.inputs[1].quantity, 0);
  assert.equal(noCoolant.outputs[1].quantity, 0);
});

test('1.1 product SHC data drives the standard boiler and heat-exchanger calculations', () => {
  const expectedShc = {
    p_water: 4180,
    p_distilled_water: 4180,
    p_filtered_water: 4180,
    p_contaminated_water: 4180,
    p_exhaust: 350,
    p_nitrogen: 104,
    p_hydrogen: 102.17,
    p_helium: 74.14,
    p_pressurized_nitrogen: 1040,
    p_pressurized_hydrogen: 1021.7,
    p_pressurized_helium: 741.4,
    p_steam: 139.3333333333,
    p_low_pressure_steam: 139.3333333333,
    p_high_pressure_steam: 139.3333333333,
    p_methane: 55,
    p_tail_gas: 50,
    p_crude_oil: 25,
    p_lng: 25,
  };

  for (const [productId, shc] of Object.entries(expectedShc)) {
    assert.equal(lookup.getProduct(productId, '1.1')?.shc, shc, `${productId} product SHC`);
    assert.equal(
      boilerV11.getCoolantProperties(productId).heatCapacity,
      shc,
      `${productId} heat-exchanger SHC`,
    );
  }

  const recipe = boilerV11.boiler_heat_exchanger.compute({
    stream_a_product: 'p_water',
    stream_a_flow: 10,
    stream_b_product: 'p_nitrogen',
    stream_b_flow: 10,
    temperature_a: 100,
    temperature_b: 18,
  });
  const expected = boilerV11.calculateBoilerHeatExchanger(100, 10, 4180, 18, 10, 104);
  assert.ok(Math.abs(recipe.outputs[0].temperature - expected.outputTemperatureA) < 0.01);
  assert.ok(Math.abs(recipe.outputs[1].temperature - expected.outputTemperatureB) < 0.01);

  assert.equal(lookup.getProduct('p_water', '1.0')?.shc, undefined);
  assert.equal(lookup.getProduct('p_crude_oil', '1.0')?.shc, undefined);
});

test('1.1 electric water heater output is power-limited and respects inlet temperature', () => {
  const compute = (recipe, targetTemperature, inputTemperature) =>
    recipe.compute({ target_temperature: targetTemperature, input_temperature: inputTemperature });

  const cases = [
    [electricWaterHeaterV11.electric_water_heater_01, 200, 18, 4_564_560, 200, 'MV'],
    [electricWaterHeaterV11.electric_water_heater_02, 300, 18, 6_000_000, 257.23, 'MV'],
    [electricWaterHeaterV11.electric_water_heater_03, 350, 18, 8_326_560, 350, 'HV'],
  ];

  for (const [specialRecipe, target, input, power, output, powerType] of cases) {
    const recipe = compute(specialRecipe, target, input);
    assert.equal(recipe.power_use, power);
    assert.equal(recipe.outputs[0].temperature, output);
    assert.equal(recipe.power_type, powerType);
  }

  const warmWater = compute(electricWaterHeaterV11.electric_water_heater_01, 200, 100);
  assert.equal(warmWater.power_use, 2_508_000);
  assert.equal(warmWater.outputs[0].temperature, 200);

  const aboveTarget = compute(electricWaterHeaterV11.electric_water_heater_01, 200, 225);
  assert.equal(aboveTarget.power_use, 0);
  assert.equal(aboveTarget.outputs[0].temperature, 225);

  const warmFor300 = compute(electricWaterHeaterV11.electric_water_heater_01, 300, 250);
  assert.equal(warmFor300.power_use, 1_254_000);
  assert.equal(warmFor300.outputs[0].temperature, 300);
});

test('1.1 electric water heater uses the connected fluid temperature', () => {
  const source = fluidSpawner('source', 6);
  source.data.gameVersion = '1.1';
  source.data.settings.temperature = 250;
  const heater = recipeNode('heater', 'r_electric_water_heater_01', {
    target_temperature: 300,
    input_temperature: 18,
  });
  heater.data.gameVersion = '1.1';
  const edges = [edge('source-to-heater', 'source', 'heater')];

  const warmInputSnapshot = solve([source, heater], edges);
  const warmInputRecipe = warmInputSnapshot.nodeRecipes.heater;
  assert.equal(warmInputRecipe.power_use, 1_254_000);
  assert.equal(warmInputRecipe.outputs[0].temperature, 300);

  source.data.settings.temperature = 320;
  const aboveTargetSnapshot = solve([source, heater], edges);
  const aboveTargetRecipe = aboveTargetSnapshot.nodeRecipes.heater;
  assert.equal(aboveTargetRecipe.power_use, 0);
  assert.equal(aboveTargetRecipe.outputs[0].temperature, 320);
});

test('1.1 electric radiator uses configured fluid and flow for fitted passive and powered cooling', () => {
  const helpersFor = (productId, side, rate) => ({
    resolveProduct: () => productId,
    hasConnection: (candidateSide) => candidateSide === side,
    getConnectedRate: () => rate,
    getConnectionOrder: () => 0,
    machineCount: 1,
  });

  const passiveWater = electricRadiatorV11.electric_radiator_01.compute(
    { fluid_product: 'p_water', flow_rate: 6, input_temperature: 350 },
    undefined,
    undefined,
    helpersFor('p_water', 'input', 6),
  );
  const poweredWater = electricRadiatorV11.electric_radiator_02.compute({
    fluid_product: 'p_water',
    flow_rate: 6,
    input_temperature: 350,
  });

  assert.equal(passiveWater.inputs[0].product_id, 'p_water');
  assert.equal(passiveWater.outputs[0].product_id, 'p_water');
  assert.equal(passiveWater.inputs[0].quantity, 6);
  assert.equal(passiveWater.outputs[0].quantity, 6);
  assert.equal(passiveWater.power_use, 0);
  assert.ok(Math.abs(passiveWater.outputs[0].temperature - 289.99) < 0.01);
  assert.equal(poweredWater.power_use, 250_000);
  assert.ok(Math.abs(poweredWater.outputs[0].temperature - 24.154) < 0.1);

  const waterSamples = [
    [electricRadiatorV11.electric_radiator_01, 6, 350, 289.99],
    [electricRadiatorV11.electric_radiator_01, 9, 257.3, 227.52],
    [electricRadiatorV11.electric_radiator_01, 12, 200, 182.73],
    [electricRadiatorV11.electric_radiator_02, 6, 257.3, 22.44],
    [electricRadiatorV11.electric_radiator_02, 9, 350, 41.27],
    [electricRadiatorV11.electric_radiator_02, 12, 200, 42.79],
  ];
  for (const [recipeDefinition, flowRate, inputTemperature, expectedTemperature] of waterSamples) {
    const recipe = recipeDefinition.compute({
      fluid_product: 'p_water',
      flow_rate: flowRate,
      input_temperature: inputTemperature,
    });
    assert.ok(
      Math.abs(recipe.outputs[0].temperature - expectedTemperature) < 0.3,
      `${recipe.name} at ${flowRate} L/s: expected ${expectedTemperature}°C, got ${recipe.outputs[0].temperature}°C`,
    );
  }

  const gasSamples = [
    ['p_pressurized_nitrogen', 120, 350, 348.67],
    ['p_pressurized_nitrogen', 12, 299.97, 288.9],
    ['p_pressurized_nitrogen', 24, 299.94, 294.35],
    ['p_pressurized_hydrogen', 24, 299.94, 294.25],
    ['p_pressurized_helium', 24, 299.94, 292.13],
  ];
  for (const [productId, flowRate, inputTemperature, expectedTemperature] of gasSamples) {
    const recipe = electricRadiatorV11.electric_radiator_01.compute({
      fluid_product: productId,
      flow_rate: flowRate,
      input_temperature: inputTemperature,
    });
    assert.equal(recipe.inputs[0].product_id, productId);
    assert.equal(recipe.outputs[0].product_id, productId);
    assert.equal(recipe.inputs[0].quantity, flowRate);
    assert.equal(recipe.outputs[0].quantity, flowRate);
    assert.ok(
      Math.abs(recipe.outputs[0].temperature - expectedTemperature) < 0.15,
      `${productId} at ${flowRate} L/s: expected ${expectedTemperature}°C, got ${recipe.outputs[0].temperature}°C`,
    );
  }

  const cappedNitrogen = electricRadiatorV11.electric_radiator_01.compute(
    {
      fluid_product: 'p_pressurized_nitrogen',
      flow_rate: 200,
      input_temperature: 350,
    },
    undefined,
    undefined,
    helpersFor('p_water', 'input', 1),
  );
  assert.equal(cappedNitrogen.inputs[0].quantity, 120);
  assert.equal(cappedNitrogen.outputs[0].quantity, 120);

  const configuredWater = electricRadiatorV11.electric_radiator_01.compute(
    { fluid_product: 'p_water', flow_rate: 6, input_temperature: 350 },
    undefined,
    undefined,
    helpersFor('p_pressurized_helium', 'output', 90),
  );
  assert.equal(configuredWater.inputs[0].product_id, 'p_water');
  assert.equal(configuredWater.inputs[0].quantity, 6);
});

test('recipe selector seeds and distributes boiler and radiator stream rates', () => {
  const defaultBoiler = lookup.resolveActiveRecipe('r_boiler_02', {}, undefined, undefined, {
    gameVersion: '1.1',
  });
  assert.equal(defaultBoiler.inputs[0].product_id, 'p_pressurized_nitrogen');
  assert.ok(Math.abs(defaultBoiler.inputs[0].quantity - 90_000 / 1040) < 1e-10);
  assert.equal(defaultBoiler.inputs[1].product_id, 'p_water');
  assert.ok(Math.abs(defaultBoiler.inputs[1].quantity - 90_000 / 4180) < 1e-10);

  const heliumCases = [
    [30, 1, 30],
    [140, 2, 70],
    [280, 3, 280 / 3],
  ];
  for (const [requestedRate, expectedMachineCount, expectedPerMachineRate] of heliumCases) {
    const configuration = boilerV11.boiler_heat_exchanger.configureRecipeSelector(
      'p_pressurized_helium',
      requestedRate,
    );
    assert.equal(configuration.machineCount, expectedMachineCount);
    assert.equal(configuration.settings.stream_a_product, 'p_pressurized_helium');
    assert.ok(Math.abs(configuration.settings.stream_a_flow - expectedPerMachineRate) < 1e-10);
  }

  const productSearchConfiguration = boilerV11.boiler_heat_exchanger.configureRecipeSelector(
    'p_pressurized_helium',
    null,
  );
  assert.equal(productSearchConfiguration.machineCount, 1);
  assert.ok(Math.abs(productSearchConfiguration.settings.stream_a_flow - 90_000 / 741.4) < 1e-10);
  assert.equal(boilerV11.boiler_heat_exchanger.autocompleteOutputTemperatureDependsOnInputs, true);

  const autocompleteBoilerConfiguration = boilerV11.boiler_heat_exchanger.sizeAutocompleteSettings(
    {
      stream_a_product: 'p_pressurized_helium',
      stream_a_flow: 120,
      stream_b_product: 'p_water',
      stream_b_flow: 21.53,
    },
    { requiredOutputRates: [140, 0], machineCount: 1 },
  );
  assert.equal(autocompleteBoilerConfiguration.machineCount, 2);
  assert.equal(autocompleteBoilerConfiguration.settings.stream_a_flow, 70);
  assert.equal(autocompleteBoilerConfiguration.settings.stream_b_flow, 21.53);

  const radiatorCases = [
    [30, 1, 30],
    [140, 2, 70],
    [280, 3, 280 / 3],
  ];
  for (const [requestedRate, expectedMachineCount, expectedPerMachineRate] of radiatorCases) {
    const configuration = electricRadiatorV11.electric_radiator_01.configureRecipeSelector(
      'p_pressurized_helium',
      requestedRate,
    );
    assert.equal(configuration.machineCount, expectedMachineCount);
    assert.equal(configuration.settings.fluid_product, 'p_pressurized_helium');
    assert.ok(Math.abs(configuration.settings.flow_rate - expectedPerMachineRate) < 1e-10);
  }
  assert.equal(
    electricRadiatorV11.electric_radiator_01.autocompleteOutputTemperatureDependsOnInputs,
    true,
  );
  const autocompleteRadiatorConfiguration =
    electricRadiatorV11.electric_radiator_01.sizeAutocompleteSettings(
      { fluid_product: 'p_pressurized_helium', flow_rate: 120 },
      { requiredOutputRates: [140], machineCount: 1 },
    );
  assert.equal(autocompleteRadiatorConfiguration.machineCount, 2);
  assert.equal(autocompleteRadiatorConfiguration.settings.flow_rate, 70);
});

test('1.1 electric radiator uses connected inlet temperature and flow in the solver', () => {
  const source = fluidSpawner('radiator-source', 6);
  source.data.gameVersion = '1.1';
  source.data.settings.temperature = 350;

  const radiator = recipeNode('radiator', 'r_electric_radiator_01', {
    fluid_product: 'p_water',
    flow_rate: 6,
    input_temperature: 18,
  });
  radiator.data.gameVersion = '1.1';

  const snapshot = solve(
    [source, radiator],
    [edge('source-to-radiator', 'radiator-source', 'radiator')],
  );
  const recipe = snapshot.nodeRecipes.radiator;

  assert.equal(snapshot.temperatureDiagnostics.converged, true);
  assert.equal(snapshot.inputTemps.radiator[0], 350);
  assert.equal(recipe.inputs[0].product_id, 'p_water');
  assert.equal(recipe.inputs[0].quantity, 6);
  assert.equal(recipe.outputs[0].quantity, 6);
  assert.ok(Math.abs(recipe.outputs[0].temperature - 289.99) < 0.01);
  assert.equal(
    snapshot.edgeTemps['source-to-radiator'],
    snapshot.nodeRecipes['radiator-source'].outputs[0].temperature,
  );
});

test('linked thermal recipes use per-machine flow during temperature propagation', () => {
  const radiatorSource = fluidSpawner('radiator-source-counted', 12);
  radiatorSource.data.gameVersion = '1.1';
  radiatorSource.data.settings.temperature = 350;
  const radiator = recipeNode(
    'radiator-counted',
    'r_electric_radiator_01',
    {
      fluid_product: 'p_water',
      flow_rate: 6,
      input_temperature: 18,
    },
    2,
  );
  radiator.data.gameVersion = '1.1';
  const radiatorProbe = recipeNode('radiator-probe', 'r_electric_radiator_01', {
    fluid_product: 'p_water',
    flow_rate: 6,
    input_temperature: 18,
  });
  radiatorProbe.data.gameVersion = '1.1';
  const radiatorEdges = [
    edge('radiator-source-to-counted', 'radiator-source-counted', 'radiator-counted'),
    edge('radiator-counted-to-probe', 'radiator-counted', 'radiator-probe'),
  ];
  const radiatorTemperatures = temperaturePropagator.propagateTemperatures(
    [radiatorSource, radiator, radiatorProbe],
    radiatorEdges,
    {
      'radiator-source-to-counted': 12,
      'radiator-counted-to-probe': 12,
    },
  );
  assert.ok(
    Math.abs(radiatorTemperatures.inputTemps['radiator-probe'][0] - 289.99) < 0.01,
    'two radiators should each cool 6 L/s when the linked stream carries 12 L/s total',
  );

  const waterSource = fluidSpawner('boiler-water-source-counted', 12);
  waterSource.data.gameVersion = '1.1';
  waterSource.data.settings.temperature = 100;
  const nitrogenSource = fluidSpawner('boiler-nitrogen-source-counted', 12, 'p_nitrogen');
  nitrogenSource.data.gameVersion = '1.1';
  nitrogenSource.data.settings.temperature = 18;
  const boiler = recipeNode(
    'boiler-counted',
    'r_boiler_02',
    {
      stream_a_product: 'p_water',
      stream_a_flow: 6,
      stream_b_product: 'p_nitrogen',
      stream_b_flow: 6,
      temperature_a: 18,
      temperature_b: 18,
    },
    2,
  );
  boiler.data.gameVersion = '1.1';
  const boilerProbe = recipeNode('boiler-probe', 'r_boiler_02', {
    stream_a_product: 'p_water',
    stream_a_flow: 6,
    stream_b_product: 'p_nitrogen',
    stream_b_flow: 6,
    temperature_a: 18,
    temperature_b: 18,
  });
  boilerProbe.data.gameVersion = '1.1';
  const boilerEdges = [
    edge('water-to-counted-boiler', 'boiler-water-source-counted', 'boiler-counted', 0),
    edge('nitrogen-to-counted-boiler', 'boiler-nitrogen-source-counted', 'boiler-counted', 1),
    edge('counted-boiler-to-probe', 'boiler-counted', 'boiler-probe', 0, 0),
  ];
  const boilerTemperatures = temperaturePropagator.propagateTemperatures(
    [waterSource, nitrogenSource, boiler, boilerProbe],
    boilerEdges,
    {
      'water-to-counted-boiler': 12,
      'nitrogen-to-counted-boiler': 12,
      'counted-boiler-to-probe': 12,
    },
  );
  const expectedWaterOutlet = boilerV11.calculateBoilerHeatExchanger(
    100,
    6,
    4180,
    18,
    6,
    104,
  ).outputTemperatureA;
  assert.ok(
    Math.abs(boilerTemperatures.inputTemps['boiler-probe'][0] - expectedWaterOutlet) < 0.02,
    'boiler_02 should calculate its water outlet using 6 L/s per machine',
  );
});

test('crude oil separator is static in 1.0 and scales its 1.1 output with feed temperature', () => {
  const recipeId = 'r_crude_oil_separator_01';
  const v10Recipe = lookup.getRecipe(recipeId, '1.0');
  const v11Recipe = lookup.getRecipe(recipeId, '1.1');

  assert.ok(v10Recipe);
  assert.equal(registry.getSpecialRecipe(recipeId, '1.0'), undefined);
  assert.ok(v11Recipe);
  assert.equal(registry.getSpecialRecipe(recipeId, '1.1')?.settings.input_temperature.default, 600);
  assert.equal(v11Recipe.inputs[0].product_id, 'p_crude_oil');
  assert.deepEqual(
    crudeOilSeparatorV11.crude_oil_separator_01
      .compute({ input_temperature: 549 })
      .outputs.map((output) => Number(output.quantity.toFixed(5))),
    [0.64125, 0.285, 0.31579],
  );
  assert.deepEqual(
    crudeOilSeparatorV11.crude_oil_separator_01
      .compute({ input_temperature: 600 })
      .outputs.map((output) => Number(output.quantity.toFixed(5))),
    [0.675, 0.3, 0.3],
  );
});

test('v1.1 gas cryogenic plant keeps recipe identities fixed to coldbox ranges', () => {
  const expectedRecipes = [
    ['r_gas_cryogenic_plant_01', 'p_water-free_gas', -45, 'nitrogen', -195],
    ['r_gas_cryogenic_plant_02', 'p_water-free_gas', -95, 'nitrogen', -195],
    ['r_gas_cryogenic_plant_03', 'p_water-free_gas', -160, 'nitrogen', -195],
    ['r_gas_cryogenic_plant_04', 'p_tail_gas', -114.9, 'hydrogen', -218],
    ['r_gas_cryogenic_plant_05', 'p_tail_gas', -145.19, 'hydrogen', -218],
    ['r_gas_cryogenic_plant_06', 'p_methane', -161.9, 'hydrogen', -218],
    ['r_gas_cryogenic_plant_07', 'p_methane', -185.66, 'hydrogen', -218],
  ];

  assert.equal(gasCryogenicPlantV11.gas_cryogenic_plant_recipes.length, expectedRecipes.length);

  for (const [
    recipeId,
    inputProductId,
    targetTemperature,
    coolingMethod,
    coolantTemperature,
  ] of expectedRecipes) {
    const specialRecipe = gasCryogenicPlantV11.gas_cryogenic_plant_recipes.find(
      (recipe) => recipe.id === recipeId,
    );
    assert.ok(specialRecipe, `${recipeId} should be registered as a special recipe`);
    assert.equal(specialRecipe.machine_id, 'm_gas_cryogenic_plant');
    assert.equal(specialRecipe.settings.target_coldbox_temperature.default, targetTemperature);
    assert.equal(specialRecipe.settings.cooling_method.default, coolingMethod);
    assert.equal(specialRecipe.settings.coolant_inlet_temperature.default, coolantTemperature);

    const validRecipe = specialRecipe.compute({
      cooling_method: coolingMethod,
      coolant_inlet_temperature: coolantTemperature,
      target_coldbox_temperature: targetTemperature,
      target_gas_flow: 0,
    });
    assert.equal(validRecipe.name, specialRecipe.name);
    assert.equal(validRecipe.cycle_time, 1);
    assert.equal(validRecipe.power_type, 'MV');
    assert.equal(validRecipe.pollution, 0);
    assert.equal(validRecipe.inputs[0].product_id, inputProductId);
    assert.equal(validRecipe.inputs[0].quantity, 0);
    assert.ok(
      validRecipe.outputs
        .filter((output) => output.product_link_id !== 'coolant')
        .every((output) => output.quantity === 0),
    );

    const outsideRange = specialRecipe.compute({
      cooling_method: 'self_cooling',
      target_coldbox_temperature: 18,
      target_gas_flow: 100,
    });
    assert.equal(outsideRange.name, 'Outside recipe range');
    assert.equal(outsideRange.inputs[0].quantity, 0);
    assert.ok(outsideRange.outputs.every((output) => output.quantity === 0));

    assert.ok(lookup.getRecipe(recipeId, '1.1'));
  }
});

test('v1.1 WFG recipes use the refined crossover and warm efficiency threshold', () => {
  const recipe1 = gasCryogenicPlantV11.gas_cryogenic_plant_recipes.find(
    (candidate) => candidate.id === 'r_gas_cryogenic_plant_01',
  );
  const recipe2 = gasCryogenicPlantV11.gas_cryogenic_plant_recipes.find(
    (candidate) => candidate.id === 'r_gas_cryogenic_plant_02',
  );
  const recipe3 = gasCryogenicPlantV11.gas_cryogenic_plant_recipes.find(
    (candidate) => candidate.id === 'r_gas_cryogenic_plant_03',
  );
  assert.ok(recipe1);
  assert.ok(recipe2);
  assert.ok(recipe3);

  const computeAt = (recipe, temperature) =>
    recipe.compute({
      cooling_method: 'nitrogen',
      coolant_inlet_temperature: -195,
      target_coldbox_temperature: temperature,
      target_gas_flow: 0,
    });
  const recipe12Boundary = -69.99168606584635;
  assert.equal(computeAt(recipe2, recipe12Boundary - 0.001).name, recipe2.name);
  assert.equal(computeAt(recipe1, recipe12Boundary + 0.001).name, recipe1.name);
  assert.equal(computeAt(recipe1, recipe12Boundary).name, recipe1.name);
  assert.equal(computeAt(recipe2, recipe12Boundary).name, 'Outside recipe range');

  const recipe3WarmThreshold = -160 + 10.08 * Math.sqrt(-2 * Math.log(0.05));
  assert.equal(computeAt(recipe3, recipe3WarmThreshold).name, recipe3.name);
  assert.equal(computeAt(recipe3, recipe3WarmThreshold + 0.001).name, 'Outside recipe range');
});

test('v1.1 gas cryogenic plant calculates products and linked coolant flows', () => {
  const recipe = gasCryogenicPlantV11.gas_cryogenic_plant_recipes.find(
    (candidate) => candidate.id === 'r_gas_cryogenic_plant_01',
  );
  assert.ok(recipe);

  const result = recipe.compute({
    input_temperature: 18,
    cooling_method: 'nitrogen',
    coolant_inlet_temperature: -195,
    target_coldbox_temperature: -45,
    target_gas_flow: 100,
  });
  const productOutputs = result.outputs.filter((output) => output.product_link_id !== 'coolant');
  const coolantInput = result.inputs.find((input) => input.product_link_id === 'coolant');
  const coolantOutput = result.outputs.find((output) => output.product_link_id === 'coolant');

  assert.deepEqual(
    productOutputs.map((output) => [output.product_id, Number(output.quantity.toFixed(5))]),
    [
      ['p_methane', 15],
      ['p_nitrogen', 1],
      ['p_tail_gas', 44],
    ],
  );
  assert.ok(coolantInput);
  assert.ok(coolantOutput);
  assert.equal(coolantInput.product_id, 'p_nitrogen');
  assert.equal(coolantOutput.product_id, 'p_nitrogen');
  assert.ok(coolantInput.quantity > 0);
  assert.equal(coolantOutput.quantity, coolantInput.quantity);

  const cappedResult = recipe.compute({
    input_temperature: 18,
    cooling_method: 'nitrogen',
    coolant_inlet_temperature: -195,
    target_coldbox_temperature: -45,
    target_gas_flow: 1000,
  });
  assert.ok(cappedResult.inputs[0].quantity < 1000);
  assert.equal(
    cappedResult.outputs.find((output) => output.product_id === 'p_tail_gas').quantity,
    240,
  );
});

test('v1.1 gas cryogenic plant recalculates its output cap at achieved temperature', () => {
  const recipe = gasCryogenicPlantV11.gas_cryogenic_plant_recipes.find(
    (candidate) => candidate.id === 'r_gas_cryogenic_plant_02',
  );
  assert.ok(recipe);

  const result = recipe.compute({
    input_temperature: 18,
    cooling_method: 'hydrogen',
    coolant_inlet_temperature: -180,
    target_coldbox_temperature: -105,
    target_gas_flow: 1000,
  });
  const gasFlow = result.inputs[0].quantity;
  const achievedTemperature = result.outputs.find(
    (output) => output.product_id === 'p_ngl',
  ).temperature;
  const achievedSigma = achievedTemperature >= -95 ? 15.04 : 15.13;
  const achievedEfficiency = Math.exp(-0.5 * ((achievedTemperature + 95) / achievedSigma) ** 2);
  const targetEfficiency = Math.exp(-0.5 * ((-105 + 95) / 15.13) ** 2);
  const achievedFlowCap = 240 / (0.55 * achievedEfficiency);
  const targetFlowCap = 240 / (0.55 * targetEfficiency);

  assert.ok(achievedTemperature > -105);
  assert.ok(gasFlow < targetFlowCap);
  assert.ok(Math.abs(gasFlow - achievedFlowCap) < 1e-8);
  assert.equal(result.outputs.find((output) => output.product_id === 'p_methane').quantity, 240);
});

test('v1.1 Tail Gas recipe 5 warms nitrogen and balances its sensible heat', () => {
  const recipe = gasCryogenicPlantV11.gas_cryogenic_plant_recipes.find(
    (candidate) => candidate.id === 'r_gas_cryogenic_plant_05',
  );
  assert.ok(recipe);

  const result = recipe.compute({
    input_temperature: 8.2,
    cooling_method: 'hydrogen',
    coolant_inlet_temperature: -218,
    target_coldbox_temperature: -145.19,
    target_gas_flow: 100,
  });
  const nitrogenOutput = result.outputs.find((output) => output.product_id === 'p_nitrogen');
  const coolantInput = result.inputs.find((input) => input.product_link_id === 'coolant');

  assert.ok(nitrogenOutput);
  assert.ok(coolantInput);
  assert.equal(nitrogenOutput.quantity, 5);
  assert.equal(nitrogenOutput.temperature, 0.9 * 8.2 + 0.1 * -145.19);
  assert.ok(Math.abs(coolantInput.quantity - 23.404912796898504) < 1e-8);
});

test('v1.1 gas cryogenic plant preserves outputs and adds power in self-cooling mode', () => {
  const recipe = gasCryogenicPlantV11.gas_cryogenic_plant_recipes.find(
    (candidate) => candidate.id === 'r_gas_cryogenic_plant_01',
  );
  assert.ok(recipe);

  const result = recipe.compute({
    input_temperature: 18,
    cooling_method: 'self_cooling',
    target_coldbox_temperature: -45,
    target_gas_flow: 100,
  });

  assert.equal(result.name, recipe.name);
  assert.equal(result.inputs.length, 1);
  assert.ok(result.power_use > 55000);
  assert.deepEqual(
    result.outputs.map((output) => Number(output.quantity.toFixed(5))),
    [15, 1, 44],
  );
  const capacity = Math.min(594750 + 750 * -45, 346000 + 25000 * 100);
  assert.ok(result.power_use <= capacity);
});

test('v1.1 gas cryogenic plant warms the box to satisfy self-cooling capacity', () => {
  const recipe = gasCryogenicPlantV11.gas_cryogenic_plant_recipes.find(
    (candidate) => candidate.id === 'r_gas_cryogenic_plant_01',
  );
  assert.ok(recipe);

  const result = recipe.compute({
    input_temperature: 18,
    cooling_method: 'self_cooling',
    target_coldbox_temperature: -60,
    target_gas_flow: 100,
  });
  const achievedTemperature =
    (result.outputs.find((output) => output.product_id === 'p_methane').temperature - 16.2) / 0.1;
  const efficiency = Math.exp(-0.5 * ((achievedTemperature + 45) / 15.03) ** 2);
  const temperatureDelta = 18 - achievedTemperature;
  const idlePower = Math.max(
    (1000 / 6) * temperatureDelta,
    ((10000 / 3) * temperatureDelta ** 2) / (achievedTemperature + 273.15),
  );
  const gasPower = 25000 + 300 * result.inputs[0].quantity;
  const loadPower = idlePower * (1 + (25 * 1.22 * result.inputs[0].quantity) / 480);
  const expectedPower =
    gasPower + idlePower * (1 + (25 * (0.92 + 0.3 * efficiency) * result.inputs[0].quantity) / 480);
  const capacity = Math.min(
    594750 + 750 * achievedTemperature,
    346000 + 25000 * result.inputs[0].quantity,
  );

  assert.ok(achievedTemperature > -60);
  assert.ok(achievedTemperature < -45);
  assert.ok(result.outputs.find((output) => output.product_id === 'p_methane').quantity > 0);
  assert.ok(gasPower + loadPower <= capacity);
  assert.ok(Math.abs(result.power_use - expectedPower) < 1e-8);
  assert.ok(result.power_use <= capacity);
});

test('v1.1 gas cryogenic plant uses the correct self-cooling branch at -70°C', () => {
  const recipeCases = [
    ['r_gas_cryogenic_plant_02', -70.01, true],
    ['r_gas_cryogenic_plant_02', -69.995, false],
  ];

  for (const [recipeId, temperature, coldBranch] of recipeCases) {
    const recipe = gasCryogenicPlantV11.gas_cryogenic_plant_recipes.find(
      (candidate) => candidate.id === recipeId,
    );
    assert.ok(recipe);
    const result = recipe.compute({
      input_temperature: 18,
      cooling_method: 'self_cooling',
      target_coldbox_temperature: temperature,
      target_gas_flow: 1,
    });
    const efficiency = recipeId.endsWith('_02')
      ? Math.exp(-0.5 * ((temperature + 95) / 15.04) ** 2)
      : Math.exp(-0.5 * ((temperature + 45) / 15.03) ** 2);
    const temperatureDelta = 18 - temperature;
    const idlePower = Math.max(
      (1000 / 6) * temperatureDelta,
      ((10000 / 3) * temperatureDelta ** 2) / (temperature + 273.15),
    );
    const powerFactor = coldBranch ? 1.12 + 0.34 * efficiency : 0.92 + 0.3 * efficiency;
    const expectedPower = 25300 + idlePower * (1 + (25 * powerFactor) / 480);
    const capacity = Math.min(
      594750 + 750 * temperature,
      346000 + 25000 * result.inputs[0].quantity,
    );

    assert.equal(result.name, recipe.name);
    assert.ok(Math.abs(result.power_use - expectedPower) < 1e-8);
    assert.ok(result.power_use <= capacity);
  }
});

test('v1.1 gas cryogenic plant uses connected feed temperature without gating products', () => {
  const source = fluidSpawner('cold-water-free-gas-source', 100, 'p_water-free_gas');
  source.data.gameVersion = '1.1';
  source.data.settings.temperature = -95;
  const plant = recipeNode('cryogenic-plant', 'r_gas_cryogenic_plant_01', {
    input_temperature: 18,
    cooling_method: 'nitrogen',
    coolant_inlet_temperature: -195,
    target_coldbox_temperature: -45,
    target_gas_flow: 100,
  });
  plant.data.gameVersion = '1.1';

  const snapshot = solve(
    [source, plant],
    [edge('source-to-cryogenic-plant', 'cold-water-free-gas-source', 'cryogenic-plant')],
  );
  assert.deepEqual(
    snapshot.nodeRecipes['cryogenic-plant'].outputs
      .filter((output) => output.product_link_id !== 'coolant')
      .map((output) => Number(output.quantity.toFixed(5))),
    [15, 1, 44],
  );
});

test('v1.1 crude oil separator uses connected inlet temperature for its output rates', () => {
  const source = fluidSpawner('hot-crude-source', 1.5, 'p_crude_oil');
  source.data.gameVersion = '1.1';
  const separator = recipeNode('separator', 'r_crude_oil_separator_01', {
    input_temperature: 600,
  });
  separator.data.gameVersion = '1.1';
  const edges = [edge('source-to-separator', 'hot-crude-source', 'separator')];

  source.data.settings.temperature = 549;
  const underTemperatureSnapshot = solve([source, separator], edges);
  assert.deepEqual(
    underTemperatureSnapshot.nodeRecipes.separator.outputs.map((output) =>
      Number(output.quantity.toFixed(5)),
    ),
    [0.64125, 0.285, 0.31579],
  );

  source.data.settings.temperature = 600;
  const hotSnapshot = solve([source, separator], edges);
  assert.deepEqual(
    hotSnapshot.nodeRecipes.separator.outputs.map((output) => Number(output.quantity.toFixed(5))),
    [0.675, 0.3, 0.3],
  );
});

test('1.1 gas compression preserves its 18°C baselines and responds to hot inlet conditions', () => {
  const cases = [
    [
      gasCompressorV11.gas_compressor_01,
      'p_nitrogen',
      'p_pressurized_nitrogen',
      318.47,
      940000,
      400,
    ],
    [
      gasCompressorV11.gas_compressor_02,
      'p_hydrogen',
      'p_pressurized_hydrogen',
      340.02,
      980000,
      400,
    ],
    [gasCompressorV11.gas_compressor_03, 'p_helium', 'p_pressurized_helium', 506.33, 1100000, 395],
  ];

  for (const [
    specialRecipe,
    inputProduct,
    outputProduct,
    baselineTemperature,
    baselinePower,
    hotInputTemperature,
  ] of cases) {
    const baseline = specialRecipe.compute({ input_temp: 18 });
    assert.equal(baseline.inputs[0].product_id, inputProduct);
    assert.equal(baseline.outputs[0].product_id, outputProduct);
    assert.equal(baseline.power_use, baselinePower);
    assert.ok(Math.abs(baseline.outputs[0].temperature - baselineTemperature) < 0.001);

    const hot = specialRecipe.compute({ input_temp: hotInputTemperature });
    assert.ok(hot.outputs[0].temperature > 500);
    assert.ok(hot.outputs[0].temperature > hotInputTemperature);
    assert.ok(Number.isFinite(hot.power_use) && hot.power_use > 0);
    assert.ok(hot.power_use > baselinePower);
  }
});

test('1.1 gas expansion preserves its 18°C baselines and responds to hot inlet conditions', () => {
  const cases = [
    [
      turboExpanderV11.turbo_expander_01,
      'p_pressurized_nitrogen',
      'p_nitrogen',
      -101.2942,
      -1410000,
    ],
    [
      turboExpanderV11.turbo_expander_02,
      'p_pressurized_hydrogen',
      'p_hydrogen',
      -86.74995912354682,
      -1140000,
    ],
    [
      turboExpanderV11.turbo_expander_03,
      'p_pressurized_helium',
      'p_helium',
      -130.7108594048445,
      -1170000,
    ],
  ];

  for (const [
    specialRecipe,
    inputProduct,
    outputProduct,
    baselineTemperature,
    baselinePower,
  ] of cases) {
    const baseline = specialRecipe.compute({ input_temp: 18 });
    assert.equal(baseline.inputs[0].product_id, inputProduct);
    assert.equal(baseline.outputs[0].product_id, outputProduct);
    assert.equal(baseline.power_use, baselinePower);
    assert.ok(Math.abs(baseline.outputs[0].temperature - baselineTemperature) < 0.001);

    const hot = specialRecipe.compute({ input_temp: 500 });
    assert.ok(hot.outputs[0].temperature < 500);
    assert.ok(Number.isFinite(hot.power_use) && hot.power_use < 0);
    assert.ok(Math.abs(hot.power_use) > Math.abs(baselinePower));
  }
});

test('1.1 gas expansion clamps cold output to the gas-specific minimum temperatures', () => {
  const cases = [
    [turboExpanderV11.turbo_expander_01, -195],
    [turboExpanderV11.turbo_expander_02, -250],
    [turboExpanderV11.turbo_expander_03, -268],
  ];

  for (const [specialRecipe, minimumTemperature] of cases) {
    const cold = specialRecipe.compute({ input_temp: -273 });
    assert.equal(cold.outputs[0].temperature, minimumTemperature);
  }
});

test('1.1 gas turbomachinery settings use model and gas-specific temperature ranges', () => {
  assert.equal(turboExpanderV11.turbo_expander_01.settings.input_temp.min, -273.15);
  assert.equal(turboExpanderV11.turbo_expander_01.settings.input_temp.max, 5726.85);
  assert.equal(gasCompressorV11.gas_compressor_01.settings.input_temp.min, -195);
  assert.equal(gasCompressorV11.gas_compressor_02.settings.input_temp.min, -250);
  assert.equal(gasCompressorV11.gas_compressor_03.settings.input_temp.min, -268);
  assert.equal(gasCompressorV11.gas_compressor_03.settings.input_temp.max, 2000);
});

test('1.1 gas turbomachinery power scales with volumetric flow and heat-capacity tier', () => {
  const nitrogen = gasThermodynamicsV11.gasThermodynamicProperties.nitrogen;
  const compressorCalibration = {
    referenceInputTemperatureC: 18,
    inputQuantity: 30,
    outputQuantity: 3,
    baselinePower: 940000,
    referenceShc: 104,
    baselineOutputTemperature: 318.47,
  };
  const expanderCalibration = {
    referenceInputTemperatureC: 18,
    inputQuantity: 12,
    outputQuantity: 120,
    baselinePower: 1410000,
    referenceShc: 1040,
    baselineOutputTemperature: -101.2942,
    minimumOutputTemperature: -195,
  };
  const compressor = gasThermodynamicsV11.calculateGasCompression(
    nitrogen,
    compressorCalibration,
    18,
    compressorCalibration.referenceShc,
    compressorCalibration.inputQuantity * 2,
  );
  const expander = gasThermodynamicsV11.calculateGasExpansion(
    nitrogen,
    expanderCalibration,
    18,
    expanderCalibration.referenceShc * 2,
  );

  assert.equal(compressor.powerUse, compressorCalibration.baselinePower * 2);
  assert.equal(expander.powerUse, -expanderCalibration.baselinePower * 2);
});

test('1.1 coal power plants use editable rates, temperatures, and HV consumption', () => {
  const blank = coalPowerPlantV11.coal_power_plant_01.compute({});
  assert.deepEqual(
    blank.inputs.map((input) => input.quantity),
    [0, 0],
  );
  assert.deepEqual(
    blank.outputs.map((output) => output.quantity),
    [0, 0],
  );
  assert.equal(blank.power_use, 0);

  const settings = {
    coal_flow: 2,
    water_flow: 120,
    exhaust_flow: 4,
    output_water_temperature: 180,
    exhaust_temperature: 400,
    hv_power_consumption_mmf: 0.25,
  };
  const standard = coalPowerPlantV11.coal_power_plant_01.compute(settings);
  const festive = festiveCoalPowerPlantV11.festive_coal_power_plant_01.compute(settings);

  assert.equal(standard.inputs[0].quantity, 2);
  assert.equal(standard.inputs[1].quantity, 120);
  assert.equal(standard.outputs[0].quantity, 120);
  assert.equal(standard.outputs[0].temperature, 180);
  assert.equal(standard.outputs[1].quantity, 4);
  assert.equal(standard.outputs[1].temperature, 400);
  assert.equal(standard.powerEffects[0].power_use, 250000);
  assert.equal(standard.powerEffects[0].power_type, 'HV');
  assert.equal(standard.name, 'Edit in Settings');
  assert.equal(coalPowerPlantV11.coal_power_plant_01.name, 'Edit in Settings');
  assert.equal(festive.name, 'Edit in Settings');
  assert.doesNotMatch(coalPowerPlantV11.coal_power_plant_01.description, /edit.*settings/i);
  assert.equal(festive.machine_id, 'm_festive_coal_power_plant');
  assert.deepEqual(festive.inputs[0].port_ids, [
    'm_festive_coal_power_plant_port_6',
    'm_festive_coal_power_plant_port_7',
  ]);
});

test('1.1 modular turbine takes measured steam settings and HV output', () => {
  const blank = modularTurbineV11.modular_turbine_01.compute({});
  assert.deepEqual(
    blank.inputs.map((input) => input.quantity),
    [0],
  );
  assert.deepEqual(
    blank.outputs.map((output) => output.quantity),
    [0],
  );
  assert.equal(blank.power_use, 0);

  const recipe = modularTurbineV11.modular_turbine_01.compute({
    steam_flow: 6000,
    input_steam_temperature: 330,
    output_steam_temperature: 180,
    hpt_count: 2,
    lpt_count: 5,
    hv_power_production_mmf: 10,
  });

  assert.equal(recipe.inputs[0].quantity, 6000);
  assert.equal(recipe.outputs[0].quantity, 6000);
  assert.equal(recipe.outputs[0].temperature, 180);
  assert.equal(recipe.power_use, -10000000);
  assert.equal(recipe.powerEffects[0].power_type, 'HV');
  assert.equal(recipe.powerEffects[0].power_use, -10000000);
  assert.equal(recipe.name, 'Edit in Settings');
  assert.equal(modularTurbineV11.modular_turbine_01.name, 'Edit in Settings');
  assert.doesNotMatch(modularTurbineV11.modular_turbine_01.description, /edit.*settings/i);
});

test('1.1 heat exchangers calculate outlet temperatures from configured flows and inlet temperatures', () => {
  const variants = [
    {
      recipe: heatExchangerV11.heat_exchanger_distilled_water,
      coolantProduct: 'p_distilled_water',
      machine: 'm_heat_exchanger',
      ports: ['port_3', 'port_1', 'port_2', 'port_4'],
    },
    {
      recipe: heatExchangerV11.heat_exchanger_contaminated_water,
      coolantProduct: 'p_contaminated_water',
      machine: 'm_heat_exchanger',
      ports: ['port_3', 'port_1', 'port_2', 'port_4'],
    },
    {
      recipe: verticalHeatExchangerV11.vertical_heat_exchanger_distilled_water,
      coolantProduct: 'p_distilled_water',
      machine: 'm_vertical_heat_exchanger',
      ports: ['port_4', 'port_3', 'port_1', 'port_2'],
    },
    {
      recipe: verticalHeatExchangerV11.vertical_heat_exchanger_contaminated_water,
      coolantProduct: 'p_contaminated_water',
      machine: 'm_vertical_heat_exchanger',
      ports: ['port_4', 'port_3', 'port_1', 'port_2'],
    },
  ];

  for (const { recipe: specialRecipe, coolantProduct, machine, ports } of variants) {
    const blank = specialRecipe.compute({});
    assert.equal(specialRecipe.settings.coolant_flow.min, 0);
    assert.equal(specialRecipe.settings.coolant_flow.max, 400);
    assert.equal(specialRecipe.settings.hps_flow.min, 0);
    assert.equal(specialRecipe.settings.hps_flow.max, 12000);
    assert.deepEqual(specialRecipe.inputTemperatureSettings, {
      0: 'water_temp',
      1: 'coolant_temp',
    });
    assert.equal(specialRecipe.autocompleteOutputTemperatureDependsOnInputs, true);
    assert.deepEqual(
      blank.inputs.map(({ product_id, quantity, allowZeroQuantity }) => [
        product_id,
        quantity,
        allowZeroQuantity,
      ]),
      [
        ['p_distilled_water', 0, true],
        [coolantProduct, 0, true],
      ],
    );
    assert.deepEqual(
      blank.outputs.map(({ product_id, quantity, allowZeroQuantity }) => [
        product_id,
        quantity,
        allowZeroQuantity,
      ]),
      [
        [coolantProduct, 0, true],
        ['p_high_pressure_steam', 0, true],
      ],
    );

    const recipe = specialRecipe.compute({
      coolant_flow: 80,
      hps_flow: 12000,
      water_temp: 18,
      coolant_temp: 330,
    });

    assert.equal(recipe.machine_id, machine);
    assert.equal(recipe.name, 'Heat Exchanger');
    assert.equal(recipe.power_use, 0);
    assert.deepEqual(
      recipe.inputs.map(({ quantity }) => quantity),
      [400, 80],
    );
    assert.deepEqual(
      recipe.outputs.map(({ quantity }) => quantity),
      [80, 12000],
    );
    assert.equal(recipe.inputs[1].product_link_id, 'coolant');
    assert.equal(recipe.outputs[0].product_link_id, 'coolant');
    assert.deepEqual(
      recipe.inputs.map(({ port_ids }) => port_ids[0]),
      ports.slice(0, 2).map((port) => `${machine}_${port}`),
    );
    assert.deepEqual(
      recipe.outputs.map(({ port_ids }) => port_ids[0]),
      ports.slice(2).map((port) => `${machine}_${port}`),
    );
    assert.ok(Math.abs(recipe.outputs[0].temperature - 25.430062206141827) < 1e-9);
    assert.ok(Math.abs(recipe.outputs[1].temperature - 282.5699377938582) < 1e-9);

    const cappedRecipe = specialRecipe.compute({
      coolant_flow: 450,
      hps_flow: 15000,
      water_temp: 18,
      coolant_temp: 330,
    });
    assert.deepEqual(
      cappedRecipe.inputs.map(({ quantity }) => quantity),
      [400, 400],
    );
    assert.deepEqual(
      cappedRecipe.outputs.map(({ quantity }) => quantity),
      [400, 12000],
    );

    const noFlowRecipe = specialRecipe.compute({
      coolant_flow: 0,
      hps_flow: 0,
      water_temp: 25,
      coolant_temp: 300,
    });
    assert.deepEqual(
      noFlowRecipe.outputs.map(({ temperature }) => temperature),
      [300, 25],
    );

    assert.doesNotMatch(specialRecipe.description, /edit.*settings/i);
    assert.equal(registry.getSpecialRecipe(specialRecipe.id, '1.1')?.id, specialRecipe.id);
    assert.notEqual(registry.getSpecialRecipe(specialRecipe.id, '1.0')?.name, 'Edit in Settings');
  }

  const lowerColdFlow = heatExchangerV11.heat_exchanger_distilled_water.compute({
    coolant_flow: 400,
    hps_flow: 6000,
    water_temp: 18,
    coolant_temp: 330,
  });
  assert.ok(Math.abs(lowerColdFlow.outputs[0].temperature - 135.38074425092387) < 1e-9);
  assert.ok(Math.abs(lowerColdFlow.outputs[1].temperature - 327.23851149815226) < 1e-9);
});

test('nuclear plant keeps all handles visible and converts fuel hourly rates', () => {
  const blank = nuclearPowerPlantV10.nuclear_power_plant_01.compute({});
  assert.deepEqual(
    blank.inputs.map((input) => [input.product_id, input.quantity]),
    [
      ['p_boric_acid', 0],
      ['p_contaminated_water', 0],
      ['p_low_enrichment_fuel_rod', 0],
      ['p_standard_fuel_rod', 0],
      ['p_mox_fuel_rod', 0],
    ],
  );
  assert.deepEqual(
    blank.outputs.map((output) => [output.product_id, output.quantity]),
    [
      ['p_contaminated_water', 0],
      ['p_spent_fuel', 0],
      ['p_spent_mox_fuel', 0],
    ],
  );
  assert.deepEqual(
    blank.powerEffects.map(({ power_type, power_use }) => [power_type, power_use]),
    [
      ['MV', 0],
      ['HV', 0],
    ],
  );

  const recipe = nuclearPowerPlantV10.nuclear_power_plant_01.compute({
    low_enrichment_fuel_flow: 3600,
    standard_fuel_flow: 7200,
    mox_fuel_flow: 0,
    spent_fuel_output: 5400,
    spent_mox_output: 0,
    boric_acid_flow_per_second: 0.5,
    contaminated_water_flow: 10,
    contaminated_water_temperature: 450,
    mv_power_consumption_mmf: 0.12,
    hv_power_consumption_mmf: 0.3,
  });

  assert.equal(registry.getSpecialRecipe('r_nuclear_power_plant_01', '1.0')?.id, recipe.id);
  assert.equal(registry.getSpecialRecipe('r_nuclear_power_plant_01', '1.1')?.id, recipe.id);
  assert.deepEqual(
    recipe.inputs.map((input) => [input.product_id, input.quantity]),
    [
      ['p_boric_acid', 0.5],
      ['p_contaminated_water', 10],
      ['p_low_enrichment_fuel_rod', 1],
      ['p_standard_fuel_rod', 2],
      ['p_mox_fuel_rod', 0],
    ],
  );
  assert.deepEqual(
    recipe.outputs.map((output) => [output.product_id, output.quantity]),
    [
      ['p_contaminated_water', 10],
      ['p_spent_fuel', 1.5],
      ['p_spent_mox_fuel', 0],
    ],
  );
  assert.equal(recipe.outputs[0].temperature, 450);
  assert.deepEqual(
    recipe.powerEffects.map(({ power_type, power_use }) => [power_type, power_use]),
    [
      ['MV', 120000],
      ['HV', 300000],
    ],
  );
  assert.equal(recipe.name, 'Edit in Settings');
  assert.equal(nuclearPowerPlantV10.nuclear_power_plant_01.name, 'Edit in Settings');
  assert.doesNotMatch(nuclearPowerPlantV10.nuclear_power_plant_01.description, /edit.*settings/i);
});

test('manual power recipes require version updates but heat exchangers remain compatible', () => {
  for (const recipeId of [
    'r_coal_power_plant_01',
    'r_festive_coal_power_plant_01',
    'r_modular_turbine_01',
  ]) {
    assert.equal(
      recipeNodeVersion.requiresManualRecipeNodeVersionUpdate(
        {
          id: recipeId,
          data: { recipeId, gameVersion: '1.0', settings: {} },
        },
        '1.1',
      ),
      true,
    );
    assert.equal(
      recipeNodeVersion.requiresManualRecipeNodeVersionUpdate(
        {
          id: recipeId,
          data: { recipeId, gameVersion: '1.1', settings: {} },
        },
        '1.0',
      ),
      true,
    );
  }

  for (const recipeId of [
    'r_heat_exchanger_01',
    'r_heat_exchanger_02',
    'r_vertical_heat_exchanger_01',
    'r_vertical_heat_exchanger_02',
  ]) {
    assert.equal(
      recipeNodeVersion.requiresManualRecipeNodeVersionUpdate(
        {
          id: recipeId,
          data: { recipeId, gameVersion: '1.0', settings: {} },
        },
        '1.1',
      ),
      false,
    );
    assert.equal(
      recipeNodeVersion.requiresManualRecipeNodeVersionUpdate(
        {
          id: recipeId,
          data: { recipeId, gameVersion: '1.1', settings: {} },
        },
        '1.0',
      ),
      false,
    );
  }
});

test('v1.1 Foundry recipes apply speed and efficiency multipliers', () => {
  const v10FoundryRecipes = lookup
    .getAllRecipes('1.0')
    .filter((recipe) => recipe.machine_id === 'm_foundry');
  assert.deepEqual(
    foundryV11.foundry_recipes.map((recipe) => recipe.id),
    v10FoundryRecipes.map((recipe) => recipe.id),
  );

  for (const specialRecipe of foundryV11.foundry_recipes) {
    const baseRecipe = lookup.getRecipe(specialRecipe.id, '1.0');
    const defaultRecipe = lookup.getRecipe(specialRecipe.id, '1.1');
    assert.ok(baseRecipe);
    assert.ok(defaultRecipe);
    assert.deepEqual(defaultRecipe.inputs, baseRecipe.inputs);
    assert.deepEqual(defaultRecipe.outputs, baseRecipe.outputs);
    assert.equal(defaultRecipe.power_use, baseRecipe.power_use);
    assert.equal(defaultRecipe.cycle_time, baseRecipe.cycle_time);

    const optimizedRecipe = specialRecipe.compute({
      speed_factor: 150,
      efficiency_factor: 200,
    });
    assert.deepEqual(
      optimizedRecipe.inputs.map((input) => input.quantity),
      baseRecipe.inputs.map((input) => input.quantity * 0.75),
    );
    assert.deepEqual(
      optimizedRecipe.outputs.map((output) => output.quantity),
      baseRecipe.outputs.map((output) => output.quantity * 1.5),
    );
    assert.equal(optimizedRecipe.power_use, baseRecipe.power_use * 3);
    assert.equal(optimizedRecipe.cycle_time, baseRecipe.cycle_time);
  }

  const minimumSpeedRecipe = foundryV11.foundry_recipes[0].compute({
    speed_factor: 50,
    efficiency_factor: 100,
  });
  assert.deepEqual(
    minimumSpeedRecipe.inputs.map((input) => input.quantity),
    v10FoundryRecipes[0].inputs.map((input) => input.quantity * 0.5),
  );
  assert.deepEqual(
    minimumSpeedRecipe.outputs.map((output) => output.quantity),
    v10FoundryRecipes[0].outputs.map((output) => output.quantity * 0.5),
  );
  assert.ok(Math.abs(minimumSpeedRecipe.power_use - v10FoundryRecipes[0].power_use * 0.1) < 1e-8);

  assert.deepEqual(foundryV11.computeFoundryMultipliers(150, 100), {
    inputMultiplier: 1.5,
    outputMultiplier: 1.5,
    totalPowerMultiplier: 2,
  });
  assert.deepEqual(foundryV11.computeFoundryMultipliers(100, 200), {
    inputMultiplier: 0.5,
    outputMultiplier: 1,
    totalPowerMultiplier: 2,
  });

  const autocompleteSettings = foundryV11.foundry_recipes[0].getAutocompleteSettings({});
  assert.deepEqual(autocompleteSettings, [{ speed_factor: 150, efficiency_factor: 200 }]);
});

test('manually measured power and heat-exchanger recipes are excluded from autocomplete', () => {
  const excludedRecipes = [
    ['1.0', 'r_nuclear_power_plant_01'],
    ['1.1', 'r_coal_power_plant_01'],
    ['1.1', 'r_festive_coal_power_plant_01'],
    ['1.1', 'r_modular_turbine_01'],
    ['1.1', 'r_heat_exchanger_01'],
    ['1.1', 'r_heat_exchanger_02'],
    ['1.1', 'r_vertical_heat_exchanger_01'],
    ['1.1', 'r_vertical_heat_exchanger_02'],
  ];

  for (const [version, recipeId] of excludedRecipes) {
    assert.equal(
      registry.getSpecialRecipe(recipeId, version)?.excludeFromAutocomplete,
      true,
      `${recipeId} should not be used as an autocomplete candidate in v${version}`,
    );
  }
});

function assertFeasibleAllocations(nodes, edges, snapshot) {
  const outgoingByHandle = new Map();
  const incomingByHandle = new Map();
  let totalOutputFlow = 0;
  let totalInputFlow = 0;

  for (const connection of edges) {
    const flow = snapshot.edgeFlows[connection.id];
    assert.equal(Number.isFinite(flow), true, `edge ${connection.id} must have a finite flow`);
    assert.ok(flow >= 0, `edge ${connection.id} must not carry reverse flow`);

    const sourceHandle = connection.sourceHandle;
    const targetHandle = connection.targetHandle;
    const sourceNode = snapshot.results.get(connection.source);
    const targetNode = snapshot.results.get(connection.target);
    const sourceIndex = idGenerator.parseHandleId(sourceHandle).index;
    const targetIndex = idGenerator.parseHandleId(targetHandle).index;
    const sourcePort = sourceNode.outputFlows[sourceIndex];
    const targetPort = targetNode.inputFlows[targetIndex];

    assert.ok(
      flow <= sourcePort.rate || precision.areRatesEquivalent(flow, sourcePort.rate),
      `edge ${connection.id} exceeds source capacity ${sourcePort.rate}`,
    );
    assert.ok(
      flow <= targetPort.rate || precision.areRatesEquivalent(flow, targetPort.rate),
      `edge ${connection.id} exceeds target capacity ${targetPort.rate}`,
    );

    outgoingByHandle.set(sourceHandle, (outgoingByHandle.get(sourceHandle) ?? 0) + flow);
    incomingByHandle.set(targetHandle, (incomingByHandle.get(targetHandle) ?? 0) + flow);
  }

  for (const node of nodes) {
    const result = snapshot.results.get(node.id);
    assert.ok(result, `missing flow result for node ${node.id}`);

    result.outputFlows.forEach((port, index) => {
      totalOutputFlow += port.connected;
      const handle = idGenerator.buildHandleId(node.id, 'output', index);
      assertRatesEquivalent(
        port.connected,
        outgoingByHandle.get(handle) ?? 0,
        `${node.id} output ${index} connected flow`,
      );
      assert.ok(
        port.connected <= port.rate || precision.areRatesEquivalent(port.connected, port.rate),
        `${node.id} output ${index} exceeds production capacity`,
      );
    });

    result.inputFlows.forEach((port, index) => {
      totalInputFlow += port.connected;
      const handle = idGenerator.buildHandleId(node.id, 'input', index);
      assertRatesEquivalent(
        port.connected,
        incomingByHandle.get(handle) ?? 0,
        `${node.id} input ${index} connected flow`,
      );
      assert.ok(
        port.connected <= port.rate || precision.areRatesEquivalent(port.connected, port.rate),
        `${node.id} input ${index} exceeds demand capacity`,
      );
    });
  }

  assertRatesEquivalent(totalOutputFlow, totalInputFlow, 'allocated flow conservation');
}

function sumEdgeFlows(snapshot, edges) {
  return edges.reduce((sum, connection) => sum + snapshot.edgeFlows[connection.id], 0);
}

test('a built-in paper recipe receives its full input from the dynamic special-recipe source', () => {
  const nodes = [itemSpawner('logs', 1), paperMill('paper')];
  const edges = [edge('logs-to-paper', 'logs', 'paper')];
  const snapshot = solve(nodes, edges);

  assertFeasibleAllocations(nodes, edges, snapshot);
  const producer = snapshot.results.get('logs').outputFlows[0];
  const paper = snapshot.results.get('paper');

  assertRatesEquivalent(producer.rate, 1, 'spawner production');
  assertRatesEquivalent(producer.connected, 1, 'spawner routed production');
  assertRatesEquivalent(paper.inputFlows[0].rate, 1, 'paper-mill input demand');
  assertRatesEquivalent(paper.inputFlows[0].connected, 1, 'paper-mill input allocation');
  assertRatesEquivalent(paper.inputFlows[0].deficit, 0, 'paper-mill input deficit');
  assert.equal(paper.inputFlows[0].hasDeficiency, false);
  assertRatesEquivalent(paper.outputFlows[0].rate, 2, 'paper production rate');
  assertRatesEquivalent(paper.outputFlows[0].excess, 2, 'unrouted paper excess');
});

test('multiple producers supply one shared consumer up to its demand', () => {
  const nodes = [
    itemSpawner('small-source', 0.4),
    itemSpawner('large-source', 0.6),
    paperMill('paper'),
  ];
  const edges = [
    edge('small-to-paper', 'small-source', 'paper'),
    edge('large-to-paper', 'large-source', 'paper'),
  ];
  const snapshot = solve(nodes, edges);

  assertFeasibleAllocations(nodes, edges, snapshot);
  assertRatesEquivalent(snapshot.results.get('paper').inputFlows[0].connected, 1, 'shared demand');
  assertRatesEquivalent(
    snapshot.results.get('small-source').outputFlows[0].connected,
    0.4,
    'small source allocation',
  );
  assertRatesEquivalent(
    snapshot.results.get('large-source').outputFlows[0].connected,
    0.6,
    'large source allocation',
  );
  assertRatesEquivalent(sumEdgeFlows(snapshot, edges), 1, 'total shared flow');
});

test('boiler stream settings persist independently of neighboring connections', () => {
  const makeBoiler = (id) => {
    const boiler = recipeNode(id, 'r_boiler_02', {
      stream_a_product: 'p_water',
      stream_a_flow: 6,
      stream_b_product: 'p_nitrogen',
      stream_b_flow: 10,
      temperature_a: 20,
      temperature_b: 200,
    });
    boiler.data.gameVersion = '1.1';
    return boiler;
  };
  const source = fluidSpawner('water-source', 6);
  const boilerA = makeBoiler('boiler-a');
  const boilerB = makeBoiler('boiler-b');
  const waterTarget = recipeNode('water-target', 'r_liquid_boiler_02', {}, 20);
  const nodes = [source, boilerA, boilerB, waterTarget];
  const edges = [
    edge('source-to-boiler-a', 'water-source', 'boiler-a', 0),
    edge('boiler-a-to-boiler-b', 'boiler-a', 'boiler-b', 0, 0),
    edge('boiler-b-to-target', 'boiler-b', 'water-target', 0, 0),
  ];

  const snapshot = solve(nodes, edges);
  for (const boilerId of ['boiler-a', 'boiler-b']) {
    const recipe = snapshot.nodeRecipes[boilerId];
    const flow = snapshot.results.get(boilerId);
    const input = recipe.inputs[0];
    const output = recipe.outputs[0];
    assert.equal(input.product_id, 'p_water', `${boilerId} input product`);
    assert.equal(output.product_id, 'p_water', `${boilerId} linked output product`);
    assertRatesEquivalent(input.quantity, output.quantity, `${boilerId} shared stream quantity`);
    assertRatesEquivalent(input.quantity, 6, `${boilerId} configured stream quantity`);
    assert.equal(recipe.inputs[1].product_id, 'p_nitrogen', `${boilerId} stream B input product`);
    assert.equal(recipe.outputs[1].product_id, 'p_nitrogen', `${boilerId} stream B output product`);
    assertRatesEquivalent(recipe.inputs[1].quantity, 10, `${boilerId} stream B configured rate`);
    assertRatesEquivalent(
      flow.inputFlows[0].rate,
      flow.outputFlows[0].rate,
      `${boilerId} paired solver rates`,
    );
  }

  const boilerBInputId = idGenerator.buildHandleId('boiler-b', 'input', 0);
  const boilerBOutputId = idGenerator.buildHandleId('boiler-b', 'output', 0);
  assert.equal(snapshot.resolvedProducts[boilerBInputId], 'p_water');
  assert.equal(snapshot.resolvedProducts[boilerBOutputId], 'p_water');
  assert.equal(
    snapshot.resolvedProducts[idGenerator.buildHandleId('boiler-b', 'input', 1)],
    'p_nitrogen',
  );
});

test('boiler stream rates come from settings rather than neighboring flow rates', () => {
  const source = fluidSpawner('water-source', 30);
  const boiler = recipeNode(
    'boiler',
    'r_boiler_02',
    {
      stream_a_product: 'p_water',
      stream_a_flow: 10,
      temperature_a: 20,
      temperature_b: 200,
    },
    1,
  );
  const consumer = recipeNode('consumer', 'r_oil_fracking_tower_01', {}, 1.6);
  for (const node of [source, boiler, consumer]) node.data.gameVersion = '1.1';

  const nodes = [source, boiler, consumer];
  const edges = [
    edge('source-to-boiler', 'water-source', 'boiler', 0),
    edge('boiler-to-consumer', 'boiler', 'consumer', 2, 0),
  ];
  const snapshot = solve(nodes, edges);
  const flow = snapshot.results.get('boiler');

  assertRatesEquivalent(flow.inputFlows[0].rate, 10, 'configured water input rate');
  assertRatesEquivalent(flow.outputFlows[0].rate, 10, 'configured water output rate');
  assertRatesEquivalent(flow.inputFlows[0].connected, 10, 'water source-side flow');
  assertRatesEquivalent(flow.outputFlows[0].connected, 8, 'water target-side flow');
  assertRatesEquivalent(flow.outputFlows[0].excess, 2, 'water flow excess');
});

test('linked flow quantities remain per-machine before solver machine-count scaling', () => {
  const source = fluidSpawner('water-source', 30);
  const boiler = recipeNode(
    'boiler',
    'r_boiler_02',
    {
      stream_a_product: 'p_water',
      stream_a_flow: 15,
      temperature_a: 20,
      temperature_b: 200,
    },
    2,
  );
  source.data.gameVersion = '1.1';
  boiler.data.gameVersion = '1.1';

  const nodes = [source, boiler];
  const edges = [edge('source-to-boiler', 'water-source', 'boiler', 0)];
  const snapshot = solve(nodes, edges);
  const recipe = snapshot.nodeRecipes.boiler;
  const flow = snapshot.results.get('boiler');

  assertRatesEquivalent(recipe.inputs[0].quantity, 15, 'per-machine configured flow quantity');
  assertRatesEquivalent(flow.inputFlows[0].rate, 30, 'total input rate after machine scaling');
  assertRatesEquivalent(flow.outputFlows[0].rate, 30, 'total output rate after machine scaling');
  assertRatesEquivalent(flow.outputFlows[0].excess, 30, 'unconnected output excess');
});

test('linked stream flow limits follow the resolved fluid', () => {
  const cases = [
    ['p_water', 90_000 / 4180],
    ['p_pressurized_nitrogen', 90_000 / 1040],
    ['p_pressurized_hydrogen', 90_000 / 1021.7],
    ['p_pressurized_helium', 90_000 / 741.4],
    ['p_contaminated_water', 90_000 / 4180],
    ['p_steam', 360],
    ['p_hydrogen', 360],
    ['p_exhaust', 90_000 / 350],
  ];
  const nodes = [];
  const edges = [];

  cases.forEach(([productId], index) => {
    const source = fluidSpawner(`source-${index}`, 400, productId);
    const boiler = recipeNode(`boiler-${index}`, 'r_boiler_02', {
      stream_a_product: productId,
      stream_a_flow: 400,
      temperature_a: 20,
      temperature_b: 200,
    });
    source.data.gameVersion = '1.1';
    boiler.data.gameVersion = '1.1';
    nodes.push(source, boiler);
    edges.push(edge(`source-to-boiler-${index}`, source.id, boiler.id, 0));
  });

  const snapshot = solve(nodes, edges);
  cases.forEach(([, expectedRate], index) => {
    const flow = snapshot.results.get(`boiler-${index}`);
    assertRatesEquivalent(flow.inputFlows[0].rate, expectedRate, `fluid ${index} input limit`);
    assertRatesEquivalent(flow.outputFlows[0].rate, expectedRate, `fluid ${index} output limit`);
  });
});

test('a boiler heat-exchanger input stream reports its unconnected linked output as excess', () => {
  const source = fluidSpawner('water-source', 6);
  const boiler = recipeNode('boiler', 'r_boiler_02', {
    stream_a_product: 'p_water',
    stream_a_flow: 6,
    stream_b_flow: 0,
    temperature_a: 20,
    temperature_b: 200,
  });
  source.data.gameVersion = '1.1';
  boiler.data.gameVersion = '1.1';

  const nodes = [source, boiler];
  const edges = [edge('source-to-boiler', 'water-source', 'boiler', 0)];
  const snapshot = solve(nodes, edges);
  const boilerFlow = snapshot.results.get('boiler');
  const inputHandle = idGenerator.buildHandleId('boiler', 'input', 0);
  const outputHandle = idGenerator.buildHandleId('boiler', 'output', 0);

  assert.equal(snapshot.resolvedProducts[inputHandle], 'p_water');
  assert.equal(snapshot.resolvedProducts[outputHandle], 'p_water');
  assertRatesEquivalent(boilerFlow.inputFlows[0].connected, 6, 'boiler stream input allocation');
  assertRatesEquivalent(boilerFlow.inputFlows[0].deficit, 0, 'boiler stream input deficit');
  assertRatesEquivalent(boilerFlow.outputFlows[0].excess, 6, 'unconnected boiler stream output');
  assert.equal(boilerFlow.outputFlows[0].hasExcess, true);

  publishDashboardSnapshot(nodes, edges, snapshot);
  const excess = dashboardStore.useDashboardStore.getState().excessesMap.get('1.1\u0000p_water');
  assert.ok(excess, 'linked boiler output should appear in the dashboard excesses');
  assertRatesEquivalent(excess.totalRate, 6, 'dashboard boiler output excess');
  assert.equal(excess.nodes[0].nodeId, 'boiler');
});

test('settings-driven boiler and radiator flows remain visible when unconnected', () => {
  const boiler = recipeNode('unconnected-boiler', 'r_boiler_02', {
    stream_a_product: 'p_water',
    stream_a_flow: 6,
    stream_b_product: 'p_water',
    stream_b_flow: 4,
  });
  const radiator = recipeNode('unconnected-radiator', 'r_electric_radiator_01', {
    fluid_product: 'p_water',
    flow_rate: 9,
  });
  boiler.data.gameVersion = '1.1';
  radiator.data.gameVersion = '1.1';

  const snapshot = solve([boiler, radiator], []);
  const boilerFlow = snapshot.results.get(boiler.id);
  const radiatorFlow = snapshot.results.get(radiator.id);

  assertRatesEquivalent(boilerFlow.inputFlows[0].rate, 6, 'unconnected boiler input rate');
  assertRatesEquivalent(boilerFlow.outputFlows[0].rate, 6, 'unconnected boiler output rate');
  assertRatesEquivalent(boilerFlow.inputFlows[1].rate, 4, 'unconnected boiler second input rate');
  assertRatesEquivalent(boilerFlow.outputFlows[1].rate, 4, 'unconnected boiler second output rate');
  assertRatesEquivalent(radiatorFlow.inputFlows[0].rate, 9, 'unconnected radiator input rate');
  assertRatesEquivalent(radiatorFlow.outputFlows[0].rate, 9, 'unconnected radiator output rate');
});

test('a boiler heat-exchanger output stream gives its linked input a product-matched deficiency', () => {
  const boiler = recipeNode('boiler', 'r_boiler_02', {
    stream_a_product: 'p_water',
    stream_a_flow: 6,
    stream_b_flow: 0,
    temperature_a: 20,
    temperature_b: 200,
  });
  const consumer = recipeNode('consumer', 'r_oil_fracking_tower_01');
  boiler.data.gameVersion = '1.1';
  consumer.data.gameVersion = '1.1';

  const nodes = [boiler, consumer];
  const edges = [edge('boiler-to-consumer', 'boiler', 'consumer', 2, 0)];
  const snapshot = solve(nodes, edges);
  const boilerFlow = snapshot.results.get('boiler');
  const inputHandle = idGenerator.buildHandleId('boiler', 'input', 0);
  const outputHandle = idGenerator.buildHandleId('boiler', 'output', 0);

  assert.equal(snapshot.resolvedProducts[inputHandle], 'p_water');
  assert.equal(snapshot.resolvedProducts[outputHandle], 'p_water');
  assert.ok(
    boilerFlow.inputFlows[0].rate > 0,
    'linked input should inherit the output stream rate',
  );
  assertRatesEquivalent(
    boilerFlow.inputFlows[0].deficit,
    boilerFlow.inputFlows[0].rate,
    'unconnected linked boiler input deficiency',
  );
  assert.equal(boilerFlow.inputFlows[0].hasDeficiency, true);
  assert.ok(
    boilerFlow.outputFlows[0].connected > 0,
    'boiler output should be routed to its consumer',
  );

  publishDashboardSnapshot(nodes, edges, snapshot);
  const deficiency = dashboardStore.useDashboardStore
    .getState()
    .deficienciesMap.get('1.1\u0000p_water');
  assert.ok(deficiency, 'linked boiler input should appear in the dashboard deficiencies');
  assert.ok(
    deficiency.nodes.some((node) => node.nodeId === 'boiler'),
    'dashboard deficiency should include the boiler input',
  );
  assertRatesEquivalent(
    deficiency.nodes.find((node) => node.nodeId === 'boiler').rate,
    boilerFlow.inputFlows[0].deficit,
    'dashboard boiler input deficiency rate',
  );
});

test('multiple consumers share a source without exceeding source or consumer capacities', () => {
  const nodes = [itemSpawner('shared-source', 1.5), paperMill('paper-a'), paperMill('paper-b')];
  const edges = [
    edge('shared-to-a', 'shared-source', 'paper-a'),
    edge('shared-to-b', 'shared-source', 'paper-b'),
  ];
  const snapshot = solve(nodes, edges);
  const reorderedEdges = [...edges].reverse();
  const reordered = solve([...nodes].reverse(), reorderedEdges);

  assertFeasibleAllocations(nodes, edges, snapshot);
  assertFeasibleAllocations([...nodes].reverse(), reorderedEdges, reordered);

  for (const [allocation, connections, order] of [
    [snapshot, edges, 'forward'],
    [reordered, reorderedEdges, 'reversed'],
  ]) {
    assertRatesEquivalent(
      sumEdgeFlows(allocation, connections),
      1.5,
      `${order} source-limited total flow`,
    );
    assertRatesEquivalent(
      allocation.results.get('shared-source').outputFlows[0].connected,
      1.5,
      `${order} source allocation`,
    );
    const deficits = ['paper-a', 'paper-b'].map(
      (id) => allocation.results.get(id).inputFlows[0].deficit,
    );
    assertRatesEquivalent(deficits[0] + deficits[1], 0.5, `${order} combined consumer deficit`);
  }
});

test('equivalent connection and node orders preserve maximum flow through a constrained network', () => {
  const flexible = itemSpawner('flexible-source', 1);
  const constrained = itemSpawner('constrained-source', 1);
  const firstConsumer = paperMill('first-consumer');
  const secondConsumer = paperMill('second-consumer');
  const nodes = [flexible, constrained, firstConsumer, secondConsumer];
  const edges = [
    edge('flexible-to-first', 'flexible-source', 'first-consumer'),
    edge('flexible-to-second', 'flexible-source', 'second-consumer'),
    edge('constrained-to-first', 'constrained-source', 'first-consumer'),
  ];

  const forward = solve(nodes, edges);
  const reorderedEdges = [edges[2], edges[1], edges[0]];
  const reversed = solve([...nodes].reverse(), reorderedEdges);

  assertFeasibleAllocations(nodes, edges, forward);
  assertFeasibleAllocations([...nodes].reverse(), reorderedEdges, reversed);
  assertRatesEquivalent(sumEdgeFlows(forward, edges), 2, 'forward-order maximum flow');
  assertRatesEquivalent(sumEdgeFlows(reversed, reorderedEdges), 2, 'reordered maximum flow');
  assertRatesEquivalent(
    sumEdgeFlows(forward, edges),
    sumEdgeFlows(reversed, reorderedEdges),
    'maximum flow across insertion orders',
  );
  for (const snapshot of [forward, reversed]) {
    assertRatesEquivalent(
      snapshot.results.get('first-consumer').inputFlows[0].connected,
      1,
      'first constrained consumer satisfaction',
    );
    assertRatesEquivalent(
      snapshot.results.get('second-consumer').inputFlows[0].connected,
      1,
      'second constrained consumer satisfaction',
    );
  }
});

test('disconnected consumers remain deficient and zero-capacity sources carry no flow', () => {
  const disconnectedNodes = [
    itemSpawner('limited-source', 0.5),
    paperMill('reachable'),
    paperMill('unreachable'),
  ];
  const connectedEdges = [edge('limited-to-reachable', 'limited-source', 'reachable')];
  const disconnected = solve(disconnectedNodes, connectedEdges);

  assertFeasibleAllocations(disconnectedNodes, connectedEdges, disconnected);
  assertRatesEquivalent(
    disconnected.results.get('reachable').inputFlows[0].connected,
    0.5,
    'reachable allocation',
  );
  assertRatesEquivalent(
    disconnected.results.get('reachable').inputFlows[0].deficit,
    0.5,
    'reachable deficit',
  );
  assertRatesEquivalent(
    disconnected.results.get('unreachable').inputFlows[0].connected,
    0,
    'unreachable allocation',
  );
  assertRatesEquivalent(
    disconnected.results.get('unreachable').inputFlows[0].deficit,
    1,
    'unreachable deficit',
  );
  assert.equal(disconnected.results.get('unreachable').inputFlows[0].hasDeficiency, true);

  const zeroNodes = [itemSpawner('zero-source', 0), paperMill('zero-target')];
  const zeroEdges = [edge('zero-to-target', 'zero-source', 'zero-target')];
  const zero = solve(zeroNodes, zeroEdges);

  assertFeasibleAllocations(zeroNodes, zeroEdges, zero);
  assertRatesEquivalent(zero.edgeFlows['zero-to-target'], 0, 'flow from zero-capacity source');
  assertRatesEquivalent(
    zero.results.get('zero-source').outputFlows[0].rate,
    0,
    'zero source capacity',
  );
  assertRatesEquivalent(
    zero.results.get('zero-target').inputFlows[0].deficit,
    1,
    'zero-source target deficit',
  );
});

test('cyclic port connections terminate and preserve total capacity and demand deficits', () => {
  const nodes = [
    recipeNode('water-a', 'r_liquid_boiler_02'),
    recipeNode('water-b', 'r_liquid_boiler_02'),
    recipeNode('water-demand', 'r_liquid_boiler_02'),
  ];
  const edges = [
    edge('water-a-to-b', 'water-a', 'water-b'),
    edge('water-b-to-a', 'water-b', 'water-a'),
    edge('water-a-to-demand', 'water-a', 'water-demand'),
  ];
  const snapshot = solve(nodes, edges);

  assertFeasibleAllocations(nodes, edges, snapshot);
  assertRatesEquivalent(sumEdgeFlows(snapshot, edges), 1.2, 'cyclic network maximum flow');
  assertRatesEquivalent(snapshot.edgeFlows['water-a-to-b'], 0.6, 'first cycle connection');
  assertRatesEquivalent(snapshot.edgeFlows['water-b-to-a'], 0.6, 'return cycle connection');

  const inputDemand = nodes.reduce(
    (sum, node) => sum + snapshot.results.get(node.id).inputFlows[0].rate,
    0,
  );
  const connectedDemand = nodes.reduce(
    (sum, node) => sum + snapshot.results.get(node.id).inputFlows[0].connected,
    0,
  );
  const totalDeficit = nodes.reduce(
    (sum, node) => sum + snapshot.results.get(node.id).inputFlows[0].deficit,
    0,
  );
  assertRatesEquivalent(inputDemand, 1.8, 'cyclic network input demand');
  assertRatesEquivalent(connectedDemand, 1.2, 'cyclic network connected demand');
  assertRatesEquivalent(totalDeficit, 0.6, 'cyclic network unmet demand');
});

test('independent product networks allocate independently in one production graph', () => {
  const nodes = [
    itemSpawner('log-source', 1),
    paperMill('paper'),
    recipeNode('water-pump', 'r_water_pump_01', {}, 2),
    recipeNode('brine-extractor', 'r_lithium_brine_extractor_01'),
  ];
  const edges = [
    edge('logs-to-paper', 'log-source', 'paper'),
    edge('water-to-extractor', 'water-pump', 'brine-extractor'),
  ];
  const snapshot = solve(nodes, edges);

  assertFeasibleAllocations(nodes, edges, snapshot);
  assertRatesEquivalent(snapshot.edgeFlows['logs-to-paper'], 1, 'item-product flow');
  assertRatesEquivalent(snapshot.edgeFlows['water-to-extractor'], 2.5, 'fluid-product flow');
  assertRatesEquivalent(
    snapshot.results.get('water-pump').outputFlows[0].rate,
    2.7,
    'water-pump production',
  );
  assertRatesEquivalent(
    snapshot.results.get('water-pump').outputFlows[0].excess,
    0.2,
    'water-pump excess',
  );
  assertRatesEquivalent(
    snapshot.results.get('brine-extractor').inputFlows[0].deficit,
    0,
    'extractor water deficit',
  );
});

test('the flow-dependent waste facility derives auxiliary input rates from its connected ports', () => {
  const nodes = [
    itemSpawner('waste-items', 20),
    fluidSpawner('waste-fluid', 30),
    recipeNode('waste-facility', 'r_underground_waste_facility_01'),
  ];
  const edges = [
    edge('items-to-facility', 'waste-items', 'waste-facility', 0),
    edge('fluid-to-facility', 'waste-fluid', 'waste-facility', 1),
  ];
  const snapshot = solve(nodes, edges);
  const facilityFlow = snapshot.results.get('waste-facility');
  const resolvedRecipe = snapshot.nodeRecipes['waste-facility'];

  assertFeasibleAllocations(nodes, edges, snapshot);
  assert.ok(resolvedRecipe);
  assert.equal(resolvedRecipe.inputs[0].product_id, 'p_oak_log');
  assert.equal(resolvedRecipe.inputs[1].product_id, 'p_water');

  for (const derivedIndex of [2, 3]) {
    const derivedInput = resolvedRecipe.inputs[derivedIndex];
    const expectedRate = derivedInput.flowDependencies.reduce(
      (sum, dependency) =>
        sum +
        facilityFlow.inputFlows[dependency.sourceInputIndex].connected * dependency.coefficient,
      0,
    );
    assertRatesEquivalent(
      derivedInput.quantity,
      expectedRate,
      `flow-dependent input ${derivedIndex}`,
    );
    assertRatesEquivalent(
      facilityFlow.inputFlows[derivedIndex].rate,
      expectedRate,
      `solver rate for dependent input ${derivedIndex}`,
    );
  }
});

test('the variable-input item dump pollution matches its 13/600 rate over 45 units per second', () => {
  const nodes = [
    itemSpawner('first-waste-source', 25),
    itemSpawner('second-waste-source', 20),
    recipeNode('item-dump', 'r_item_dump_01'),
  ];
  const edges = [
    edge('first-to-dump', 'first-waste-source', 'item-dump', 0),
    edge('second-to-dump', 'second-waste-source', 'item-dump', 1),
  ];
  const snapshot = solve(nodes, edges);
  const dumpFlow = snapshot.results.get('item-dump');
  const dumpRecipe = snapshot.nodeRecipes['item-dump'];

  assertFeasibleAllocations(nodes, edges, snapshot);
  assert.ok(dumpRecipe);
  assertRatesEquivalent(dumpFlow.inputFlows[0].rate, 30, 'first variable dump capacity');
  assertRatesEquivalent(dumpFlow.inputFlows[0].connected, 25, 'first variable dump allocation');
  assertRatesEquivalent(dumpFlow.inputFlows[1].rate, 30, 'second variable dump capacity');
  assertRatesEquivalent(dumpFlow.inputFlows[1].connected, 20, 'second variable dump allocation');
  const expectedPollution = (25 + 20) * (13 / 600);
  assertRatesEquivalent(
    dumpRecipe.pollution,
    expectedPollution,
    'dump pollution from the configured 13/600 per-flow rate and fixture flows',
  );
});

test('precision utilities preserve their zero, rate, deficit, excess, and machine-count boundaries', () => {
  const numericalZero = precision.RATE_NUMERICAL_ZERO;
  assert.equal(precision.normalizeSolverRate(numericalZero * 0.99), 0);
  assert.equal(precision.normalizeSolverRate(numericalZero), 0);
  assert.ok(precision.normalizeSolverRate(numericalZero * 1.01) > 0);
  assert.equal(precision.isPositiveSolverFlow(numericalZero), false);
  assert.equal(precision.isPositiveSolverFlow(numericalZero * 1.01), true);

  const absoluteRateTolerance = precision.RATE_ABSOLUTE_TOLERANCE;
  assert.equal(precision.areRatesEquivalent(0, absoluteRateTolerance * 0.99), true);
  assert.equal(precision.areRatesEquivalent(0, absoluteRateTolerance), true);
  assert.equal(precision.areRatesEquivalent(0, absoluteRateTolerance * 1.01), false);

  const rateTolerance = precision.getRateTolerance(100, 100);
  assert.equal(precision.getMeaningfulRateDelta(rateTolerance * 0.99, 100, 100), 0);
  assert.equal(precision.getMeaningfulRateDelta(rateTolerance, 100, 100), 0);
  assert.ok(precision.getMeaningfulRateDelta(rateTolerance * 1.01, 100, 100) > 0);
  assertRatesEquivalent(precision.getRateDeficit(10, 7.5), 2.5, 'rate deficit');
  assertRatesEquivalent(precision.getRateExcess(10, 7.5), 2.5, 'rate excess');
  assert.equal(precision.getRateDeficit(0, 0), 0);
  assert.equal(precision.getRateExcess(0, 0), 0);

  const statusTolerance = precision.getScaledTolerance(1000, 1000);
  assert.equal(precision.hasMeaningfulDeficit(1000, 1000 - statusTolerance * 0.99), false);
  assert.equal(precision.hasMeaningfulDeficit(1000, 1000 - statusTolerance), false);
  assert.equal(precision.hasMeaningfulDeficit(1000, 1000 - statusTolerance * 1.01), true);
  const excessScale = 0.001;
  const excessTolerance = precision.getRateTolerance(excessScale, excessScale);
  assert.equal(
    precision.hasMeaningfulExcess(excessScale, excessScale - excessTolerance * 0.99),
    false,
  );
  assert.equal(precision.hasMeaningfulExcess(excessScale, excessScale - excessTolerance), false);
  assert.equal(
    precision.hasMeaningfulExcess(excessScale, excessScale - excessTolerance * 1.01),
    true,
  );

  const integerTolerance = precision.getMachineIntegerTolerance(1);
  assert.equal(precision.isMachineCountNearInteger(1 + integerTolerance * 0.5), true);
  assert.equal(precision.isMachineCountNearInteger(1 + integerTolerance), true);
  assert.equal(precision.isMachineCountNearInteger(1 + integerTolerance * 2), false);
  assert.equal(precision.ceilMachineCount(1 + integerTolerance), 1);
  assert.equal(precision.ceilMachineCount(1 + integerTolerance * 2), 2);

  const comparisonTolerance = precision.getMachineCountComparisonTolerance(0, 0);
  assert.equal(precision.hasMeaningfulMachineCountDifference(0, comparisonTolerance * 0.99), false);
  assert.equal(precision.hasMeaningfulMachineCountDifference(0, comparisonTolerance), false);
  assert.equal(precision.hasMeaningfulMachineCountDifference(0, comparisonTolerance * 1.01), true);
});
