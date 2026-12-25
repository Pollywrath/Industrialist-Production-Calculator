import type { SpecialRecipe } from '../../../../types/specialRecipes';

const r_incinerator_01Base: SpecialRecipe['base'] = {
  id: 'r_incinerator_01',
  name: 'Burn Item',
  machine_id: 'm_incinerator',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 7.199999999999999,
  inputs: [
    {
      product_id: 'any_item',
      quantity: 40,
      port_ids: ['m_incinerator_port_2', 'm_incinerator_port_1'],
    },
  ],
  outputs: [],
};

const r_incinerator_01: SpecialRecipe = {
  base: r_incinerator_01Base,

  isSellTrash: true,
  autocompleteDisposalPriority: 'secondary',
  settings: {},
  compute: (context) => {
    const helpers = context.helpers;
    let resolvedFluid = 'any_item';
    if (helpers?.hasConnection('input', 0)) {
      resolvedFluid = helpers.resolveProduct('input', 0) || 'any_item';
    }

    const pollution = 0.18 * 40;

    const recipe = {
      pollution,
      inputs: [
        {
          product_id: resolvedFluid,
          quantity: 40,
          port_ids: ['m_incinerator_port_2', 'm_incinerator_port_1'],
        },
      ],
    };

    return recipe;
  },
};

export { r_incinerator_01 };
