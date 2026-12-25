// Test-only data. These IDs never appear in the shipped database.
export const fixtureIds = {
  machine: 'm_test_fixture',
  blockedMachine: 'm_test_fixture_blocked',
  item: 'p_test_fixture_item',
  otherItem: 'p_test_fixture_other_item',
  fluid: 'p_test_fixture_fluid',
  otherFluid: 'p_test_fixture_other_fluid',
  source: 'r_test_fixture_source',
  process: 'r_test_fixture_process',
  fluidSource: 'r_test_fixture_fluid_source',
  fluidSink: 'r_test_fixture_fluid_sink',
  linked: 'r_test_fixture_linked',
  multi: 'r_test_fixture_multi',
  itemSink: 'r_test_fixture_item_sink',
  wildcardFluid: 'r_test_fixture_wildcard_fluid',
  thermal: 'r_test_fixture_thermal',
  selfFeed: 'r_test_fixture_self_feed',
  blocked: 'r_test_fixture_blocked',
  changed: 'r_test_fixture_changed',
  removed: 'r_test_fixture_removed',
};

const { item, fluid, otherFluid, otherItem, machine, blockedMachine } = fixtureIds;
const input = (product_id, quantity = 1, extra = {}) => ({ product_id, quantity, ...extra });
const output = (product_id, quantity = 1, temperature = 18, extra = {}) => ({
  product_id,
  quantity,
  temperature,
  ...extra,
});

export function makeRecipeData(overrides = {}) {
  return {
    name: 'Test process',
    machine_id: machine,
    cycle_time: 1,
    power_use: 0,
    power_type: 'MV',
    pollution: 0,
    inputs: [input(fluid)],
    outputs: [output(fluid)],
    ...overrides,
  };
}

export function makeSpecialRecipe(id, overrides = {}) {
  return {
    base: { ...makeRecipeData(), id },
    settings: {},
    compute: () => makeRecipeData(),
    ...overrides,
  };
}

export function fixtureOverrides(makeDataOverrideId) {
  const link = 'coolant';
  const definitions = [
    makeSpecialRecipe(fixtureIds.source, {
      compute: () => makeRecipeData({ inputs: [], outputs: [output(item)] }),
    }),
    makeSpecialRecipe(fixtureIds.process, {
      compute: () => makeRecipeData({ inputs: [input(item)], outputs: [output(otherItem)] }),
    }),
    makeSpecialRecipe(fixtureIds.fluidSource, {
      settings: {
        rate: { type: 'number', label: 'Rate', default: 1 },
        temperature: { type: 'number', label: 'Temperature', default: 18 },
      },
      compute: ({ settings }) =>
        makeRecipeData({
          inputs: [],
          outputs: [output(fluid, Number(settings.rate), Number(settings.temperature))],
        }),
    }),
    makeSpecialRecipe(fixtureIds.fluidSink, {
      compute: () => makeRecipeData({ inputs: [input(fluid, 5)], outputs: [] }),
    }),
    makeSpecialRecipe(fixtureIds.linked, {
      settings: { rate: { type: 'number', label: 'Rate', default: 21.53 } },
      linkedFlowStreams: [
        { id: link, inputIndex: 0, outputIndex: 0, getMaximumFlowPerMachine: () => 21.53 },
      ],
      compute: ({ settings }) =>
        makeRecipeData({
          inputs: [input(fluid, Number(settings.rate), { variable: true, product_link_id: link })],
          outputs: [
            output(fluid, Number(settings.rate), 60, { variable: true, product_link_id: link }),
          ],
        }),
    }),
    makeSpecialRecipe(fixtureIds.multi, {
      compute: () =>
        makeRecipeData({
          inputs: [],
          outputs: [output(item), output(otherFluid), output(otherItem)],
        }),
    }),
    makeSpecialRecipe(fixtureIds.itemSink, {
      compute: () =>
        makeRecipeData({ inputs: [input('any_item', 1, { variable: true })], outputs: [] }),
    }),
    makeSpecialRecipe(fixtureIds.wildcardFluid, {
      compute: () =>
        makeRecipeData({ inputs: [input('any_fluid', 1, { variable: true })], outputs: [] }),
    }),
    makeSpecialRecipe(fixtureIds.thermal),
    makeSpecialRecipe(fixtureIds.selfFeed, {
      compute: () =>
        makeRecipeData({ inputs: [input(fluid, 9)], outputs: [output(fluid, 6, 100)] }),
    }),
    makeSpecialRecipe(fixtureIds.blocked, {
      base: { ...makeRecipeData(), id: fixtureIds.blocked, machine_id: blockedMachine },
    }),
    makeSpecialRecipe(fixtureIds.changed, {
      compute: () => makeRecipeData({ inputs: [input(item)], outputs: [output(otherItem)] }),
    }),
    makeSpecialRecipe(fixtureIds.removed),
  ];
  const rows = [];
  for (const version of ['1.0', '1.1']) {
    for (const [id, type] of [
      [item, 'Item'],
      [otherItem, 'Item'],
      [fluid, 'Fluid'],
      [otherFluid, 'Fluid'],
    ]) {
      rows.push({
        id: makeDataOverrideId('product', id, version),
        data: {
          id,
          name: id,
          type,
          sell_price: 1,
          rp_multiplier: 1,
          ...(type === 'Fluid' ? { shc: 1 } : {}),
        },
      });
    }
    for (const id of [machine, blockedMachine]) {
      rows.push({
        id: makeDataOverrideId('machine', id, version),
        data: {
          id,
          name: id,
          cost: 1,
          tier: 1,
          size: { x: 1, y: 1 },
          variant: 'none',
          research: '',
          limited: false,
          category: 'Test',
          subcategory: 'Test',
          ...(id === blockedMachine ? { availability: { unavailableIn: ['impossible'] } } : {}),
        },
      });
    }
    for (const recipe of definitions) {
      if (version === '1.1' && recipe.base.id === fixtureIds.removed) {
        rows.push({
          id: makeDataOverrideId('special_recipe', recipe.base.id, version),
          data: { _tombstone: true },
        });
      } else {
        const data =
          version === '1.1' && recipe.base.id === fixtureIds.changed
            ? {
                ...recipe,
                compute: () =>
                  makeRecipeData({ inputs: [input(otherItem)], outputs: [output(item)] }),
              }
            : recipe;
        rows.push({ id: makeDataOverrideId('special_recipe', recipe.base.id, version), data });
      }
    }
  }
  return rows;
}
