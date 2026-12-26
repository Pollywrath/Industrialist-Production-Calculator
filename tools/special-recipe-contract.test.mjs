import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import 'fake-indexeddb/auto';
import { createServer } from 'vite';
import {
  fixtureIds,
  fixtureOverrides,
  makeRecipeData,
  makeSpecialRecipe,
} from './synthetic-recipes.mjs';

const server = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
const lookup = await server.ssrLoadModule('/src/data/lookup.ts');
const registry = await server.ssrLoadModule('/src/data/registry.ts');
const { makeDataOverrideId } = await server.ssrLoadModule('/src/data/gameVersions.ts');
const { matchesRecipeSelectorConnection } = await server.ssrLoadModule(
  '/src/components/overlays/RecipeSelector/recipeSelectorConfiguration.ts',
);
const { profileSolve } = await server.ssrLoadModule('/src/utils/solveProfiling.ts');
await lookup.initializeDatabase();

after(async () => {
  lookup.rebuildActiveDatabase([]);
  await server.close();
});

test('special recipe metadata follows definition rebuilds and results remain independent', () => {
  const id = 'r_test_metadata_rebuild';
  const row = (factor, inlet) => ({
    id: makeDataOverrideId('special_recipe', id, '1.0'),
    data: makeSpecialRecipe(id, {
      settings: {
        factor: { type: 'number', label: 'Factor', default: factor },
        [inlet]: { type: 'number', label: 'Inlet', default: 25 },
      },
      thermal: { inlets: { 0: inlet } },
      compute: ({ settings, temperatures }) => ({
        outputs: [
          { product_id: fixtureIds.fluid, quantity: settings.factor, temperature: temperatures[0] },
        ],
      }),
    }),
  });
  const resolve = () =>
    lookup.resolveActiveRecipe(id, {}, undefined, undefined, { gameVersion: '1.0' });
  lookup.rebuildActiveDatabase([...fixtureOverrides(makeDataOverrideId), row(2, 'first')]);
  const { result, stages } = profileSolve(resolve);
  assert.equal(stages['specialCompute:1.0:' + id].calls, 1);
  assert.equal(stages.specialNormalization.calls, 1);
  assert.equal(stages.specialResultConstruction.calls, 1);
  result.outputs[0].quantity = 100;
  assert.equal(resolve().outputs[0].quantity, 2);
  lookup.rebuildActiveDatabase([...fixtureOverrides(makeDataOverrideId), row(3, 'second')]);
  assert.equal(resolve().outputs[0].quantity, 3);
  assert.equal(resolve().outputs[0].temperature, 25);
});

test('static definitions and partial overrides resolve without mutating base data', () => {
  const id = 'r_test_contract';
  const base = Object.freeze({
    ...makeRecipeData(),
    id,
    inputs: Object.freeze([Object.freeze({ product_id: fixtureIds.fluid, quantity: 2 })]),
    outputs: Object.freeze([
      Object.freeze({ product_id: fixtureIds.fluid, quantity: 3, temperature: 18 }),
    ]),
  });
  const definition = { base, settings: {} };
  const row = { id: makeDataOverrideId('special_recipe', id, '1.0'), data: definition };
  lookup.rebuildActiveDatabase([...fixtureOverrides(makeDataOverrideId), row]);
  assert.equal(
    lookup.resolveActiveRecipe(id, {}, undefined, undefined, { gameVersion: '1.0' }).outputs[0]
      .quantity,
    3,
  );

  const compute = ({ settings, temperatures, helpers }, original) => ({
    name: helpers.hasConnection('input', 0) ? 'Connected' : original.name,
    cycle_time: settings.factor,
    outputs: [
      {
        ...original.outputs[0],
        quantity: helpers.getFlowRate?.('input', 0) ?? 3,
        temperature: temperatures[0] ?? 18,
      },
    ],
  });
  lookup.rebuildActiveDatabase([
    ...fixtureOverrides(makeDataOverrideId),
    {
      ...row,
      data: {
        ...definition,
        settings: {
          factor: { type: 'number', label: 'Factor', default: 1, min: 0, max: 5 },
          inlet: { type: 'number', label: 'Inlet', default: 18 },
        },
        thermal: { inlets: { 0: 'inlet' } },
        compute,
      },
    },
  ]);
  const helpers = {
    resolveProduct: () => fixtureIds.fluid,
    hasConnection: () => true,
    getFlowRate: () => 7,
  };
  const settings = { factor: 8, inlet: 25 };
  const resolved = lookup.resolveActiveRecipe(id, settings, undefined, helpers, {
    gameVersion: '1.0',
    temperatureInputOverrides: { 0: 250 },
  });
  assert.equal(resolved.name, 'Connected');
  assert.equal(resolved.cycle_time, 5);
  assert.deepEqual(resolved.outputs, [
    { product_id: fixtureIds.fluid, quantity: 7, temperature: 250 },
  ]);
  assert.equal(resolved.inputs[0].quantity, 2);
  assert.equal(base.outputs[0].quantity, 3);
  assert.deepEqual(settings, { factor: 8, inlet: 25 });
});

test('legacy metadata overrides retain the registered calculation and alias identity', () => {
  const id = 'r_test_contract_alias_source';
  const alias = 'r_test_contract_alias';
  const definition = makeSpecialRecipe(id, {
    compatibilityAliases: [{ id: alias, name: 'Alias', defaultSettings: { factor: 2 } }],
    settings: { factor: { type: 'number', label: 'Factor', default: 1 } },
    compute: ({ settings }) => ({ cycle_time: settings.factor }),
  });
  const key = makeDataOverrideId('special_recipe', id, '1.0');
  lookup.rebuildActiveDatabase([{ id: key, data: definition }]);
  assert.equal(registry.getSpecialRecipe(alias, '1.0').base.id, alias);
  assert.equal(
    lookup.resolveActiveRecipe(alias, {}, undefined, undefined, { gameVersion: '1.0' }).cycle_time,
    2,
  );
  lookup.rebuildActiveDatabase([
    { id: key, data: definition },
    { id: key, data: { name: 'Renamed' } },
  ]);
  const resolved = lookup.resolveActiveRecipe(id, {}, undefined, undefined, { gameVersion: '1.0' });
  assert.equal(resolved.name, 'Renamed');
  assert.equal(resolved.cycle_time, 1);
});

test('machine selection matches the configured recipe ports in both directions', () => {
  const id = 'r_test_selector_variant';
  const definition = makeSpecialRecipe(id, {
    base: {
      ...makeRecipeData(),
      id,
      outputs: [{ product_id: fixtureIds.item, quantity: 1, temperature: 18 }],
    },
    settings: {
      variant: {
        type: 'select',
        label: 'Variant',
        default: 'normal',
        options: [
          { label: 'Normal', value: 'normal' },
          { label: 'Alternate', value: 'alternate' },
        ],
      },
    },
    resolveSettings: (product) =>
      [fixtureIds.otherItem, fixtureIds.otherFluid].includes(product)
        ? { variant: 'alternate' }
        : null,
    compute: ({ settings }) =>
      settings.variant === 'alternate'
        ? {
            inputs: [{ product_id: fixtureIds.otherFluid, quantity: 1 }],
            outputs: [{ product_id: fixtureIds.otherItem, quantity: 1, temperature: 18 }],
          }
        : {},
  });
  lookup.rebuildActiveDatabase([
    ...fixtureOverrides(makeDataOverrideId),
    { id: makeDataOverrideId('special_recipe', id, '1.0'), data: definition },
  ]);
  const recipe = lookup.getRecipe(id, '1.0');
  const special = registry.getSpecialRecipe(id, '1.0');
  const matches = (product, side) =>
    matchesRecipeSelectorConnection(recipe, special, product, side, null, null, '1.0');
  assert.equal(matches(fixtureIds.otherItem, 'input'), true);
  assert.equal(matches(fixtureIds.otherFluid, 'output'), true);
  assert.equal(matches(fixtureIds.otherItem, 'output'), false);
  assert.equal(matches('p_test_missing', 'input'), false);
});
