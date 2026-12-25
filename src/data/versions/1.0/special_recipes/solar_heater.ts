import type { SpecialRecipe } from '../../../../types/specialRecipes';

const r_solar_heater_01Base: SpecialRecipe['base'] = {
  id: 'r_solar_heater_01',
  name: 'Solar Water Heating',
  machine_id: 'm_solar_heater',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_water',
      quantity: 12,
      port_ids: ['m_solar_heater_port_1'],
    },
  ],
  outputs: [
    {
      product_id: 'p_water',
      quantity: 12,
      temperature: 88,
      port_ids: ['m_solar_heater_port_2'],
    },
  ],
};

const settingDefinitions = {
  input_temp: {
    type: 'number' as const,
    label: 'Input Temperature (C)',
    default: 18,
    min: -273.15,
  },
};

const thermalInlets = {
  0: 'input_temp',
};

const r_solar_heater_01: SpecialRecipe = {
  base: r_solar_heater_01Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperatures = context.temperatures;
    const inputTemp = temperatures[0] as number;
    const outputTemp = Math.min(inputTemp + 70, 150);

    const recipe = {
      outputs: [
        {
          product_id: 'p_water',
          quantity: 12,
          temperature: outputTemp,
          port_ids: ['m_solar_heater_port_2'],
        },
      ],
    };

    return recipe;
  },
};

export { r_solar_heater_01 };
