import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { roundTo } from '../../../../utils/precision';

export interface SteadyStateInputs {
  coolantSourceTemp: number;
  waterSourceTemp: number;
}

export interface SteadyStateOutputs {
  hx: number;
  coolantOut: number;
  steam: number;
  isBoiling: boolean;
}

const k = 2 / 15;
const Kc = 2.2 * k;
const linkedCoolantFlowStream = {
  id: 'coolant',
  inputIndex: 1,
  outputIndex: 0,
  getMaximumFlowPerMachine: () => 400,
};

function getMinimumCoolantTemperature(waterTemp: number): number {
  return (100 * (3.2 - 2.2 * k) - waterTemp) / (2.2 * (1 - k));
}

function calculateSinkSteadyState(inputs: SteadyStateInputs): SteadyStateOutputs {
  const { coolantSourceTemp: Tc, waterSourceTemp: Tw } = inputs;

  const predictedHx = (2.2 * (1 - k) * Tc + Tw) / (3.2 - 2.2 * k);
  const hxPrime = predictedHx + (Tc - predictedHx) * Kc;
  const predictedCoolantOut = Tc - (Tc - predictedHx) * 2.2 - hxPrime * 0.25;

  return {
    hx: Math.max(18, predictedHx),
    coolantOut: Math.max(18, predictedCoolantOut),
    steam: Math.max(18, hxPrime),
    isBoiling: Math.max(18, predictedHx) >= 100,
  };
}

const r_vertical_heat_exchanger_01Base: SpecialRecipe['base'] = {
  id: 'r_vertical_heat_exchanger_01',
  name: 'Steam Generation (Distilled Coolant)',
  machine_id: 'm_vertical_heat_exchanger',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 400,
      port_ids: ['m_vertical_heat_exchanger_port_4'],
    },
    {
      product_id: 'p_distilled_water',
      quantity: 400,
      product_link_id: 'coolant',
      port_ids: ['m_vertical_heat_exchanger_port_3'],
    },
  ],
  outputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 400,
      temperature: 29.32,
      product_link_id: 'coolant',
      port_ids: ['m_vertical_heat_exchanger_port_1'],
    },
    {
      product_id: 'p_high_pressure_steam',
      quantity: 12000,
      temperature: 253.15,
      port_ids: ['m_vertical_heat_exchanger_port_2'],
    },
  ],
  runtime: {
    hxTemp: 222.7,
  },
};

const r_vertical_heat_exchanger_02Base: SpecialRecipe['base'] = {
  id: 'r_vertical_heat_exchanger_02',
  name: 'Steam Generation (Contaminated Coolant)',
  machine_id: 'm_vertical_heat_exchanger',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 400,
      port_ids: ['m_vertical_heat_exchanger_port_4'],
    },
    {
      product_id: 'p_contaminated_water',
      quantity: 400,
      product_link_id: 'coolant',
      port_ids: ['m_vertical_heat_exchanger_port_3'],
    },
  ],
  outputs: [
    {
      product_id: 'p_contaminated_water',
      quantity: 400,
      temperature: 29.32,
      product_link_id: 'coolant',
      port_ids: ['m_vertical_heat_exchanger_port_1'],
    },
    {
      product_id: 'p_high_pressure_steam',
      quantity: 12000,
      temperature: 253.15,
      port_ids: ['m_vertical_heat_exchanger_port_2'],
    },
  ],
  runtime: {
    hxTemp: 222.7,
  },
};

const r_vertical_heat_exchanger_01: SpecialRecipe = {
  base: r_vertical_heat_exchanger_01Base,

  description:
    'Feed distilled water and distilled water into the vertical heat exchanger. Coolant heats the water to produce high pressure steam.',
  settings: {
    water_temp: {
      type: 'number',
      label: 'Water Temperature (°C)',
      default: 18,
      min: -273.15,
    },
    coolant_temp: {
      type: 'number',
      label: 'Coolant Temperature (°C)',
      default: 330,
      min: -273.15,
    },
    heat_loss: {
      type: 'number',
      label: 'Heat Loss (°C) (output clamped to 18°C)',
      default: 1,
      min: 0,
    },
  },
  thermal: {
    inlets: { 0: 'water_temp', 1: 'coolant_temp' },
    requirements: {
      1: { min: ({ temperatures }) => getMinimumCoolantTemperature(temperatures[0]) },
    },
  },
  getAutocompleteInputTemperatureRange: (_settings, inputIndex, _productId, context) =>
    inputIndex === 1 ? { min: getMinimumCoolantTemperature(context.temperatures[0]) } : null,
  compute: (context) => {
    const temperatures = context.temperatures;
    const settings = context.settings;
    const helpers = context.helpers;
    const waterTemp = temperatures[0] as number;
    const coolantTemp = temperatures[1] as number;
    const heatLoss = (settings.heat_loss as number) ?? 1;

    const { hx, coolantOut, steam, isBoiling } = calculateSinkSteadyState({
      coolantSourceTemp: coolantTemp,
      waterSourceTemp: waterTemp,
    });

    const hasRelevantConnection =
      helpers?.hasConnection('input', 0) ||
      helpers?.hasConnection('input', 1) ||
      helpers?.hasConnection('output', 0) ||
      helpers?.hasConnection('output', 1);
    const steamQty = isBoiling ? 12000 : hasRelevantConnection ? 0 : 12000;

    const recipe = {
      outputs: [
        {
          product_id: 'p_distilled_water',
          quantity: 400,
          temperature: Math.max(18, roundTo(coolantOut - heatLoss, 2)),
          product_link_id: 'coolant',
          port_ids: ['m_vertical_heat_exchanger_port_1'],
        },
        {
          product_id: 'p_high_pressure_steam',
          quantity: steamQty,
          temperature: Math.max(18, roundTo(steam - heatLoss, 2)),
          port_ids: ['m_vertical_heat_exchanger_port_2'],
        },
      ],
      runtime: {
        hxTemp: roundTo(hx, 1),
      },
    };

    return recipe;
  },
  linkedFlowStreams: [linkedCoolantFlowStream],
};

const r_vertical_heat_exchanger_02: SpecialRecipe = {
  base: r_vertical_heat_exchanger_02Base,

  description:
    'Feed distilled water and contaminated water into the vertical heat exchanger. Coolant heats the water to produce high pressure steam.',
  settings: {
    water_temp: {
      type: 'number',
      label: 'Water Temperature (°C)',
      default: 18,
      min: -273.15,
    },
    coolant_temp: {
      type: 'number',
      label: 'Coolant Temperature (°C)',
      default: 330,
      min: -273.15,
    },
    heat_loss: {
      type: 'number',
      label: 'Heat Loss (°C) (output clamped to 18°C)',
      default: 1,
      min: 0,
    },
  },
  thermal: {
    inlets: { 0: 'water_temp', 1: 'coolant_temp' },
    requirements: {
      1: { min: ({ temperatures }) => getMinimumCoolantTemperature(temperatures[0]) },
    },
  },
  getAutocompleteInputTemperatureRange: (_settings, inputIndex, _productId, context) =>
    inputIndex === 1 ? { min: getMinimumCoolantTemperature(context.temperatures[0]) } : null,
  compute: (context) => {
    const temperatures = context.temperatures;
    const settings = context.settings;
    const helpers = context.helpers;
    const waterTemp = temperatures[0] as number;
    const coolantTemp = temperatures[1] as number;
    const heatLoss = (settings.heat_loss as number) ?? 1;

    const { hx, coolantOut, steam, isBoiling } = calculateSinkSteadyState({
      coolantSourceTemp: coolantTemp,
      waterSourceTemp: waterTemp,
    });

    const hasRelevantConnection =
      helpers?.hasConnection('input', 0) ||
      helpers?.hasConnection('input', 1) ||
      helpers?.hasConnection('output', 0) ||
      helpers?.hasConnection('output', 1);
    const steamQty = isBoiling ? 12000 : hasRelevantConnection ? 0 : 12000;

    const recipe = {
      outputs: [
        {
          product_id: 'p_contaminated_water',
          quantity: 400,
          temperature: Math.max(18, roundTo(coolantOut - heatLoss, 2)),
          product_link_id: 'coolant',
          port_ids: ['m_vertical_heat_exchanger_port_1'],
        },
        {
          product_id: 'p_high_pressure_steam',
          quantity: steamQty,
          temperature: Math.max(18, roundTo(steam - heatLoss, 2)),
          port_ids: ['m_vertical_heat_exchanger_port_2'],
        },
      ],
      runtime: {
        hxTemp: roundTo(hx, 1),
      },
    };

    return recipe;
  },
  linkedFlowStreams: [linkedCoolantFlowStream],
};

export { r_vertical_heat_exchanger_01, r_vertical_heat_exchanger_02 };

export { calculateSinkSteadyState };
