import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { getProduct } from '../../../lookup';
import { roundTo } from '../../../../utils/precision';
import { distributeFlowAcrossMachines } from '../../../../utils/linkedFlow';

// Shared boiler constants and steam-generation calculations.

export interface CoolantProperties {
  heatCapacity: number;
  efficiency: number;
}

export const AmbientTemp = 18.0;
export const BoilerCapacity = 75000;

export function getCoolantProperties(coolantId: string): CoolantProperties {
  let efficiency = 1.0;

  if (coolantId === 'p_distilled_water') {
    efficiency = 1.2;
  } else if (coolantId === 'p_filtered_water') {
    efficiency = 1.1;
  }

  return { heatCapacity: getProduct(coolantId, '1.1')?.shc ?? 25, efficiency };
}

export function computeStandardSteadyState(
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

export function computeSelfHeatingSteadyState(waterSourceTemp: number) {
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
  let low = -273.15;
  let high = 1000000;

  for (let iteration = 0; iteration < 48; iteration += 1) {
    const midpoint = (low + high) / 2;
    if (computeStandardSteadyState(coolantId, midpoint, waterTemp).isBoiling) {
      high = midpoint;
    } else {
      low = midpoint;
    }
  }

  return high + 1e-6;
}

function getSteamOutputQuantity(
  isBoiling: boolean,
  helpers: Parameters<SpecialRecipe['compute']>[3],
): number {
  const hasRelevantConnection =
    helpers?.hasConnection('input', 0) ||
    helpers?.hasConnection('input', 1) ||
    helpers?.hasConnection('output', 0) ||
    helpers?.hasConnection('output', 1);

  return isBoiling ? 90 : hasRelevantConnection ? 0 : 90;
}

// Heat-exchanger model (v1.1).

// Overall heat-transfer coefficient used by the fitted model (W/°C).
const HEAT_EXCHANGER_U = 18_000;
const BOILER_MAX_HEAT_EXCHANGER_FLOW = 120;
const MAX_HEAT_CAPACITY_RATIO = 0.99999;

type HeatExchangerFluidProperties = {
  /** Specific heat capacity in J/(L·°C), read from the product data. */
  specificHeatCapacity: number;
  /** Maximum flow through the Boiler heat exchanger in L/s. */
  maximumFlow: number;
  /** Buffer capacities are retained as reference data; Recipe does not model them. */
  inletStorage: number;
  outletStorage: number;
};

type HeatExchangerFlowProperties = Omit<HeatExchangerFluidProperties, 'specificHeatCapacity'>;

const DEFAULT_HEAT_EXCHANGER_FLOW: HeatExchangerFlowProperties = {
  maximumFlow: 120,
  inletStorage: 360,
  outletStorage: 360,
};

const WATER_HEAT_EXCHANGER_FLOW: HeatExchangerFlowProperties = {
  maximumFlow: 21.53,
  inletStorage: 21.53,
  outletStorage: 90,
};

// Maximum flow and buffer capacities from the supplied data.
const HEAT_EXCHANGER_FLOW_PROPERTIES: Record<string, HeatExchangerFlowProperties> = {
  // Water, filtered water, and distilled water share the measured flow limit.
  p_water: WATER_HEAT_EXCHANGER_FLOW,
  p_distilled_water: WATER_HEAT_EXCHANGER_FLOW,
  p_filtered_water: WATER_HEAT_EXCHANGER_FLOW,

  p_pressurized_nitrogen: {
    maximumFlow: 86.54,
    inletStorage: 86.54,
    outletStorage: 90,
  },
  p_pressurized_hydrogen: {
    maximumFlow: 88.09,
    inletStorage: 88.09,
    outletStorage: 90,
  },
  p_pressurized_helium: {
    maximumFlow: 121.32,
    inletStorage: 121.32,
    outletStorage: 90,
  },

  p_exhaust: {
    maximumFlow: 120,
    inletStorage: 257.14,
    outletStorage: 257.14,
  },
};

const DEFAULT_HEAT_EXCHANGER_FLUID_A = 'p_pressurized_nitrogen';
const DEFAULT_HEAT_EXCHANGER_FLUID_B = 'p_water';

function getHeatExchangerFluidProperties(productId: string): HeatExchangerFluidProperties {
  return {
    specificHeatCapacity: getProduct(productId, '1.1')?.shc ?? 25,
    ...(HEAT_EXCHANGER_FLOW_PROPERTIES[productId] ?? DEFAULT_HEAT_EXCHANGER_FLOW),
  };
}

function getMaximumBoilerHeatExchangerFlow(productId: string): number {
  return Math.min(
    HEAT_EXCHANGER_FLOW_PROPERTIES[productId]?.maximumFlow ??
      DEFAULT_HEAT_EXCHANGER_FLOW.maximumFlow,
    BOILER_MAX_HEAT_EXCHANGER_FLOW,
  );
}

function getConfiguredBoilerHeatExchangerFlow(flowSetting: unknown, productId: string): number {
  const maximumFlow = getMaximumBoilerHeatExchangerFlow(productId);
  const flow = typeof flowSetting === 'number' && Number.isFinite(flowSetting) ? flowSetting : 0;
  return Math.min(Math.max(0, flow), maximumFlow);
}

interface BoilerHeatExchangerResult {
  outputTemperatureA: number;
  outputTemperatureB: number;
  heatTransferRate: number;
  effectiveness: number;
}

/**
 * Counterflow effectiveness–NTU model.
 * Flow rates are positive magnitudes; stream direction is handled separately.
 */
export function calculateBoilerHeatExchanger(
  temperatureA: number,
  flowA: number,
  specificHeatCapacityA: number,
  temperatureB: number,
  flowB: number,
  specificHeatCapacityB: number,
): BoilerHeatExchangerResult {
  const capacityRateA = flowA * specificHeatCapacityA;
  const capacityRateB = flowB * specificHeatCapacityB;

  if (capacityRateA <= 0 || capacityRateB <= 0 || temperatureA === temperatureB) {
    return {
      outputTemperatureA: temperatureA,
      outputTemperatureB: temperatureB,
      heatTransferRate: 0,
      effectiveness: 0,
    };
  }

  const capacityRateMin = Math.min(capacityRateA, capacityRateB);
  const capacityRateMax = Math.max(capacityRateA, capacityRateB);
  const capacityRatio = Math.min(capacityRateMin / capacityRateMax, MAX_HEAT_CAPACITY_RATIO);
  const numberOfTransferUnits = HEAT_EXCHANGER_U / capacityRateMin;
  const exponentialTerm = Math.exp(-numberOfTransferUnits * (1 - capacityRatio));
  const effectiveness = (1 - exponentialTerm) / (1 - capacityRatio * exponentialTerm);

  const heatTransferRate = effectiveness * capacityRateMin * Math.abs(temperatureA - temperatureB);
  const direction = Math.sign(temperatureB - temperatureA);

  return {
    outputTemperatureA: temperatureA + (direction * heatTransferRate) / capacityRateA,
    outputTemperatureB: temperatureB - (direction * heatTransferRate) / capacityRateB,
    heatTransferRate,
    effectiveness,
  };
}

const boilerHeatExchangerInputTemperatureSettings = {
  0: 'temperature_a',
  1: 'temperature_b',
};

// Special recipe definitions.

// Steam-generation recipe (r_boiler_01).
export const boiler_standard: SpecialRecipe = {
  id: 'r_boiler_01',
  name: 'Steam Generation',
  machine_id: 'm_boiler',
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
      default: 240,
      min: -273.15,
    },
    heat_loss: {
      type: 'number',
      label: 'Heat Loss (°C) (output clamped to 18°C)',
      default: 0.5,
      min: 0,
    },
  },
  inputTemperatureSettings: {
    0: 'water_temp',
    1: 'coolant_temp',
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
  getAutocompleteInputTemperatureRange: (settings, inputIndex, productId) => {
    if (inputIndex === 0 && settings.__autocomplete_recirculate_coolant === true) {
      return { min: Number(settings.__autocomplete_minimum_water_temperature) };
    }
    const isCoolantEnabled = (settings.enable_coolant as string) !== 'no';
    if (isCoolantEnabled && inputIndex === 1) {
      const waterTemp = (settings.water_temp as number) ?? 18;
      return { min: getMinimumCoolantTemperature(productId, waterTemp) };
    }
    if (!isCoolantEnabled && inputIndex === 0) {
      return { min: 118.750001 };
    }
    return null;
  },
  getAutocompleteLinkedInputProducts: (settings, inputIndex) =>
    inputIndex === 1 && settings.__autocomplete_recirculate_coolant === true ? ['p_water'] : null,
  compute: (settings, _globalSettings, _nodeId, helpers) => {
    const isCoolantEnabled = (settings.enable_coolant as string) !== 'no';
    const coolantFluid = (settings.coolant_fluid as string) ?? 'p_water';
    const waterTemp = (settings.water_temp as number) ?? 18;
    const heatLoss = (settings.heat_loss as number) ?? 1;

    if (isCoolantEnabled) {
      const coolantTemp = (settings.coolant_temp as number) ?? 240;

      const { boilerTemp, coolantOutTemp, steamOutTemp, isBoiling } = computeStandardSteadyState(
        coolantFluid,
        coolantTemp,
        waterTemp,
      );

      const steamQty = getSteamOutputQuantity(isBoiling, helpers);

      const recipe: Recipe = {
        id: 'r_boiler_01',
        name: 'Steam Generation',
        machine_id: 'm_boiler',
        cycle_time: 1,
        power_use: 0,
        power_type: 'MV',
        pollution: 0,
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

      const steamQty = getSteamOutputQuantity(isBoiling, helpers);

      const recipe: Recipe = {
        id: 'r_boiler_01',
        name: 'Steam w/o Coolant',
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
};

// Heat-exchanger recipe (r_boiler_02).
export const boiler_heat_exchanger: SpecialRecipe = {
  id: 'r_boiler_02',
  name: 'Heat Exchanger',
  machine_id: 'm_boiler',
  description: 'Formulas are experimental',
  settings: {
    stream_a_product: {
      type: 'product',
      label: 'Stream A Fluid',
      default: DEFAULT_HEAT_EXCHANGER_FLUID_A,
      productType: 'Fluid',
    },
    stream_a_flow: {
      type: 'number',
      label: 'Stream A Flow Rate (L/s per machine)',
      default: getMaximumBoilerHeatExchangerFlow(DEFAULT_HEAT_EXCHANGER_FLUID_A),
      min: 0,
      getMax: (settings) =>
        getMaximumBoilerHeatExchangerFlow(
          String(settings.stream_a_product ?? DEFAULT_HEAT_EXCHANGER_FLUID_A),
        ),
    },
    stream_b_product: {
      type: 'product',
      label: 'Stream B Fluid',
      default: DEFAULT_HEAT_EXCHANGER_FLUID_B,
      productType: 'Fluid',
    },
    stream_b_flow: {
      type: 'number',
      label: 'Stream B Flow Rate (L/s per machine)',
      default: getMaximumBoilerHeatExchangerFlow(DEFAULT_HEAT_EXCHANGER_FLUID_B),
      min: 0,
      getMax: (settings) =>
        getMaximumBoilerHeatExchangerFlow(
          String(settings.stream_b_product ?? DEFAULT_HEAT_EXCHANGER_FLUID_B),
        ),
    },
    temperature_a: {
      type: 'number',
      label: 'Stream A Inlet Temperature (°C)',
      default: AmbientTemp,
      min: -273.15,
    },
    temperature_b: {
      type: 'number',
      label: 'Stream B Inlet Temperature (°C)',
      default: AmbientTemp,
      min: -273.15,
    },
  },
  inputTemperatureSettings: boilerHeatExchangerInputTemperatureSettings,
  autocompleteOutputTemperatureDependsOnInputs: true,
  autocompleteOnlyForTemperatureRequirements: true,
  potentialInputProductTypes: ['Fluid'],
  potentialOutputProductTypes: ['Fluid'],
  resolveSettings: (productId) => ({
    stream_a_product: productId,
    stream_a_flow: getMaximumBoilerHeatExchangerFlow(productId),
  }),
  configureRecipeSelector: (productId, requestedRate) => {
    const streamAProduct = productId ?? DEFAULT_HEAT_EXCHANGER_FLUID_A;
    const maximumFlow = getMaximumBoilerHeatExchangerFlow(streamAProduct);
    const distribution =
      requestedRate === null
        ? { machineCount: 1, flowRatePerMachine: maximumFlow }
        : distributeFlowAcrossMachines(requestedRate, maximumFlow);

    return {
      settings: {
        stream_a_product: streamAProduct,
        stream_a_flow: distribution.flowRatePerMachine,
      },
      machineCount: distribution.machineCount,
    };
  },
  sizeAutocompleteSettings: (settings, { requiredOutputRates }) => {
    const streamAProduct = String(settings.stream_a_product ?? DEFAULT_HEAT_EXCHANGER_FLUID_A);
    const streamBProduct = String(settings.stream_b_product ?? DEFAULT_HEAT_EXCHANGER_FLUID_B);
    const maximumFlowA = getMaximumBoilerHeatExchangerFlow(streamAProduct);
    const maximumFlowB = getMaximumBoilerHeatExchangerFlow(streamBProduct);
    const requestedRateA = Math.max(0, requiredOutputRates[0] ?? 0);
    const requestedRateB = Math.max(0, requiredOutputRates[1] ?? 0);
    const countA = distributeFlowAcrossMachines(requestedRateA, maximumFlowA).machineCount;
    const countB = distributeFlowAcrossMachines(requestedRateB, maximumFlowB).machineCount;
    const machineCount = Math.max(countA, countB);

    return {
      machineCount,
      settings: {
        ...settings,
        ...(requestedRateA > 0 ? { stream_a_flow: requestedRateA / machineCount } : {}),
        ...(requestedRateB > 0 ? { stream_b_flow: requestedRateB / machineCount } : {}),
      },
    };
  },
  linkedFlowStreams: [
    {
      id: 'heat_exchanger_stream_a',
      inputIndex: 0,
      outputIndex: 0,
      getMaximumFlowPerMachine: getMaximumBoilerHeatExchangerFlow,
    },
    {
      id: 'heat_exchanger_stream_b',
      inputIndex: 1,
      outputIndex: 1,
      getMaximumFlowPerMachine: getMaximumBoilerHeatExchangerFlow,
    },
  ],
  compute: (settings) => {
    const fluidA = String(settings.stream_a_product ?? DEFAULT_HEAT_EXCHANGER_FLUID_A);
    const fluidB = String(settings.stream_b_product ?? DEFAULT_HEAT_EXCHANGER_FLUID_B);
    const propertiesA = getHeatExchangerFluidProperties(fluidA);
    const propertiesB = getHeatExchangerFluidProperties(fluidB);

    const temperatureA = (settings.temperature_a as number) ?? AmbientTemp;
    const temperatureB = (settings.temperature_b as number) ?? AmbientTemp;
    const flowA = getConfiguredBoilerHeatExchangerFlow(settings.stream_a_flow, fluidA);
    const flowB = getConfiguredBoilerHeatExchangerFlow(settings.stream_b_flow, fluidB);

    const exchange = calculateBoilerHeatExchanger(
      temperatureA,
      flowA,
      propertiesA.specificHeatCapacity,
      temperatureB,
      flowB,
      propertiesB.specificHeatCapacity,
    );

    const recipe: Recipe = {
      id: 'r_boiler_02',
      name: 'Heat Exchanger',
      machine_id: 'm_boiler',
      cycle_time: 1,
      power_use: 0,
      power_type: 'MV',
      pollution: 0,
      inputs: [
        {
          product_id: fluidA,
          quantity: flowA,
          product_link_id: 'heat_exchanger_stream_a',
          port_ids: ['m_boiler_port_2'],
        },
        {
          product_id: fluidB,
          quantity: flowB,
          product_link_id: 'heat_exchanger_stream_b',
          port_ids: ['m_boiler_port_4'],
        },
      ],
      outputs: [
        {
          product_id: fluidA,
          quantity: flowA,
          temperature: roundTo(exchange.outputTemperatureA, 2),
          product_link_id: 'heat_exchanger_stream_a',
          port_ids: ['m_boiler_port_1'],
        },
        {
          product_id: fluidB,
          quantity: flowB,
          temperature: roundTo(exchange.outputTemperatureB, 2),
          product_link_id: 'heat_exchanger_stream_b',
          port_ids: ['m_boiler_port_3'],
        },
      ],
    };

    return recipe;
  },
};
