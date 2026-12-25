import type { SpecialRecipe } from '../../../../types/specialRecipes';

const DEFAULT_QUANTITY = 1;
const DEFAULT_TEMPERATURE = 18;
const MIN_TEMPERATURE = -273.15;
const MAX_TEMPERATURE = 1000000;

const r_fluid_spawner_01Base: SpecialRecipe['base'] = {
  id: 'r_fluid_spawner_01',
  name: 'Fluid Spawner',
  machine_id: 'm_fluid_spawner',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [],
  outputs: [
    {
      product_id: 'p_water',
      quantity: 1,
      temperature: 18,
      handle_type: 'fluid',
      port_ids: [
        'm_fluid_spawner_port_7',
        'm_fluid_spawner_port_8',
        'm_fluid_spawner_port_1',
        'm_fluid_spawner_port_2',
        'm_fluid_spawner_port_3',
        'm_fluid_spawner_port_6',
        'm_fluid_spawner_port_4',
        'm_fluid_spawner_port_5',
      ],
    },
  ],
};

const r_fluid_spawner_01: SpecialRecipe = {
  base: r_fluid_spawner_01Base,

  settings: {
    product_id: {
      type: 'product',
      label: 'Product',
      default: 'p_water',
      productType: 'Fluid',
    },
    quantity: {
      type: 'number',
      label: 'Quantity per second',
      default: DEFAULT_QUANTITY,
      min: 0,
      step: 0.01,
    },
    temperature: {
      type: 'number',
      label: 'Temperature (C)',
      default: DEFAULT_TEMPERATURE,
      min: MIN_TEMPERATURE,
      max: MAX_TEMPERATURE,
      step: 0.01,
    },
  },
  potentialOutputProductTypes: ['Fluid'],
  resolveSettings: (productId) => ({ product_id: productId }),
  compute: (context) => {
    const settings = context.settings;
    const productId = settings.product_id as string;
    const quantity = settings.quantity as number;
    const temperature = settings.temperature as number;

    const recipe = {
      outputs: [
        {
          product_id: productId,
          quantity,
          temperature,
          handle_type: 'fluid' as const,
          port_ids: [
            'm_fluid_spawner_port_7',
            'm_fluid_spawner_port_8',
            'm_fluid_spawner_port_1',
            'm_fluid_spawner_port_2',
            'm_fluid_spawner_port_3',
            'm_fluid_spawner_port_6',
            'm_fluid_spawner_port_4',
            'm_fluid_spawner_port_5',
          ],
        },
      ],
    };

    return recipe;
  },
};

export { r_fluid_spawner_01 };
