import type {
  SpecialRecipe,
  SpecialRecipeThermalRequirementContext,
} from '../../../../types/specialRecipes';
import { roundTo } from '../../../../utils/precision';

export interface CoolantProperties {
  heatCapacity: number;
  efficiency: number;
}

const AmbientTemp = 18.0;
const BoilerCapacity = 75000;
const boilerCoolantFlowStream = {
  id: 'coolant',
  inputIndex: 1,
  outputIndex: 0,
  getMaximumFlowPerMachine: () => 3,
};

function getCoolantProperties(coolantId: string): CoolantProperties {
  let heatCapacity = 25;
  let efficiency = 1.0;

  if (coolantId === 'p_water') {
    heatCapacity = 1000;
    efficiency = 1.0;
  } else if (coolantId === 'p_hot_crude_oil') {
    heatCapacity = 80;
    efficiency = 1.0;
  } else if (coolantId === 'p_distilled_water') {
    heatCapacity = 1000;
    efficiency = 1.2;
  } else if (coolantId === 'p_filtered_water') {
    heatCapacity = 1000;
    efficiency = 1.1;
  }

  return { heatCapacity, efficiency };
}

function computeStandardSteadyState(
  coolantId: string,
  coolantSourceTemp: number,
  waterSourceTemp: number,
) {
  const { heatCapacity, efficiency } = getCoolantProperties(coolantId);
  const cpEff = heatCapacity * efficiency;

  const M = (74 * cpEff) / BoilerCapacity;
  const Tb = (coolantSourceTemp * M + waterSourceTemp) / (1 + M);
  const Tb1 = Tb * (1 - cpEff / BoilerCapacity) + coolantSourceTemp * (cpEff / BoilerCapacity);

  let boilerTemp: number;
  let coolantOutTemp: number;
  let steamOutTemp = AmbientTemp;
  let isBoiling = false;

  if (Tb1 > 100) {
    boilerTemp = Tb;
    steamOutTemp = Tb1;
    isBoiling = true;

    let usedTemp: number;
    if (waterSourceTemp < coolantSourceTemp) {
      usedTemp = coolantSourceTemp - (coolantSourceTemp - Tb1) - coolantSourceTemp * 0.1;
    } else {
      usedTemp = coolantSourceTemp - (coolantSourceTemp - Tb1) - waterSourceTemp * 0.1;
    }
    coolantOutTemp = Math.max(AmbientTemp, usedTemp);
  } else {
    boilerTemp = Math.max(AmbientTemp, Tb1);
    let usedTemp: number;
    if (waterSourceTemp < coolantSourceTemp) {
      usedTemp = coolantSourceTemp - 0.1 * coolantSourceTemp;
    } else {
      usedTemp = coolantSourceTemp - 0.1 * waterSourceTemp;
    }
    coolantOutTemp = Math.max(AmbientTemp, usedTemp);
  }

  return {
    boilerTemp,
    coolantOutTemp,
    steamOutTemp,
    isBoiling,
  };
}

function computeSelfHeatingSteadyState(waterSourceTemp: number) {
  const Tb = waterSourceTemp - 18.5;
  const Tb1 = Tb - 0.25;

  let boilerTemp: number;
  const coolantOutTemp = AmbientTemp;
  let steamOutTemp = AmbientTemp;
  let isBoiling = false;

  if (Tb1 > 100) {
    boilerTemp = Tb;
    steamOutTemp = Tb1;
    isBoiling = true;
  } else {
    boilerTemp = Math.max(AmbientTemp, Tb1);
  }

  return {
    boilerTemp,
    coolantOutTemp,
    steamOutTemp,
    isBoiling,
  };
}

function getMinimumCoolantTemperature(coolantId: string, waterTemp: number): number {
  const { heatCapacity, efficiency } = getCoolantProperties(coolantId);
  const cpEff = heatCapacity * efficiency;
  const M = (74 * cpEff) / BoilerCapacity;
  let low = -273.15;
  let high = 1000000;

  for (let iteration = 0; iteration < 48; iteration += 1) {
    const midpoint = (low + high) / 2;
    const Tb = (midpoint * M + waterTemp) / (1 + M);
    const Tb1 = Tb * (1 - cpEff / BoilerCapacity) + midpoint * (cpEff / BoilerCapacity);
    if (Tb1 > 100) {
      high = midpoint;
    } else {
      low = midpoint;
    }
  }

  return high + 1e-6;
}

const r_boiler_01Base: SpecialRecipe['base'] = {
  id: 'r_boiler_01',
  name: 'Steam Generation',
  machine_id: 'm_boiler',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_water',
      quantity: 3,
      port_ids: ['m_boiler_port_2'],
    },
    {
      product_id: 'p_water',
      quantity: 3,
      product_link_id: 'coolant',
      port_ids: ['m_boiler_port_4'],
    },
  ],
  outputs: [
    {
      product_id: 'p_water',
      quantity: 3,
      temperature: 104.74,
      product_link_id: 'coolant',
      port_ids: ['m_boiler_port_3'],
    },
    {
      product_id: 'p_steam',
      quantity: 90,
      temperature: 128.74,
      port_ids: ['m_boiler_port_1'],
    },
  ],
  runtime: {
    boilerTemp: 128.26,
  },
};

const r_boiler_01: SpecialRecipe = {
  base: r_boiler_01Base,

  description: 'Feed water and coolant into the boiler. Coolant heats the water to produce steam.',
  settings: {
    enable_coolant: {
      type: 'select',
      label: 'Enable Coolant',
      default: 'yes',
      options: [
        { label: 'Yes', value: 'yes' },
        { label: 'No', value: 'no' },
      ],
    },
    coolant_fluid: {
      type: 'product',
      label: 'Coolant Fluid',
      visibleWhen: (settings) => settings.enable_coolant !== 'no',
      default: 'p_water',
      productType: 'Fluid',
    },
    water_temp: {
      type: 'number',
      label: 'Water Temperature (°C)',
      default: 18,
      min: -273.15,
    },
    coolant_temp: {
      type: 'number',
      label: 'Coolant Temperature (°C)',
      visibleWhen: (settings) => settings.enable_coolant !== 'no',
      default: 240,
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
      1: {
        min: ({ settings, temperatures, productId }: SpecialRecipeThermalRequirementContext) => {
          if ((settings.enable_coolant as string) === 'no') return undefined;
          const coolantId = productId || String(settings.coolant_fluid ?? 'p_water');
          return getMinimumCoolantTemperature(coolantId, temperatures[0]);
        },
      },
    },
  },
  allowAutocompleteLinkedOutputRecirculation: true,
  preventAutocompleteRecipeChaining: true,
  getAutocompleteSettings: (defaults) => [
    { ...defaults, enable_coolant: 'yes', heat_loss: 0 },
    ...[120, 220, 320].map((temperature) => ({
      ...defaults,
      enable_coolant: 'yes',
      water_temp: temperature,
      coolant_temp: temperature,
      heat_loss: 0,
      __autocomplete_recirculate_coolant: true,
      __autocomplete_minimum_water_temperature: temperature,
    })),
    { ...defaults, enable_coolant: 'no', water_temp: 120, heat_loss: 0 },
  ],
  getAutocompleteInputTemperatureRange: (settings, inputIndex, productId, context) => {
    if (inputIndex === 0 && settings.__autocomplete_recirculate_coolant === true) {
      return { min: Number(settings.__autocomplete_minimum_water_temperature) };
    }
    const isCoolantEnabled = (settings.enable_coolant as string) !== 'no';
    if (isCoolantEnabled && inputIndex === 1) {
      const waterTemp = context.temperatures[0];
      return { min: getMinimumCoolantTemperature(productId, waterTemp) };
    }
    if (!isCoolantEnabled && inputIndex === 0) {
      return { min: 118.750001 };
    }
    return null;
  },
  getAutocompleteLinkedInputProducts: (settings, inputIndex) =>
    inputIndex === 1 && settings.__autocomplete_recirculate_coolant === true ? ['p_water'] : null,
  compute: (context) => {
    const temperatures = context.temperatures;
    const settings = context.settings;
    const helpers = context.helpers;
    const isCoolantEnabled = (settings.enable_coolant as string) !== 'no';
    const coolantFluid = (settings.coolant_fluid as string) ?? 'p_water';
    const waterTemp = temperatures[0] as number;
    const heatLoss = (settings.heat_loss as number) ?? 1;

    if (isCoolantEnabled) {
      const coolantTemp = temperatures[1] as number;

      const { boilerTemp, coolantOutTemp, steamOutTemp, isBoiling } = computeStandardSteadyState(
        coolantFluid,
        coolantTemp,
        waterTemp,
      );

      const hasRelevantConnection =
        helpers?.hasConnection('input', 0) ||
        helpers?.hasConnection('input', 1) ||
        helpers?.hasConnection('output', 0) ||
        helpers?.hasConnection('output', 1);
      const steamQty = isBoiling ? 90 : hasRelevantConnection ? 0 : 90;

      const recipe = {
        inputs: [
          { product_id: 'p_water', quantity: 3, port_ids: ['m_boiler_port_2'] },
          {
            product_id: coolantFluid,
            quantity: 3,
            product_link_id: 'coolant',
            port_ids: ['m_boiler_port_4'],
          },
        ],
        outputs: [
          {
            product_id: coolantFluid,
            quantity: 3,
            temperature: Math.max(18, roundTo(coolantOutTemp - heatLoss, 2)),
            product_link_id: 'coolant',
            port_ids: ['m_boiler_port_3'],
          },
          {
            product_id: 'p_steam',
            quantity: steamQty,
            temperature: Math.max(18, roundTo(steamOutTemp - heatLoss, 2)),
            port_ids: ['m_boiler_port_1'],
          },
        ],
        runtime: {
          boilerTemp: roundTo(boilerTemp, 2),
        },
      };

      return recipe;
    } else {
      const { boilerTemp, steamOutTemp, isBoiling } = computeSelfHeatingSteadyState(waterTemp);

      const hasRelevantConnection =
        helpers?.hasConnection('input', 0) ||
        helpers?.hasConnection('input', 1) ||
        helpers?.hasConnection('output', 0) ||
        helpers?.hasConnection('output', 1);
      const steamQty = isBoiling ? 90 : hasRelevantConnection ? 0 : 90;

      const recipe = {
        name: 'Steam w/o Coolant',

        inputs: [
          {
            product_id: 'p_water',
            quantity: 3,
            port_ids: ['m_boiler_port_2'],
          },
        ],
        outputs: [
          {
            product_id: 'p_steam',
            quantity: steamQty,
            temperature: Math.max(18, roundTo(steamOutTemp - heatLoss, 2)),
            port_ids: ['m_boiler_port_1'],
          },
        ],
        runtime: {
          boilerTemp: roundTo(boilerTemp, 2),
        },
      };

      return recipe;
    }
  },
  linkedFlowStreams: [boilerCoolantFlowStream],
};

export { r_boiler_01 };

export {
  AmbientTemp,
  BoilerCapacity,
  getCoolantProperties,
  computeStandardSteadyState,
  computeSelfHeatingSteadyState,
};
