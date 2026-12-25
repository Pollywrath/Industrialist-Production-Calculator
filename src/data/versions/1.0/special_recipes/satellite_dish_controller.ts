import type { SpecialRecipe } from '../../../../types/specialRecipes';

const r_satellite_dish_controller_01Base: SpecialRecipe['base'] = {
  id: 'r_satellite_dish_controller_01',
  name: 'Satellite Dish Controller',
  machine_id: 'm_satellite_dish_controller',
  cycle_time: 1,
  power_use: 75000,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'any_fluid',
      quantity: 0.5,
      port_ids: ['m_satellite_dish_controller_port_1'],
    },
  ],
  outputs: [],
};

const r_satellite_dish_controller_01: SpecialRecipe = {
  base: r_satellite_dish_controller_01Base,

  isSellTrash: true,
  settings: {},
  compute: (context) => {
    const helpers = context.helpers;
    const resolvedFluid = helpers?.hasConnection('input', 0)
      ? helpers.resolveProduct('input', 0) || 'any_fluid'
      : 'any_fluid';

    const recipe = {
      inputs: [
        {
          product_id: resolvedFluid,
          quantity: 0.5,
          port_ids: ['m_satellite_dish_controller_port_1'],
        },
      ],
    };

    return recipe;
  },
};

export { r_satellite_dish_controller_01 };
