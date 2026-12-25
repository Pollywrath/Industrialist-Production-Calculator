import type {
  SpecialRecipe,
  SpecialRecipeBase,
  SpecialRecipeOverrides,
} from '../../../../types/specialRecipes';
import { roundTo } from '../../../../utils/precision';

const FUEL_MAP: Record<string, { product_id: string; energy: number }> = {
  Coal: { product_id: 'p_coal', energy: 30000 },
  'Coke Fuel': { product_id: 'p_coke_fuel', energy: 600000 },
  Planks: { product_id: 'p_planks', energy: 9000 },
  'Oak Log': { product_id: 'p_oak_log', energy: 16000 },
};

const DEFAULT_FUEL_TYPE = 'Coke Fuel';
const FLUID_OUTPUT_PRODUCTS = new Set([
  'p_sulfur_dioxide',
  'p_water',
  'p_filtered_water',
  'p_distilled_water',
]);

const getFuelType = (settings: Record<string, unknown>) => {
  const fuelType = settings.fuel_type;
  return typeof fuelType === 'string' && Object.hasOwn(FUEL_MAP, fuelType)
    ? fuelType
    : DEFAULT_FUEL_TYPE;
};

const getFuel = (settings: Record<string, unknown>) => {
  return FUEL_MAP[getFuelType(settings)];
};

const getCycleTime = (energyRequirement: number) => (settings: Record<string, unknown>) =>
  Math.max(1, energyRequirement / getFuel(settings).energy);

const getFuelQty = (energy: number) => (settings: Record<string, unknown>) => {
  const fuel = getFuel(settings);
  return roundTo(energy / fuel.energy, 6);
};

const addOakLogSodiumCarbonate = (
  recipe: SpecialRecipeOverrides,
  base: Readonly<SpecialRecipeBase>,
  settings: Record<string, unknown>,
): SpecialRecipeOverrides => {
  const outputs = recipe.outputs ?? base.outputs;
  const onlyOutput = outputs[0];
  if (
    getFuelType(settings) !== 'Oak Log' ||
    outputs.length !== 1 ||
    !onlyOutput ||
    !FLUID_OUTPUT_PRODUCTS.has(onlyOutput.product_id)
  )
    return recipe;
  return {
    ...recipe,
    outputs: [
      ...outputs,
      {
        product_id: 'p_sodium_carbonate',
        quantity: 16 * (recipe.cycle_time ?? base.cycle_time),
        temperature: 18,
        voidable: true,
        port_ids: ['m_industrial_firebox_port_1'],
      },
    ],
  };
};

const commonResolveSettings = (productId: string) => {
  const fuel = Object.entries(FUEL_MAP).find(([, f]) => f.product_id === productId);
  if (fuel) return { fuel_type: fuel[0] };
  return null;
};

const commonPotentialInputs = Object.values(FUEL_MAP).map((f) => f.product_id);

const r_industrial_firebox_01Base: SpecialRecipe['base'] = {
  id: 'r_industrial_firebox_01',
  name: 'Sulfur Dioxide (Coke Fuel)',
  machine_id: 'm_industrial_firebox',
  cycle_time: 1.5,
  power_use: 0,
  power_type: 'MV',
  pollution: 1.8,
  inputs: [
    {
      product_id: 'p_coke_fuel',
      quantity: 1.5,
      port_ids: ['m_industrial_firebox_port_2'],
    },
    {
      product_id: 'p_liquid_sulfur',
      quantity: 4.5,
      port_ids: ['m_industrial_firebox_port_3'],
    },
  ],
  outputs: [
    {
      product_id: 'p_sulfur_dioxide',
      quantity: 9,
      temperature: 18,
      voidable: true,
      port_ids: ['m_industrial_firebox_port_4'],
    },
  ],
};

const r_industrial_firebox_02Base: SpecialRecipe['base'] = {
  id: 'r_industrial_firebox_02',
  name: 'Boron Production (Coke Fuel)',
  machine_id: 'm_industrial_firebox',
  cycle_time: 1.5,
  power_use: 0,
  power_type: 'MV',
  pollution: 1.8,
  inputs: [
    {
      product_id: 'p_coke_fuel',
      quantity: 1.5,
      port_ids: ['m_industrial_firebox_port_2'],
    },
    {
      product_id: 'p_boric_acid',
      quantity: 2,
      port_ids: ['m_industrial_firebox_port_3'],
    },
  ],
  outputs: [
    {
      product_id: 'p_boron',
      quantity: 1,
      temperature: 18,
      voidable: true,
      port_ids: ['m_industrial_firebox_port_1'],
    },
  ],
};

const r_industrial_firebox_03Base: SpecialRecipe['base'] = {
  id: 'r_industrial_firebox_03',
  name: 'Water Heating (Coke Fuel)',
  machine_id: 'm_industrial_firebox',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 1.8,
  inputs: [
    {
      product_id: 'p_coke_fuel',
      quantity: 0.5,
      port_ids: ['m_industrial_firebox_port_2'],
    },
    {
      product_id: 'p_water',
      quantity: 12,
      port_ids: ['m_industrial_firebox_port_3'],
    },
  ],
  outputs: [
    {
      product_id: 'p_water',
      quantity: 12,
      temperature: 300,
      voidable: true,
      port_ids: ['m_industrial_firebox_port_4'],
    },
  ],
};

const r_industrial_firebox_04Base: SpecialRecipe['base'] = {
  id: 'r_industrial_firebox_04',
  name: 'Filtered Water Heating (Coke Fuel)',
  machine_id: 'm_industrial_firebox',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 1.8,
  inputs: [
    {
      product_id: 'p_coke_fuel',
      quantity: 0.5,
      port_ids: ['m_industrial_firebox_port_2'],
    },
    {
      product_id: 'p_filtered_water',
      quantity: 12,
      port_ids: ['m_industrial_firebox_port_3'],
    },
  ],
  outputs: [
    {
      product_id: 'p_filtered_water',
      quantity: 12,
      temperature: 300,
      voidable: true,
      port_ids: ['m_industrial_firebox_port_4'],
    },
  ],
};

const r_industrial_firebox_05Base: SpecialRecipe['base'] = {
  id: 'r_industrial_firebox_05',
  name: 'Distilled Water Heating (Coke Fuel)',
  machine_id: 'm_industrial_firebox',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 1.8,
  inputs: [
    {
      product_id: 'p_coke_fuel',
      quantity: 0.5,
      port_ids: ['m_industrial_firebox_port_2'],
    },
    {
      product_id: 'p_distilled_water',
      quantity: 12,
      port_ids: ['m_industrial_firebox_port_3'],
    },
  ],
  outputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 12,
      temperature: 300,
      voidable: true,
      port_ids: ['m_industrial_firebox_port_4'],
    },
  ],
};

const r_industrial_firebox_06Base: SpecialRecipe['base'] = {
  id: 'r_industrial_firebox_06',
  name: 'Salt Solution Separation (Coke Fuel)',
  machine_id: 'm_industrial_firebox',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 1.8,
  inputs: [
    {
      product_id: 'p_coke_fuel',
      quantity: 0.5,
      port_ids: ['m_industrial_firebox_port_2'],
    },
    {
      product_id: 'p_concentrated_salt_solution',
      quantity: 12,
      port_ids: ['m_industrial_firebox_port_3'],
    },
  ],
  outputs: [
    {
      product_id: 'p_water',
      quantity: 12,
      temperature: 300,
      voidable: true,
      port_ids: ['m_industrial_firebox_port_4'],
    },
    {
      product_id: 'p_table_salt',
      quantity: 2,
      temperature: 18,
      voidable: true,
      port_ids: ['m_industrial_firebox_port_1'],
    },
  ],
};

const r_industrial_firebox_07Base: SpecialRecipe['base'] = {
  id: 'r_industrial_firebox_07',
  name: 'Sodium Carbonate Production',
  machine_id: 'm_industrial_firebox',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 1.8,
  inputs: [
    {
      product_id: 'p_water',
      quantity: 16,
      port_ids: ['m_industrial_firebox_port_3'],
    },
    {
      product_id: 'p_oak_log',
      quantity: 1,
      port_ids: ['m_industrial_firebox_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_water',
      quantity: 16,
      temperature: 18,
      voidable: true,
      port_ids: ['m_industrial_firebox_port_4'],
    },
    {
      product_id: 'p_sodium_carbonate',
      quantity: 16,
      temperature: 18,
      voidable: true,
      port_ids: ['m_industrial_firebox_port_1'],
    },
  ],
};

const settingDefinitions = {
  fuel_type: {
    type: 'select' as const,
    label: 'Fuel Type',
    default: DEFAULT_FUEL_TYPE,
    options: [
      { label: 'Coal', value: 'Coal' },
      { label: 'Coke Fuel', value: 'Coke Fuel' },
      { label: 'Planks', value: 'Planks' },
      { label: 'Oak Log', value: 'Oak Log' },
    ],
  },
};

const r_industrial_firebox_01: SpecialRecipe = {
  base: r_industrial_firebox_01Base,

  settings: settingDefinitions,
  potentialInputs: commonPotentialInputs,
  resolveSettings: commonResolveSettings,
  compute: (context, base) => {
    const settings = context.settings;
    const cycleTime = getCycleTime(900000)(settings);
    const fuel = getFuel(settings);
    const fuelQty = getFuelQty(900000)(settings);

    const recipe = {
      name: `Sulfur Dioxide (${getFuelType(settings)})`,

      cycle_time: cycleTime,

      inputs: [
        {
          product_id: fuel.product_id,
          quantity: fuelQty,
          port_ids: ['m_industrial_firebox_port_2'],
        },
        { product_id: 'p_liquid_sulfur', quantity: 4.5, port_ids: ['m_industrial_firebox_port_3'] },
      ],
    };

    return addOakLogSodiumCarbonate(recipe, base, settings);
  },
};

const r_industrial_firebox_02: SpecialRecipe = {
  base: r_industrial_firebox_02Base,

  settings: settingDefinitions,
  potentialInputs: commonPotentialInputs,
  resolveSettings: commonResolveSettings,
  compute: (context, base) => {
    const settings = context.settings;
    const cycleTime = getCycleTime(900000)(settings);
    const fuel = getFuel(settings);
    const fuelQty = getFuelQty(900000)(settings);

    const recipe = {
      name: `Boron Production (${getFuelType(settings)})`,

      cycle_time: cycleTime,

      inputs: [
        {
          product_id: fuel.product_id,
          quantity: fuelQty,
          port_ids: ['m_industrial_firebox_port_2'],
        },
        { product_id: 'p_boric_acid', quantity: 2, port_ids: ['m_industrial_firebox_port_3'] },
      ],
    };

    return addOakLogSodiumCarbonate(recipe, base, settings);
  },
};

const r_industrial_firebox_03: SpecialRecipe = {
  base: r_industrial_firebox_03Base,

  settings: settingDefinitions,
  potentialInputs: commonPotentialInputs,
  resolveSettings: commonResolveSettings,
  compute: (context, base) => {
    const settings = context.settings;
    const cycleTime = getCycleTime(300000)(settings);
    const fuel = getFuel(settings);
    const fuelQty = getFuelQty(300000)(settings);

    const recipe = {
      name: `Water Heating (${getFuelType(settings)})`,

      cycle_time: cycleTime,

      inputs: [
        {
          product_id: fuel.product_id,
          quantity: fuelQty,
          port_ids: ['m_industrial_firebox_port_2'],
        },
        { product_id: 'p_water', quantity: 12, port_ids: ['m_industrial_firebox_port_3'] },
      ],
    };

    return addOakLogSodiumCarbonate(recipe, base, settings);
  },
};

const r_industrial_firebox_04: SpecialRecipe = {
  base: r_industrial_firebox_04Base,

  settings: settingDefinitions,
  potentialInputs: commonPotentialInputs,
  resolveSettings: commonResolveSettings,
  compute: (context, base) => {
    const settings = context.settings;
    const cycleTime = getCycleTime(300000)(settings);
    const fuel = getFuel(settings);
    const fuelQty = getFuelQty(300000)(settings);

    const recipe = {
      name: `Filtered Water Heating (${getFuelType(settings)})`,

      cycle_time: cycleTime,

      inputs: [
        {
          product_id: fuel.product_id,
          quantity: fuelQty,
          port_ids: ['m_industrial_firebox_port_2'],
        },
        { product_id: 'p_filtered_water', quantity: 12, port_ids: ['m_industrial_firebox_port_3'] },
      ],
    };

    return addOakLogSodiumCarbonate(recipe, base, settings);
  },
};

const r_industrial_firebox_05: SpecialRecipe = {
  base: r_industrial_firebox_05Base,

  settings: settingDefinitions,
  potentialInputs: commonPotentialInputs,
  resolveSettings: commonResolveSettings,
  compute: (context, base) => {
    const settings = context.settings;
    const cycleTime = getCycleTime(300000)(settings);
    const fuel = getFuel(settings);
    const fuelQty = getFuelQty(300000)(settings);

    const recipe = {
      name: `Distilled Water Heating (${getFuelType(settings)})`,

      cycle_time: cycleTime,

      inputs: [
        {
          product_id: fuel.product_id,
          quantity: fuelQty,
          port_ids: ['m_industrial_firebox_port_2'],
        },
        {
          product_id: 'p_distilled_water',
          quantity: 12,
          port_ids: ['m_industrial_firebox_port_3'],
        },
      ],
    };

    return addOakLogSodiumCarbonate(recipe, base, settings);
  },
};

const r_industrial_firebox_06: SpecialRecipe = {
  base: r_industrial_firebox_06Base,

  settings: settingDefinitions,
  potentialInputs: commonPotentialInputs,
  resolveSettings: commonResolveSettings,
  compute: (context, base) => {
    const settings = context.settings;
    const cycleTime = getCycleTime(300000)(settings);
    const fuel = getFuel(settings);
    const fuelQty = getFuelQty(300000)(settings);

    const recipe = {
      name: `Salt Solution Separation (${getFuelType(settings)})`,

      cycle_time: cycleTime,

      inputs: [
        {
          product_id: fuel.product_id,
          quantity: fuelQty,
          port_ids: ['m_industrial_firebox_port_2'],
        },
        {
          product_id: 'p_concentrated_salt_solution',
          quantity: 12,
          port_ids: ['m_industrial_firebox_port_3'],
        },
      ],
    };

    return addOakLogSodiumCarbonate(recipe, base, settings);
  },
};

const r_industrial_firebox_07: SpecialRecipe = {
  base: r_industrial_firebox_07Base,

  settings: {},
  compute: () => {
    const recipe = {};

    return recipe;
  },
};

export {
  r_industrial_firebox_01,
  r_industrial_firebox_02,
  r_industrial_firebox_03,
  r_industrial_firebox_04,
  r_industrial_firebox_05,
  r_industrial_firebox_06,
  r_industrial_firebox_07,
};
