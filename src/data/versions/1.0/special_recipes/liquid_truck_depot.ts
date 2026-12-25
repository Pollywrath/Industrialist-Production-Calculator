import type { SpecialRecipe } from '../../../../types/specialRecipes';

const r_liquid_truck_depot_01Base: SpecialRecipe['base'] = {
  id: 'r_liquid_truck_depot_01',
  name: 'Sell Fluid',
  machine_id: 'm_liquid_truck_depot',
  cycle_time: 80,
  power_use: 0,
  power_type: 'MV',
  pollution: 0.036,
  inputs: [
    {
      product_id: 'any_fluid',
      quantity: 400,
      port_ids: ['m_liquid_truck_depot_port_1'],
    },
  ],
  outputs: [],
};

const r_liquid_truck_depot_01: SpecialRecipe = {
  base: r_liquid_truck_depot_01Base,

  isSellTrash: true,
  autocompleteDisposalPriority: 'last-resort',
  settings: {},
  compute: (context) => {
    const helpers = context.helpers;
    let resolvedFluid = 'any_fluid';
    if (helpers?.hasConnection('input', 0)) {
      resolvedFluid = helpers.resolveProduct('input', 0) || 'any_fluid';
    }

    const recipe = {
      inputs: [
        { product_id: resolvedFluid, quantity: 400, port_ids: ['m_liquid_truck_depot_port_1'] },
      ],
    };

    return recipe;
  },
};

export { r_liquid_truck_depot_01 };
