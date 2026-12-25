import type { SpecialRecipe } from '../../../../types/specialRecipes';

const DEFAULT_QUANTITY = 1;
const DEFAULT_TEMPERATURE = 18;

const r_item_spawner_01Base: SpecialRecipe['base'] = {
  id: 'r_item_spawner_01',
  name: 'Item Spawner',
  machine_id: 'm_item_spawner',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [],
  outputs: [
    {
      product_id: 'p_oak_log',
      quantity: 1,
      temperature: 18,
      handle_type: 'item',
      port_ids: [
        'm_item_spawner_port_7',
        'm_item_spawner_port_8',
        'm_item_spawner_port_2',
        'm_item_spawner_port_3',
        'm_item_spawner_port_5',
        'm_item_spawner_port_4',
        'm_item_spawner_port_6',
        'm_item_spawner_port_1',
      ],
    },
  ],
};

const r_item_spawner_01: SpecialRecipe = {
  base: r_item_spawner_01Base,

  settings: {
    product_id: {
      type: 'product',
      label: 'Product',
      default: 'p_oak_log',
      productType: 'Item',
    },
    quantity: {
      type: 'number',
      label: 'Quantity per second',
      default: DEFAULT_QUANTITY,
      min: 0,
      step: 0.01,
    },
  },
  potentialOutputProductTypes: ['Item'],
  resolveSettings: (productId) => ({ product_id: productId }),
  compute: (context) => {
    const settings = context.settings;
    const productId = settings.product_id as string;
    const quantity = settings.quantity as number;

    const recipe = {
      outputs: [
        {
          product_id: productId,
          quantity,
          temperature: DEFAULT_TEMPERATURE,
          handle_type: 'item' as const,
          port_ids: [
            'm_item_spawner_port_7',
            'm_item_spawner_port_8',
            'm_item_spawner_port_2',
            'm_item_spawner_port_3',
            'm_item_spawner_port_5',
            'm_item_spawner_port_4',
            'm_item_spawner_port_6',
            'm_item_spawner_port_1',
          ],
        },
      ],
    };

    return recipe;
  },
};

export { r_item_spawner_01 };
