import type { SpecialRecipe } from '../../../../types/specialRecipes';

const r_research_station2_01Base: SpecialRecipe['base'] = {
  id: 'r_research_station2_01',
  name: 'Research Station 2',
  machine_id: 'm_research_station2',
  cycle_time: 1,
  power_use: 17000,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'any_item',
      quantity: 0.5,
      port_ids: ['m_research_station2_port_2'],
    },
  ],
  outputs: [],
};

const r_research_station2_01: SpecialRecipe = {
  base: r_research_station2_01Base,

  isSellTrash: true,
  settings: {},
  compute: (context) => {
    const helpers = context.helpers;
    const resolvedItem = helpers?.hasConnection('input', 0)
      ? helpers.resolveProduct('input', 0) || 'any_item'
      : 'any_item';

    const recipe = {
      inputs: [
        { product_id: resolvedItem, quantity: 0.5, port_ids: ['m_research_station2_port_2'] },
      ],
    };

    return recipe;
  },
};

export { r_research_station2_01 };
