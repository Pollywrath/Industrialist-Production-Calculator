import type {
  RecipeComputeHelpers,
  SpecialRecipe,
  SpecialRecipeThermalRequirementContext,
} from '../../../../types/specialRecipes';
import { getProduct } from '../../../lookup';
import { roundTo } from '../../../../utils/precision';
import { distributeFlowAcrossMachines } from '../../../../utils/linkedFlow';

export interface CoolantProperties {
  heatCapacity: number;
  efficiency: number;
}

const AmbientTemp = 18.0;
const BoilerCapacity = 300_000;
const boilerCoolantFlowStream = {
  id: 'coolant',
  inputIndex: 1,
  outputIndex: 0,
  getMaximumFlowPerMachine: () => 3,
};

function getCoolantProperties(coolantId: string): CoolantProperties {
  let efficiency = 1.0;

  if (coolantId === 'p_distilled_water') {
    efficiency = 1.2;
  } else if (coolantId === 'p_filtered_water') {
    efficiency = 1.1;
  }

  return { heatCapacity: getProduct(coolantId, '1.1')?.shc ?? 25, efficiency };
}

function computeStandardSteadyState(
  coolantId: string,
  coolantSourceTemp: number,
  waterSourceTemp: number,
) {
  const { heatCapacity, efficiency } = getCoolantProperties(coolantId);
  const cpEff = heatCapacity * efficiency;

  const waterHeatCapacity = getProduct('p_water', '1.1')?.shc ?? 4180;
  const Tb =
    (coolantSourceTemp * cpEff + waterSourceTemp * waterHeatCapacity) / (cpEff + waterHeatCapacity);
  const Tb1 = Tb;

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
  const waterHeatCapacity = getProduct('p_water', '1.1')?.shc ?? 4180;
  let low = -273.15;
  let high = 1000000;

  for (let iteration = 0; iteration < 48; iteration += 1) {
    const midpoint = (low + high) / 2;
    const Tb = (midpoint * cpEff + waterTemp * waterHeatCapacity) / (cpEff + waterHeatCapacity);
    if (Tb > 100) {
      high = midpoint;
    } else {
      low = midpoint;
    }
  }

  return high + 1e-6;
}

function getSteamOutputQuantity(isBoiling: boolean, helpers: RecipeComputeHelpers): number {
  const hasRelevantConnection =
    helpers?.hasConnection('input', 0) ||
    helpers?.hasConnection('input', 1) ||
    helpers?.hasConnection('output', 0) ||
    helpers?.hasConnection('output', 1);

  return isBoiling ? 90 : hasRelevantConnection ? 0 : 90;
}

const HEAT_EXCHANGER_U = 18_000;
const HEAT_EXCHANGER_THERMAL_CAPACITY = 90_000;
const MAX_FLOW_FOR_LOW_SHC_FLUID = 360;
const LOW_SHC_THRESHOLD = 250;
const MAX_HEAT_CAPACITY_RATIO = 0.99999;

type HeatExchangerFluidProperties = {
  specificHeatCapacity: number;
};

const DEFAULT_HEAT_EXCHANGER_FLUID_A = 'p_pressurized_nitrogen';
const DEFAULT_HEAT_EXCHANGER_FLUID_B = 'p_water';

function getHeatExchangerFluidProperties(productId: string): HeatExchangerFluidProperties {
  return {
    specificHeatCapacity: getProduct(productId, '1.1')?.shc ?? 25,
  };
}

function getMaximumBoilerHeatExchangerFlow(productId: string): number {
  const specificHeatCapacity = getHeatExchangerFluidProperties(productId).specificHeatCapacity;
  return specificHeatCapacity < LOW_SHC_THRESHOLD
    ? MAX_FLOW_FOR_LOW_SHC_FLUID
    : HEAT_EXCHANGER_THERMAL_CAPACITY / specificHeatCapacity;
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

function calculateBoilerHeatExchanger(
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

function getBoilerHeatExchangerOutputTemperature(fluidId: string, temperature: number): number {
  const roundedTemperature = roundTo(temperature, 2);
  return fluidId === 'p_water' ? Math.max(0, roundedTemperature) : roundedTemperature;
}

const boilerHeatExchangerInputTemperatureSettings = {
  0: 'temperature_a',
  1: 'temperature_b',
};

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
      port_ids: ['m_boiler_port_1'],
    },
    {
      product_id: 'p_water',
      quantity: 3,
      product_link_id: 'coolant',
      port_ids: ['m_boiler_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_water',
      quantity: 3,
      temperature: 108.22,
      product_link_id: 'coolant',
      port_ids: ['m_boiler_port_4'],
    },
    {
      product_id: 'p_steam',
      quantity: 90,
      temperature: 132.22,
      port_ids: ['m_boiler_port_3'],
    },
  ],
  runtime: {
    boilerTemp: 130.7,
  },
};

const r_boiler_02Base: SpecialRecipe['base'] = {
  id: 'r_boiler_02',
  name: 'HX Mode',
  machine_id: 'm_boiler',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_pressurized_nitrogen',
      quantity: 86.53846153846153,
      product_link_id: 'heat_exchanger_stream_a',
      port_ids: ['m_boiler_port_1'],
    },
    {
      product_id: 'p_water',
      quantity: 21.5311004784689,
      product_link_id: 'heat_exchanger_stream_b',
      port_ids: ['m_boiler_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_pressurized_nitrogen',
      quantity: 86.53846153846153,
      temperature: 18,
      product_link_id: 'heat_exchanger_stream_a',
      port_ids: ['m_boiler_port_3'],
    },
    {
      product_id: 'p_water',
      quantity: 21.5311004784689,
      temperature: 18,
      product_link_id: 'heat_exchanger_stream_b',
      port_ids: ['m_boiler_port_4'],
    },
  ],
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
    { ...defaults, enable_coolant: 'yes' },
    ...[120, 220, 320].map((temperature) => ({
      ...defaults,
      enable_coolant: 'yes',
      water_temp: temperature,
      coolant_temp: temperature,
      __autocomplete_recirculate_coolant: true,
      __autocomplete_minimum_water_temperature: temperature,
    })),
    { ...defaults, enable_coolant: 'no', water_temp: 120 },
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

    if (isCoolantEnabled) {
      const coolantTemp = temperatures[1] as number;

      const { boilerTemp, coolantOutTemp, steamOutTemp, isBoiling } = computeStandardSteadyState(
        coolantFluid,
        coolantTemp,
        waterTemp,
      );

      const steamQty = getSteamOutputQuantity(isBoiling, helpers);

      const recipe = {
        inputs: [
          { product_id: 'p_water', quantity: 3, port_ids: ['m_boiler_port_1'] },
          {
            product_id: coolantFluid,
            quantity: 3,
            product_link_id: 'coolant',
            port_ids: ['m_boiler_port_2'],
          },
        ],
        outputs: [
          {
            product_id: coolantFluid,
            quantity: 3,
            temperature: Math.max(18, coolantOutTemp),
            product_link_id: 'coolant',
            port_ids: ['m_boiler_port_4'],
          },
          {
            product_id: 'p_steam',
            quantity: steamQty,
            temperature: Math.max(18, steamOutTemp),
            port_ids: ['m_boiler_port_3'],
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

      const recipe = {
        name: 'Steam w/o Coolant',

        inputs: [
          {
            product_id: 'p_water',
            quantity: 3,
            port_ids: ['m_boiler_port_1'],
          },
        ],
        outputs: [
          {
            product_id: 'p_steam',
            quantity: steamQty,
            temperature: Math.max(18, steamOutTemp),
            port_ids: ['m_boiler_port_3'],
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

const r_boiler_02: SpecialRecipe = {
  base: r_boiler_02Base,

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
      default: HEAT_EXCHANGER_THERMAL_CAPACITY / 1040,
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
      default: HEAT_EXCHANGER_THERMAL_CAPACITY / 4180,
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
  thermal: { inlets: boilerHeatExchangerInputTemperatureSettings },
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
  compute: (context) => {
    const settings = context.settings;
    const temperatures = context.temperatures;
    const fluidA = String(settings.stream_a_product ?? DEFAULT_HEAT_EXCHANGER_FLUID_A);
    const fluidB = String(settings.stream_b_product ?? DEFAULT_HEAT_EXCHANGER_FLUID_B);
    const propertiesA = getHeatExchangerFluidProperties(fluidA);
    const propertiesB = getHeatExchangerFluidProperties(fluidB);

    const temperatureA = temperatures[0];
    const temperatureB = temperatures[1];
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

    const recipe = {
      name: 'Heat Exchanger',

      inputs: [
        {
          product_id: fluidA,
          quantity: flowA,
          product_link_id: 'heat_exchanger_stream_a',
          port_ids: ['m_boiler_port_1'],
        },
        {
          product_id: fluidB,
          quantity: flowB,
          product_link_id: 'heat_exchanger_stream_b',
          port_ids: ['m_boiler_port_2'],
        },
      ],
      outputs: [
        {
          product_id: fluidA,
          quantity: flowA,
          temperature: getBoilerHeatExchangerOutputTemperature(fluidA, exchange.outputTemperatureA),
          product_link_id: 'heat_exchanger_stream_a',
          port_ids: ['m_boiler_port_3'],
        },
        {
          product_id: fluidB,
          quantity: flowB,
          temperature: getBoilerHeatExchangerOutputTemperature(fluidB, exchange.outputTemperatureB),
          product_link_id: 'heat_exchanger_stream_b',
          port_ids: ['m_boiler_port_4'],
        },
      ],
    };

    return recipe;
  },
};

export { r_boiler_01, r_boiler_02 };

export {
  AmbientTemp,
  BoilerCapacity,
  getCoolantProperties,
  computeStandardSteadyState,
  computeSelfHeatingSteadyState,
  calculateBoilerHeatExchanger,
};
