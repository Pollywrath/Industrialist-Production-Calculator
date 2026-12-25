import type { SpecialRecipe } from '../../../../types/specialRecipes';
import type { PowerType } from '../../../../types/data';

const MODE_MAP: Record<number, { power: number; type: PowerType }> = {
  120: { power: 300000, type: 'MV' },
  220: { power: 800000, type: 'MV' },
  320: { power: 1500000, type: 'HV' },
};

const getPowerUse = (settings: Record<string, unknown>) => {
  const target = (settings.target_temperature as number) ?? defaultTargetTemperature;
  return MODE_MAP[target]?.power ?? 300000;
};

const getPowerType = (settings: Record<string, unknown>) => {
  const target = (settings.target_temperature as number) ?? defaultTargetTemperature;
  return MODE_MAP[target]?.type ?? 'MV';
};

const r_electric_water_heater_01Base: SpecialRecipe['base'] = {
  id: 'r_electric_water_heater_01',
  name: 'Water Heating to 220°C',
  machine_id: 'm_electric_water_heater',
  cycle_time: 1,
  power_use: 800000,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_water',
      quantity: 6,
      port_ids: ['m_electric_water_heater_port_1'],
    },
  ],
  outputs: [
    {
      product_id: 'p_water',
      quantity: 6,
      temperature: 220,
      port_ids: ['m_electric_water_heater_port_2'],
    },
  ],
};

const r_electric_water_heater_02Base: SpecialRecipe['base'] = {
  id: 'r_electric_water_heater_02',
  name: 'Filtered Water Heating to 220°C',
  machine_id: 'm_electric_water_heater',
  cycle_time: 1,
  power_use: 800000,
  power_type: 'MV',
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
      temperature: 220,
      port_ids: ['m_electric_water_heater_port_2'],
    },
  ],
};

const r_electric_water_heater_03Base: SpecialRecipe['base'] = {
  id: 'r_electric_water_heater_03',
  name: 'Distilled Water Heating to 220°C',
  machine_id: 'm_electric_water_heater',
  cycle_time: 1,
  power_use: 3200000,
  power_type: 'MV',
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
      temperature: 220,
      port_ids: ['m_electric_water_heater_port_2'],
    },
  ],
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

const defaultTargetTemperature = settingDefinitions.target_temperature.default;

const r_electric_water_heater_01: SpecialRecipe = {
  base: r_electric_water_heater_01Base,

  settings: settingDefinitions,
  compute: (context) => {
    const settings = context.settings;
    const target = (settings.target_temperature as number) ?? defaultTargetTemperature;
    const powerUse = getPowerUse(settings);
    const powerType = getPowerType(settings);

    const recipe = {
      name: `Water Heating to ${target}°C`,

      power_use: powerUse,
      power_type: powerType,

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

const r_electric_water_heater_02: SpecialRecipe = {
  base: r_electric_water_heater_02Base,

  settings: settingDefinitions,
  compute: (context) => {
    const settings = context.settings;
    const target = (settings.target_temperature as number) ?? defaultTargetTemperature;
    const powerUse = getPowerUse(settings);
    const powerType = getPowerType(settings);

    const recipe = {
      name: `Filtered Water Heating to ${target}°C`,

      power_use: powerUse,
      power_type: powerType,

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

const r_electric_water_heater_03: SpecialRecipe = {
  base: r_electric_water_heater_03Base,

  settings: settingDefinitions,
  compute: (context) => {
    const settings = context.settings;
    const target = (settings.target_temperature as number) ?? defaultTargetTemperature;
    const powerUse = getPowerUse(settings);
    const powerType = getPowerType(settings);

    const recipe = {
      name: `Distilled Water Heating to ${target}°C`,

      power_use: powerUse * 4,
      power_type: powerType,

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

export { r_electric_water_heater_01, r_electric_water_heater_02, r_electric_water_heater_03 };
