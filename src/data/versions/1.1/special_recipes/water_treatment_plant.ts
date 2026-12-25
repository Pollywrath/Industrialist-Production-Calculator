import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { clamp } from '../../../../utils/precision';

const calculateOutputQuantity = (newTemp: number): number => {
  const speed = Math.sqrt(Math.abs(newTemp)) / 10;
  return 16 * speed ** 2;
};

const calculateOutputTemperature = (tempC: number): number => {
  return 0.165 * tempC;
};

const r_water_treatment_plant_01Base: SpecialRecipe['base'] = {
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
      quantity: 64,
      port_ids: ['m_water_treatment_plant_port_1'],
    },
    {
      product_id: 'p_steam',
      quantity: 90,
      port_ids: ['m_water_treatment_plant_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 64,
      temperature: 60,
      port_ids: ['m_water_treatment_plant_port_4'],
    },
  ],
};

const r_water_treatment_plant_02Base: SpecialRecipe['base'] = {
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
      quantity: 64,
      port_ids: ['m_water_treatment_plant_port_3'],
    },
    {
      product_id: 'p_steam',
      quantity: 90,
      port_ids: ['m_water_treatment_plant_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 64,
      temperature: 60,
      port_ids: ['m_water_treatment_plant_port_4'],
    },
  ],
};

const r_water_treatment_plant_03Base: SpecialRecipe['base'] = {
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
      quantity: 64,
      port_ids: ['m_water_treatment_plant_port_3'],
    },
    {
      product_id: 'p_steam',
      quantity: 90,
      port_ids: ['m_water_treatment_plant_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 64,
      temperature: 60,
      port_ids: ['m_water_treatment_plant_port_4'],
    },
  ],
};

const settingDefinitions = {
  steam_temp: {
    type: 'number' as const,
    label: 'Steam Temperature (°C)',
    default: 4000 / 11,
    min: -273.15,
  },
};

const thermalInlets = {
  1: 'steam_temp',
};

const r_water_treatment_plant_01: SpecialRecipe = {
  base: r_water_treatment_plant_01Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperatures = context.temperatures;
    const steamTemp = temperatures[1] as number;
    const newTemp = steamTemp * 1.1;
    const outputQuantity = calculateOutputQuantity(newTemp);
    const outputTemperature = calculateOutputTemperature(steamTemp);
    const steamAmount = clamp(36000 / newTemp, 90, 270);

    const recipe = {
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

const r_water_treatment_plant_02: SpecialRecipe = {
  base: r_water_treatment_plant_02Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperatures = context.temperatures;
    const steamTemp = temperatures[1] as number;
    const newTemp = steamTemp * 1.1;
    const outputQuantity = calculateOutputQuantity(newTemp);
    const outputTemperature = calculateOutputTemperature(steamTemp);
    const steamAmount = clamp(36000 / newTemp, 90, 270);

    const recipe = {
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

const r_water_treatment_plant_03: SpecialRecipe = {
  base: r_water_treatment_plant_03Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperatures = context.temperatures;
    const steamTemp = temperatures[1] as number;
    const newTemp = steamTemp * 1.1;
    const outputQuantity = calculateOutputQuantity(newTemp);
    const outputTemperature = calculateOutputTemperature(steamTemp);
    const steamAmount = clamp(36000 / newTemp, 90, 270);

    const recipe = {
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

export { r_water_treatment_plant_01, r_water_treatment_plant_02, r_water_treatment_plant_03 };
