import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { clamp } from '../../../../utils/precision';

const r_air_separation_unit_01Base: SpecialRecipe['base'] = {
  id: 'r_air_separation_unit_01',
  name: 'Air Separation',
  machine_id: 'm_air_separation_unit',
  cycle_time: 1,
  power_use: 20000000,
  power_type: 'HV',
  pollution: 0,
  inputs: [],
  outputs: [
    {
      product_id: 'p_liquid_nitrogen',
      quantity: 60,
      temperature: -205,
      voidable: true,
      port_ids: ['m_air_separation_unit_port_2'],
    },
    {
      product_id: 'p_liquid_oxygen',
      quantity: 15,
      temperature: -190,
      voidable: true,
      port_ids: ['m_air_separation_unit_port_3'],
    },
    {
      product_id: 'p_liquid_argon',
      quantity: 3,
      temperature: -195,
      voidable: true,
      port_ids: ['m_air_separation_unit_port_4'],
    },
    {
      product_id: 'p_residue',
      quantity: 1,
      temperature: 18,
      port_ids: ['m_air_separation_unit_port_1'],
    },
  ],
};

const r_air_separation_unit_01: SpecialRecipe = {
  base: r_air_separation_unit_01Base,

  settings: {},
  compute: (context) => {
    const globalSettings = context.helpers.globalSettings;
    const pollution = (globalSettings?.global_pollution as number) ?? 10;
    const residueQuantity = clamp(pollution / 10, 1, 20);

    const recipe = {
      outputs: [
        {
          product_id: 'p_liquid_nitrogen',
          quantity: 60,
          temperature: -205,
          voidable: true,
          port_ids: ['m_air_separation_unit_port_2'],
        },
        {
          product_id: 'p_liquid_oxygen',
          quantity: 15,
          temperature: -190,
          voidable: true,
          port_ids: ['m_air_separation_unit_port_3'],
        },
        {
          product_id: 'p_liquid_argon',
          quantity: 3,
          temperature: -195,
          voidable: true,
          port_ids: ['m_air_separation_unit_port_4'],
        },
        {
          product_id: 'p_residue',
          quantity: residueQuantity,
          temperature: 18,
          port_ids: ['m_air_separation_unit_port_1'],
        },
      ],
    };

    return recipe;
  },
};

export { r_air_separation_unit_01 };
