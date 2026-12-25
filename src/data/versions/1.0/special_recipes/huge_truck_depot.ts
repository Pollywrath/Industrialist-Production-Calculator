import type { SpecialRecipe } from '../../../../types/specialRecipes';

const r_huge_truck_depot_01Base: SpecialRecipe['base'] = {
  id: 'r_huge_truck_depot_01',
  name: 'Sell Item',
  machine_id: 'm_huge_truck_depot',
  cycle_time: 80,
  power_use: 0,
  power_type: 'MV',
  pollution: 0.27,
  inputs: [
    {
      product_id: 'any_item',
      quantity: 400,
      port_ids: ['m_huge_truck_depot_port_1'],
    },
  ],
  outputs: [],
};

const r_huge_truck_depot_01: SpecialRecipe = {
  base: r_huge_truck_depot_01Base,

  isSellTrash: true,
  autocompleteDisposalPriority: 'last-resort',
  settings: {},
  compute: (context) => {
    const helpers = context.helpers;
    let resolvedItem = 'any_item';
    if (helpers?.hasConnection('input', 0)) {
      resolvedItem = helpers.resolveProduct('input', 0) || 'any_item';
    }

    const recipe = {
      inputs: [
        { product_id: resolvedItem, quantity: 400, port_ids: ['m_huge_truck_depot_port_1'] },
      ],
    };

    return recipe;
  },
};

export { r_huge_truck_depot_01 };
