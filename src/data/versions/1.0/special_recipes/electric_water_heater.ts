import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';
import type { PowerType } from '../../../../types/data';

const MODE_MAP: Record<number, { power: number; type: PowerType }> = {
  120: { power: 300000, type: 'MV' },
  220: { power: 800000, type: 'MV' },
  320: { power: 1500000, type: 'HV' },
};

const settingDefinitions = {
  target_temperature: {
    type: 'select' as const,
    label: 'Target Temperature (°C)',
    default: 220,
    options: [
      { label: '120°C', value: 120 },
      { label: '220°C', value: 220 },
      { label: '320°C', value: 320 },
    ],
  },
};

const getPowerUse = (settings: Record<string, unknown>) => {
  const target = (settings.target_temperature as number) ?? 120;
  return MODE_MAP[target]?.power ?? 300000;
};

const getPowerType = (settings: Record<string, unknown>) => {
  const target = (settings.target_temperature as number) ?? 120;
  return MODE_MAP[target]?.type ?? 'MV';
};

export const electric_water_heater_01: SpecialRecipe = {
  id: 'r_electric_water_heater_01',
  name: 'Water Heating to {target}°C',
  machine_id: 'm_electric_water_heater',
  settings: settingDefinitions,
  compute: (settings) => {
    const target = (settings.target_temperature as number) ?? 120;
    const powerUse = getPowerUse(settings);
    const powerType = getPowerType(settings);

    const recipe: Recipe = {
      id: 'r_electric_water_heater_01',
      name: `Water Heating to ${target}°C`,
      machine_id: 'm_electric_water_heater',
      cycle_time: 1,
      power_use: powerUse,
      power_type: powerType,
      pollution: 0,
      inputs: [
        { product_id: 'p_water', quantity: 6, port_ids: ['m_electric_water_heater_port_1'] },
      ],
      outputs: [
        {
          product_id: 'p_water',
          quantity: 6,
          temperature: target,
          port_ids: ['m_electric_water_heater_port_2'],
        },
      ],
    };

    return recipe;
  },
};

export const electric_water_heater_02: SpecialRecipe = {
  id: 'r_electric_water_heater_02',
  name: 'Filtered Water Heating to {target}°C',
  machine_id: 'm_electric_water_heater',
  settings: settingDefinitions,
  compute: (settings) => {
    const target = (settings.target_temperature as number) ?? 120;
    const powerUse = getPowerUse(settings);
    const powerType = getPowerType(settings);

    const recipe: Recipe = {
      id: 'r_electric_water_heater_02',
      name: `Filtered Water Heating to ${target}°C`,
      machine_id: 'm_electric_water_heater',
      cycle_time: 1,
      power_use: powerUse,
      power_type: powerType,
      pollution: 0,
      inputs: [
        {
          product_id: 'p_filtered_water',
          quantity: 6,
          port_ids: ['m_electric_water_heater_port_1'],
        },
      ],
      outputs: [
        {
          product_id: 'p_filtered_water',
          quantity: 6,
          temperature: target,
          port_ids: ['m_electric_water_heater_port_2'],
        },
      ],
    };

    return recipe;
  },
};

export const electric_water_heater_03: SpecialRecipe = {
  id: 'r_electric_water_heater_03',
  name: 'Distilled Water Heating to {target}°C',
  machine_id: 'm_electric_water_heater',
  settings: settingDefinitions,
  compute: (settings) => {
    const target = (settings.target_temperature as number) ?? 120;
    const powerUse = getPowerUse(settings);
    const powerType = getPowerType(settings);

    const recipe: Recipe = {
      id: 'r_electric_water_heater_03',
      name: `Distilled Water Heating to ${target}°C`,
      machine_id: 'm_electric_water_heater',
      cycle_time: 1,
      power_use: powerUse * 4,
      power_type: powerType,
      pollution: 0,
      inputs: [
        {
          product_id: 'p_distilled_water',
          quantity: 6,
          port_ids: ['m_electric_water_heater_port_1'],
        },
      ],
      outputs: [
        {
          product_id: 'p_distilled_water',
          quantity: 6,
          temperature: target,
          port_ids: ['m_electric_water_heater_port_2'],
        },
      ],
    };

    return recipe;
  },
};
