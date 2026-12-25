import type { SpecialRecipe } from '../../../../types/specialRecipes';

const r_van_depot_01Base: SpecialRecipe['base'] = {
  id: 'r_van_depot_01',
  name: 'Sell Item',
  machine_id: 'm_van_depot',
  cycle_time: 80,
  power_use: 0,
  power_type: 'MV',
  pollution: 0.027,
  inputs: [
    {
      product_id: 'any_item',
      quantity: 85,
      port_ids: ['m_van_depot_port_1'],
    },
  ],
  outputs: [],
};

const r_van_depot_01: SpecialRecipe = {
  base: r_van_depot_01Base,

  isSellTrash: true,
  autocompleteDisposalPriority: 'last-resort',
  settings: {},
  compute: (context) => {
    const helpers = context.helpers;
    const resolvedItem = helpers?.hasConnection('input', 0)
      ? helpers.resolveProduct('input', 0) || 'any_item'
      : 'any_item';

    const recipe = {
      inputs: [{ product_id: resolvedItem, quantity: 85, port_ids: ['m_van_depot_port_1'] }],
    };

    return recipe;
  },
};

export { r_van_depot_01 };
