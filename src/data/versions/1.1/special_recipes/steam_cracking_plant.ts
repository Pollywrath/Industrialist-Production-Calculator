import type { SpecialRecipe } from '../../../../types/specialRecipes';

const calculateCycleTime = (tempC: number): number =>
  Math.min(Math.max(30 - 1.1 * 0.075 * tempC, 3), 30);

const r_steam_cracking_plant_01Base: SpecialRecipe['base'] = {
  id: 'r_steam_cracking_plant_01',
  name: 'Crude Oil Cracking',
  machine_id: 'm_steam_cracking_plant',
  cycle_time: 3,
  power_use: 60000,
  power_type: 'MV',
  pollution: 0.432,
  inputs: [
    {
      product_id: 'p_crude_oil',
      quantity: 2,
      port_ids: ['m_steam_cracking_plant_port_1'],
    },
    {
      product_id: 'p_steam',
      quantity: 150,
      port_ids: ['m_steam_cracking_plant_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_paraxylene',
      quantity: 2,
      temperature: 18,
      port_ids: ['m_steam_cracking_plant_port_3'],
    },
    {
      product_id: 'p_ethylene',
      quantity: 3,
      temperature: 18,
      port_ids: ['m_steam_cracking_plant_port_4'],
    },
  ],
};

const r_steam_cracking_plant_02Base: SpecialRecipe['base'] = {
  id: 'r_steam_cracking_plant_02',
  name: 'Light Oil Cracking',
  machine_id: 'm_steam_cracking_plant',
  cycle_time: 3,
  power_use: 60000,
  power_type: 'MV',
  pollution: 0.432,
  inputs: [
    {
      product_id: 'p_light_oil',
      quantity: 15,
      port_ids: ['m_steam_cracking_plant_port_1'],
    },
    {
      product_id: 'p_steam',
      quantity: 150,
      port_ids: ['m_steam_cracking_plant_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_crude_diesel',
      quantity: 12,
      temperature: 18,
      port_ids: ['m_steam_cracking_plant_port_3'],
    },
    {
      product_id: 'p_residue',
      quantity: 3,
      temperature: 18,
      port_ids: ['m_steam_cracking_plant_port_4'],
    },
  ],
};

const r_steam_cracking_plant_03Base: SpecialRecipe['base'] = {
  id: 'r_steam_cracking_plant_03',
  name: 'Heavy Oil Cracking (Steam)',
  machine_id: 'm_steam_cracking_plant',
  cycle_time: 3,
  power_use: 60000,
  power_type: 'MV',
  pollution: 0.432,
  inputs: [
    {
      product_id: 'p_heavy_oil',
      quantity: 20,
      port_ids: ['m_steam_cracking_plant_port_1'],
    },
    {
      product_id: 'p_steam',
      quantity: 150,
      port_ids: ['m_steam_cracking_plant_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_light_oil',
      quantity: 12,
      temperature: 18,
      port_ids: ['m_steam_cracking_plant_port_3'],
    },
    {
      product_id: 'p_residue',
      quantity: 8,
      temperature: 18,
      port_ids: ['m_steam_cracking_plant_port_4'],
    },
  ],
};

const r_steam_cracking_plant_04Base: SpecialRecipe['base'] = {
  id: 'r_steam_cracking_plant_04',
  name: 'Heavy Oil Cracking (Hydrogen)',
  machine_id: 'm_steam_cracking_plant',
  cycle_time: 3,
  power_use: 60000,
  power_type: 'MV',
  pollution: 0.432,
  inputs: [
    {
      product_id: 'p_heavy_oil',
      quantity: 20,
      port_ids: ['m_steam_cracking_plant_port_1'],
    },
    {
      product_id: 'p_hydrogen',
      quantity: 3,
      port_ids: ['m_steam_cracking_plant_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_naphtha',
      quantity: 15,
      temperature: 18,
      port_ids: ['m_steam_cracking_plant_port_3'],
    },
    {
      product_id: 'p_residue',
      quantity: 5,
      temperature: 18,
      port_ids: ['m_steam_cracking_plant_port_4'],
    },
  ],
};

const r_steam_cracking_plant_05Base: SpecialRecipe['base'] = {
  id: 'r_steam_cracking_plant_05',
  name: 'Naphtha Cracking (Hydrogen)',
  machine_id: 'm_steam_cracking_plant',
  cycle_time: 3,
  power_use: 60000,
  power_type: 'MV',
  pollution: 0.432,
  inputs: [
    {
      product_id: 'p_naphtha',
      quantity: 20,
      port_ids: ['m_steam_cracking_plant_port_1'],
    },
    {
      product_id: 'p_hydrogen',
      quantity: 3,
      port_ids: ['m_steam_cracking_plant_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_light_oil',
      quantity: 15,
      temperature: 18,
      port_ids: ['m_steam_cracking_plant_port_3'],
    },
    {
      product_id: 'p_residue',
      quantity: 5,
      temperature: 18,
      port_ids: ['m_steam_cracking_plant_port_4'],
    },
  ],
};

const r_steam_cracking_plant_06Base: SpecialRecipe['base'] = {
  id: 'r_steam_cracking_plant_06',
  name: 'NGL Cracking',
  machine_id: 'm_steam_cracking_plant',
  cycle_time: 3,
  power_use: 60000,
  power_type: 'MV',
  pollution: 0.432,
  inputs: [
    {
      product_id: 'p_ngl',
      quantity: 12,
      port_ids: ['m_steam_cracking_plant_port_1'],
    },
    {
      product_id: 'p_steam',
      quantity: 150,
      port_ids: ['m_steam_cracking_plant_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_ethylene',
      quantity: 12,
      temperature: 18,
      port_ids: ['m_steam_cracking_plant_port_3'],
    },
    {
      product_id: 'p_hydrogen',
      quantity: 12,
      temperature: 18,
      port_ids: ['m_steam_cracking_plant_port_4'],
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
  1: 'steam_temp',
};

const r_steam_cracking_plant_01: SpecialRecipe = {
  base: r_steam_cracking_plant_01Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperatures = context.temperatures;
    const steamTemp = temperatures[1] as number;
    const cycleTime = calculateCycleTime(steamTemp);

    const recipe = {
      cycle_time: cycleTime,
    };

    return recipe;
  },
};

const r_steam_cracking_plant_02: SpecialRecipe = {
  base: r_steam_cracking_plant_02Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperatures = context.temperatures;
    const steamTemp = temperatures[1] as number;
    const cycleTime = calculateCycleTime(steamTemp);

    const recipe = {
      cycle_time: cycleTime,
    };

    return recipe;
  },
};

const r_steam_cracking_plant_03: SpecialRecipe = {
  base: r_steam_cracking_plant_03Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperatures = context.temperatures;
    const steamTemp = temperatures[1] as number;
    const cycleTime = calculateCycleTime(steamTemp);

    const recipe = {
      cycle_time: cycleTime,
    };

    return recipe;
  },
};

const r_steam_cracking_plant_04: SpecialRecipe = {
  base: r_steam_cracking_plant_04Base,

  settings: {},
  compute: () => {
    const recipe = {};
    return recipe;
  },
};

const r_steam_cracking_plant_05: SpecialRecipe = {
  base: r_steam_cracking_plant_05Base,

  settings: {},
  compute: () => {
    const recipe = {};
    return recipe;
  },
};

const r_steam_cracking_plant_06: SpecialRecipe = {
  base: r_steam_cracking_plant_06Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperatures = context.temperatures;
    const steamTemp = temperatures[1] as number;
    const cycleTime = calculateCycleTime(steamTemp);

    const recipe = {
      cycle_time: cycleTime,
    };

    return recipe;
  },
};

export {
  r_steam_cracking_plant_01,
  r_steam_cracking_plant_02,
  r_steam_cracking_plant_03,
  r_steam_cracking_plant_04,
  r_steam_cracking_plant_05,
  r_steam_cracking_plant_06,
};
