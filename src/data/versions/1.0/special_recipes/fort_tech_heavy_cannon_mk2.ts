import type { SpecialRecipe } from '../../../../types/specialRecipes';

const inputQty = 2;
const outputQty = 2;
const minTemp = -273.15;

const r_fort_tech_heavy_cannon_mk2_01Base: SpecialRecipe['base'] = {
  id: 'r_fort_tech_heavy_cannon_mk2_01',
  name: 'Water Cooling',
  machine_id: 'm_fort_tech_heavy_cannon_mk2',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_water',
      quantity: 2,
      port_ids: ['m_fort_tech_heavy_cannon_mk2_port_1'],
    },
  ],
  outputs: [
    {
      product_id: 'p_water',
      quantity: 2,
      temperature: -22,
      port_ids: ['m_fort_tech_heavy_cannon_mk2_port_3'],
    },
  ],
};

const r_fort_tech_heavy_cannon_mk2_02Base: SpecialRecipe['base'] = {
  id: 'r_fort_tech_heavy_cannon_mk2_02',
  name: 'Cannon Pollution Control',
  machine_id: 'm_fort_tech_heavy_cannon_mk2',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: -1.62,
  inputs: [],
  outputs: [],
};

const settingDefinitions = {
  input_temp: {
    type: 'number' as const,
    label: 'Input Temperature (°C)',
    default: 18,
    min: -273.15,
  },
};

const thermalInlets = {
  0: 'input_temp',
};

const r_fort_tech_heavy_cannon_mk2_01: SpecialRecipe = {
  base: r_fort_tech_heavy_cannon_mk2_01Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperatures = context.temperatures;
    const inputTemp = temperatures[0] as number;
    const outputTemp = Math.max(inputTemp - 40, minTemp);

    const recipe = {
      inputs: [
        {
          product_id: 'p_water',
          quantity: inputQty,
          port_ids: ['m_fort_tech_heavy_cannon_mk2_port_1'],
        },
      ],
      outputs: [
        {
          product_id: 'p_water',
          quantity: outputQty,
          temperature: outputTemp,
          port_ids: ['m_fort_tech_heavy_cannon_mk2_port_3'],
        },
      ],
    };

    return recipe;
  },
};

const r_fort_tech_heavy_cannon_mk2_02: SpecialRecipe = {
  base: r_fort_tech_heavy_cannon_mk2_02Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: () => {
    const recipe = {};

    return recipe;
  },
};

export { r_fort_tech_heavy_cannon_mk2_01, r_fort_tech_heavy_cannon_mk2_02 };
