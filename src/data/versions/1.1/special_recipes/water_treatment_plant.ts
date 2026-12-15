import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { clamp } from '../../../../utils/precision';

const settingDefinitions = {
  steam_temp: {
    type: 'number' as const,
    label: 'Steam Temperature (°C)',
    default: 4000 / 11,
    min: -273.15,
  },
};

const inputTemperatureSettings = {
  1: 'steam_temp',
};

const calculateOutputQuantity = (newTemp: number): number => {
  const speed = Math.sqrt(Math.abs(newTemp)) / 10;
  return 16 * speed ** 2;
};

const calculateOutputTemperature = (tempC: number): number => {
  return 0.165 * tempC;
};

export const water_treatment_plant_01: SpecialRecipe = {
  id: 'r_water_treatment_plant_01',
  name: 'Water Distillation',
  machine_id: 'm_water_treatment_plant',
  settings: settingDefinitions,
  inputTemperatureSettings,
  compute: (settings) => {
    const steamTemp = (settings.steam_temp as number) ?? 400;
    const newTemp = steamTemp * 1.1;
    const outputQuantity = calculateOutputQuantity(newTemp);
    const outputTemperature = calculateOutputTemperature(steamTemp);
    const steamAmount = clamp(36000 / steamTemp, 90, 270);

    const recipe: Recipe = {
      id: 'r_water_treatment_plant_01',
      name: 'Water Distillation',
      machine_id: 'm_water_treatment_plant',
      cycle_time: 1,
      power_use: 2000000,
      power_type: 'MV',
      pollution: 0,
      inputs: [
        {
          product_id: 'p_water',
          quantity: outputQuantity,
          port_ids: ['m_water_treatment_plant_port_1'],
        },
        {
          product_id: 'p_steam',
          quantity: steamAmount,
          port_ids: ['m_water_treatment_plant_port_2'],
        },
      ],
      outputs: [
        {
          product_id: 'p_distilled_water',
          quantity: outputQuantity,
          temperature: outputTemperature,
          port_ids: ['m_water_treatment_plant_port_4'],
        },
      ],
    };

    return recipe;
  },
};

export const water_treatment_plant_02: SpecialRecipe = {
  id: 'r_water_treatment_plant_02',
  name: 'Condensate Distillation',
  machine_id: 'm_water_treatment_plant',
  settings: settingDefinitions,
  inputTemperatureSettings,
  compute: (settings) => {
    const steamTemp = (settings.steam_temp as number) ?? 400;
    const newTemp = steamTemp * 1.1;
    const outputQuantity = calculateOutputQuantity(newTemp);
    const outputTemperature = calculateOutputTemperature(steamTemp);
    const steamAmount = clamp(36000 / steamTemp, 90, 270);

    const recipe: Recipe = {
      id: 'r_water_treatment_plant_02',
      name: 'Condensate Distillation',
      machine_id: 'm_water_treatment_plant',
      cycle_time: 1,
      power_use: 2000000,
      power_type: 'MV',
      pollution: 0,
      inputs: [
        {
          product_id: 'p_condensate',
          quantity: outputQuantity,
          port_ids: ['m_water_treatment_plant_port_3'],
        },
        {
          product_id: 'p_steam',
          quantity: steamAmount,
          port_ids: ['m_water_treatment_plant_port_2'],
        },
      ],
      outputs: [
        {
          product_id: 'p_distilled_water',
          quantity: outputQuantity,
          temperature: outputTemperature,
          port_ids: ['m_water_treatment_plant_port_4'],
        },
      ],
    };

    return recipe;
  },
};

export const water_treatment_plant_03: SpecialRecipe = {
  id: 'r_water_treatment_plant_03',
  name: 'Contaminated Water Distillation',
  machine_id: 'm_water_treatment_plant',
  settings: settingDefinitions,
  inputTemperatureSettings,
  compute: (settings) => {
    const steamTemp = (settings.steam_temp as number) ?? 400;
    const newTemp = steamTemp * 1.1;
    const outputQuantity = calculateOutputQuantity(newTemp);
    const outputTemperature = calculateOutputTemperature(steamTemp);
    const steamAmount = clamp(36000 / steamTemp, 90, 270);

    const recipe: Recipe = {
      id: 'r_water_treatment_plant_03',
      name: 'Contaminated Water Distillation',
      machine_id: 'm_water_treatment_plant',
      cycle_time: 1,
      power_use: 2000000,
      power_type: 'MV',
      pollution: 0,
      inputs: [
        {
          product_id: 'p_contaminated_water',
          quantity: outputQuantity,
          port_ids: ['m_water_treatment_plant_port_3'],
        },
        {
          product_id: 'p_steam',
          quantity: steamAmount,
          port_ids: ['m_water_treatment_plant_port_2'],
        },
      ],
      outputs: [
        {
          product_id: 'p_distilled_water',
          quantity: outputQuantity,
          temperature: outputTemperature,
          port_ids: ['m_water_treatment_plant_port_4'],
        },
      ],
    };

    return recipe;
  },
};
