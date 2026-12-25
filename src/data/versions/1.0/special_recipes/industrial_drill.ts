import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { clamp } from '../../../../utils/precision';

const getOutput = (base: number, temperature: number) => {
  const multiplier = clamp(temperature / 100, 0, 4);
  return Math.ceil(+(base * multiplier).toFixed(6));
};

const r_industrial_drill_01Base: SpecialRecipe['base'] = {
  id: 'r_industrial_drill_01',
  name: 'Raw Iron Extraction',
  machine_id: 'm_industrial_drill',
  cycle_time: 8,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_steam',
      quantity: 720,
      port_ids: ['m_industrial_drill_port_1'],
    },
  ],
  outputs: [
    {
      product_id: 'p_raw_iron',
      quantity: 40,
      temperature: 18,
      port_ids: ['m_industrial_drill_port_2'],
    },
  ],
};

const r_industrial_drill_02Base: SpecialRecipe['base'] = {
  id: 'r_industrial_drill_02',
  name: 'Raw Copper Extraction',
  machine_id: 'm_industrial_drill',
  cycle_time: 8,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_steam',
      quantity: 720,
      port_ids: ['m_industrial_drill_port_1'],
    },
  ],
  outputs: [
    {
      product_id: 'p_raw_copper',
      quantity: 40,
      temperature: 18,
      port_ids: ['m_industrial_drill_port_2'],
    },
  ],
};

const r_industrial_drill_03Base: SpecialRecipe['base'] = {
  id: 'r_industrial_drill_03',
  name: 'Bauxite Residue Extraction',
  machine_id: 'm_industrial_drill',
  cycle_time: 8,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_steam',
      quantity: 720,
      port_ids: ['m_industrial_drill_port_1'],
    },
  ],
  outputs: [
    {
      product_id: 'p_bauxite_residue',
      quantity: 2,
      temperature: 18,
      port_ids: ['m_industrial_drill_port_2'],
    },
  ],
};

const settingDefinitions = {
  steam_temp: {
    type: 'number' as const,
    label: 'Steam Temperature (°C)',
    default: 400,
    min: -273.15,
  },
};

const thermalInlets = {
  0: 'steam_temp',
};

const r_industrial_drill_01: SpecialRecipe = {
  base: r_industrial_drill_01Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperature = context.temperatures[0];
    const recipe = {
      outputs: [
        {
          product_id: 'p_raw_iron',
          quantity: getOutput(10, temperature),
          temperature: 18,
          port_ids: ['m_industrial_drill_port_2'],
        },
      ],
    };

    return recipe;
  },
};

const r_industrial_drill_02: SpecialRecipe = {
  base: r_industrial_drill_02Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperature = context.temperatures[0];
    const recipe = {
      outputs: [
        {
          product_id: 'p_raw_copper',
          quantity: getOutput(10, temperature),
          temperature: 18,
          port_ids: ['m_industrial_drill_port_2'],
        },
      ],
    };

    return recipe;
  },
};

const r_industrial_drill_03: SpecialRecipe = {
  base: r_industrial_drill_03Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperature = context.temperatures[0];
    const recipe = {
      outputs: [
        {
          product_id: 'p_bauxite_residue',
          quantity: getOutput(0.5, temperature),
          temperature: 18,
          port_ids: ['m_industrial_drill_port_2'],
        },
      ],
    };

    return recipe;
  },
};

export { r_industrial_drill_01, r_industrial_drill_02, r_industrial_drill_03 };
