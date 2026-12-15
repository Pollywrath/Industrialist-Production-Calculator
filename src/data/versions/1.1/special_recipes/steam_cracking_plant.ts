import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';

const calculateCycleTime = (tempC: number): number =>
  Math.min(Math.max(30 - 1.1 * 0.075 * tempC, 3), 30);

const settingDefinitions = {
  steam_temp: {
    type: 'number' as const,
    label: 'Steam Temperature (°C)',
    default: 400,
    min: -273.15,
  },
};

const inputTemperatureSettings = {
  1: 'steam_temp',
};

export const steam_cracking_plant_01: SpecialRecipe = {
  id: 'r_steam_cracking_plant_01',
  name: 'Crude Oil Cracking',
  machine_id: 'm_steam_cracking_plant',
  settings: settingDefinitions,
  inputTemperatureSettings,
  compute: (settings) => {
    const steamTemp = (settings.steam_temp as number) ?? 400;
    const cycleTime = calculateCycleTime(steamTemp);

    const recipe: Recipe = {
      id: 'r_steam_cracking_plant_01',
      name: 'Crude Oil Cracking',
      machine_id: 'm_steam_cracking_plant',
      cycle_time: cycleTime,
      power_use: 60000,
      power_type: 'MV',
      pollution: 0.432,
      inputs: [
        { product_id: 'p_crude_oil', quantity: 2, port_ids: ['m_steam_cracking_plant_port_2'] },
        { product_id: 'p_steam', quantity: 150, port_ids: ['m_steam_cracking_plant_port_1'] },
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

    return recipe;
  },
};

export const steam_cracking_plant_02: SpecialRecipe = {
  id: 'r_steam_cracking_plant_02',
  name: 'Light Oil Cracking',
  machine_id: 'm_steam_cracking_plant',
  settings: settingDefinitions,
  inputTemperatureSettings,
  compute: (settings) => {
    const steamTemp = (settings.steam_temp as number) ?? 400;
    const cycleTime = calculateCycleTime(steamTemp);

    const recipe: Recipe = {
      id: 'r_steam_cracking_plant_02',
      name: 'Light Oil Cracking',
      machine_id: 'm_steam_cracking_plant',
      cycle_time: cycleTime,
      power_use: 60000,
      power_type: 'MV',
      pollution: 0.432,
      inputs: [
        { product_id: 'p_light_oil', quantity: 15, port_ids: ['m_steam_cracking_plant_port_2'] },
        { product_id: 'p_steam', quantity: 150, port_ids: ['m_steam_cracking_plant_port_1'] },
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

    return recipe;
  },
};

export const steam_cracking_plant_03: SpecialRecipe = {
  id: 'r_steam_cracking_plant_03',
  name: 'Heavy Oil Cracking (Steam)',
  machine_id: 'm_steam_cracking_plant',
  settings: settingDefinitions,
  inputTemperatureSettings,
  compute: (settings) => {
    const steamTemp = (settings.steam_temp as number) ?? 400;
    const cycleTime = calculateCycleTime(steamTemp);

    const recipe: Recipe = {
      id: 'r_steam_cracking_plant_03',
      name: 'Heavy Oil Cracking (Steam)',
      machine_id: 'm_steam_cracking_plant',
      cycle_time: cycleTime,
      power_use: 60000,
      power_type: 'MV',
      pollution: 0.432,
      inputs: [
        { product_id: 'p_heavy_oil', quantity: 20, port_ids: ['m_steam_cracking_plant_port_2'] },
        { product_id: 'p_steam', quantity: 150, port_ids: ['m_steam_cracking_plant_port_1'] },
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

    return recipe;
  },
};

export const steam_cracking_plant_04: SpecialRecipe = {
  id: 'r_steam_cracking_plant_04',
  name: 'Heavy Oil Cracking (Hydrogen)',
  machine_id: 'm_steam_cracking_plant',
  settings: {},
  compute: () => {
    const recipe: Recipe = {
      id: 'r_steam_cracking_plant_04',
      name: 'Heavy Oil Cracking (Hydrogen)',
      machine_id: 'm_steam_cracking_plant',
      cycle_time: 3,
      power_use: 60000,
      power_type: 'MV',
      pollution: 0.432,
      inputs: [
        { product_id: 'p_heavy_oil', quantity: 20, port_ids: ['m_steam_cracking_plant_port_2'] },
        { product_id: 'p_hydrogen', quantity: 3, port_ids: ['m_steam_cracking_plant_port_1'] },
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
    return recipe;
  },
};

export const steam_cracking_plant_05: SpecialRecipe = {
  id: 'r_steam_cracking_plant_05',
  name: 'Naphtha Cracking (Hydrogen)',
  machine_id: 'm_steam_cracking_plant',
  settings: {},
  compute: () => {
    const recipe: Recipe = {
      id: 'r_steam_cracking_plant_05',
      name: 'Naphtha Cracking (Hydrogen)',
      machine_id: 'm_steam_cracking_plant',
      cycle_time: 3,
      power_use: 60000,
      power_type: 'MV',
      pollution: 0.432,
      inputs: [
        { product_id: 'p_naphtha', quantity: 20, port_ids: ['m_steam_cracking_plant_port_2'] },
        { product_id: 'p_hydrogen', quantity: 3, port_ids: ['m_steam_cracking_plant_port_1'] },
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
    return recipe;
  },
};

export const steam_cracking_plant_06: SpecialRecipe = {
  id: 'r_steam_cracking_plant_06',
  name: 'NGL Cracking',
  machine_id: 'm_steam_cracking_plant',
  settings: settingDefinitions,
  inputTemperatureSettings,
  compute: (settings) => {
    const steamTemp = (settings.steam_temp as number) ?? 400;
    const cycleTime = calculateCycleTime(steamTemp);

    const recipe: Recipe = {
      id: 'r_steam_cracking_plant_06',
      name: 'NGL Cracking',
      machine_id: 'm_steam_cracking_plant',
      cycle_time: cycleTime,
      power_use: 60000,
      power_type: 'MV',
      pollution: 0.432,
      inputs: [
        { product_id: 'p_ngl', quantity: 12, port_ids: ['m_steam_cracking_plant_port_2'] },
        { product_id: 'p_steam', quantity: 150, port_ids: ['m_steam_cracking_plant_port_1'] },
      ],
      outputs: [
        {
          product_id: 'p_ethylene',
          quantity: 12,
          temperature: 18,
        },
        {
          product_id: 'p_hydrogen',
          quantity: 12,
          temperature: 18,
        },
      ],
    };

    return recipe;
  },
};
