import type { SpecialRecipe } from '../../../../types/specialRecipes';

const r_item_dump_01Base: SpecialRecipe['base'] = {
  id: 'r_item_dump_01',
  name: 'Dump Items',
  machine_id: 'm_item_dump',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'any_item',
      quantity: 30,
      variable: true,
      pollutionPerFlow: 0.021666666666666667,
      port_ids: ['m_item_dump_port_2', 'm_item_dump_port_1'],
    },
    {
      product_id: 'any_item',
      quantity: 30,
      variable: true,
      pollutionPerFlow: 0.021666666666666667,
      port_ids: ['m_item_dump_port_2', 'm_item_dump_port_1'],
    },
  ],
  outputs: [],
};

const r_item_dump_01: SpecialRecipe = {
  base: r_item_dump_01Base,

  isSellTrash: true,
  autocompleteDisposalPriority: 'primary',
  pollutionIndependentOfMachineCount: true,
  settings: {},
  compute: (context) => {
    const helpers = context.helpers;
    let item1 = 'any_item';
    if (helpers?.hasConnection('input', 0)) {
      item1 = helpers.resolveProduct('input', 0) || 'any_item';
    }
    let item2 = 'any_item';
    if (helpers?.hasConnection('input', 1)) {
      item2 = helpers.resolveProduct('input', 1) || 'any_item';
    }

    const flow1 = helpers?.getFlowRate?.('input', 0) ?? 30;
    const flow2 = helpers?.getFlowRate?.('input', 1) ?? 30;
    const pollution = ((flow1 + flow2) * 13) / 600;

    const recipe = {
      pollution,
      inputs: [
        {
          product_id: item1,
          quantity: 30,
          variable: true,
          pollutionPerFlow: 13 / 600,
          port_ids: ['m_item_dump_port_2', 'm_item_dump_port_1'],
        },
        {
          product_id: item2,
          quantity: 30,
          variable: true,
          pollutionPerFlow: 13 / 600,
          port_ids: ['m_item_dump_port_2', 'm_item_dump_port_1'],
        },
      ],
    };

    return recipe;
  },
};

export { r_item_dump_01 };
