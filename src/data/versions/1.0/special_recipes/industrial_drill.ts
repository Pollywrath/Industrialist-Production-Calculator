import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { clamp } from '../../../../utils/precision';

const settingDefinitions = {
  steam_temp: {
    type: 'number' as const,
    label: 'Steam Temperature (°C)',
    default: 400,
    min: -273.15,
  },
};

const inputTemperatureSettings = {
  0: 'steam_temp',
};

const getOutput = (base: number, settings: Record<string, unknown>) => {
  const temp = (settings.steam_temp as number) ?? 400;
  const multiplier = clamp(temp / 100, 0, 4);
  return Math.ceil(+(base * multiplier).toFixed(6));
};

export const m_industrial_drill_01: SpecialRecipe = {
  id: 'r_industrial_drill_01',
  name: 'Raw Iron Extraction',
  machine_id: 'm_industrial_drill',
  settings: settingDefinitions,
  inputTemperatureSettings,
  compute: (settings) => {
    const recipe: Recipe = {
      id: 'r_industrial_drill_01',
      name: 'Raw Iron Extraction',
      machine_id: 'm_industrial_drill',
      cycle_time: 8,
      power_use: 0,
      power_type: 'MV',
      pollution: 0,
      inputs: [{ product_id: 'p_steam', quantity: 720, port_ids: ['m_industrial_drill_port_1'] }],
      outputs: [
        {
          product_id: 'p_raw_iron',
          quantity: getOutput(10, settings),
          temperature: 18,
          port_ids: ['m_industrial_drill_port_2'],
        },
      ],
    };

    return recipe;
  },
};

export const m_industrial_drill_02: SpecialRecipe = {
  id: 'r_industrial_drill_02',
  name: 'Raw Copper Extraction',
  machine_id: 'm_industrial_drill',
  settings: settingDefinitions,
  inputTemperatureSettings,
  compute: (settings) => {
    const recipe: Recipe = {
      id: 'r_industrial_drill_02',
      name: 'Raw Copper Extraction',
      machine_id: 'm_industrial_drill',
      cycle_time: 8,
      power_use: 0,
      power_type: 'MV',
      pollution: 0,
      inputs: [{ product_id: 'p_steam', quantity: 720, port_ids: ['m_industrial_drill_port_1'] }],
      outputs: [
        {
          product_id: 'p_raw_copper',
          quantity: getOutput(10, settings),
          temperature: 18,
          port_ids: ['m_industrial_drill_port_2'],
        },
      ],
    };

    return recipe;
  },
};

export const m_industrial_drill_03: SpecialRecipe = {
  id: 'r_industrial_drill_03',
  name: 'Bauxite Residue Extraction',
  machine_id: 'm_industrial_drill',
  settings: settingDefinitions,
  inputTemperatureSettings,
  compute: (settings) => {
    const recipe: Recipe = {
      id: 'r_industrial_drill_03',
      name: 'Bauxite Residue Extraction',
      machine_id: 'm_industrial_drill',
      cycle_time: 8,
      power_use: 0,
      power_type: 'MV',
      pollution: 0,
      inputs: [{ product_id: 'p_steam', quantity: 720, port_ids: ['m_industrial_drill_port_1'] }],
      outputs: [
        {
          product_id: 'p_bauxite_residue',
          quantity: getOutput(0.5, settings),
          temperature: 18,
          port_ids: ['m_industrial_drill_port_2'],
        },
      ],
    };

    return recipe;
  },
};
