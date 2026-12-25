import type { SpecialRecipe } from '../../../../types/specialRecipes';

const r_festive_cooling_tower_01Base: SpecialRecipe['base'] = {
  id: 'r_festive_cooling_tower_01',
  name: 'Distilled Water Cooling',
  machine_id: 'm_festive_cooling_tower',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 800,
      port_ids: ['m_festive_cooling_tower_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 800,
      temperature: 106.66666666666667,
      port_ids: ['m_festive_cooling_tower_port_1'],
    },
  ],
};

const settingDefinitions = {
  distilled_water_temp: {
    type: 'number' as const,
    label: 'Distilled Water Temperature (°C)',
    default: 320,
    min: -273.15,
  },
};

const thermalInlets = {
  0: 'distilled_water_temp',
};

const r_festive_cooling_tower_01: SpecialRecipe = {
  base: r_festive_cooling_tower_01Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  getAutocompleteSettings: (defaults) => [{ ...defaults, distilled_water_temp: 63 }],
  compute: (context) => {
    const temperatures = context.temperatures;
    const inputTemp = temperatures[0] as number;
    const outputTemp = Math.max(inputTemp / 3, 21);

    const recipe = {
      outputs: [
        {
          product_id: 'p_distilled_water',
          quantity: 800,
          temperature: outputTemp,
          port_ids: ['m_festive_cooling_tower_port_1'],
        },
      ],
    };

    return recipe;
  },
};

export { r_festive_cooling_tower_01 };
