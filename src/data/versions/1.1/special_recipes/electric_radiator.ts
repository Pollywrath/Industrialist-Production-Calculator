import type {
  SpecialRecipe,
  SpecialRecipeBase,
  SpecialRecipeOverrides,
} from '../../../../types/specialRecipes';
import { getProduct } from '../../../lookup';
import { distributeFlowAcrossMachines } from '../../../../utils/linkedFlow';
import { roundTo } from '../../../../utils/precision';

const AMBIENT_TEMPERATURE = 18;
const MAX_FLOW_PER_MACHINE = 120;
const POWERED_POWER_USE = 250_000;

function calculateElectricRadiator(
  inputTemp: number,
  flowrate: number,
  shc: number,
  powered: boolean,
  ambientTemp = AMBIENT_TEMPERATURE,
): number {
  if (flowrate <= 0 || shc <= 0) {
    return inputTemp;
  }

  const shcMultiplier = shc >= 4180 ? 10 : 1;
  const fanMultiplier = powered ? 20 : 1;
  const ua = 500 * shcMultiplier * fanMultiplier;

  return ambientTemp + (inputTemp - ambientTemp) * Math.exp(-ua / (flowrate * shc));
}

const settings = {
  fluid_product: {
    type: 'product' as const,
    label: 'Fluid',
    default: 'p_water',
    productType: 'Fluid' as const,
  },
  flow_rate: {
    type: 'number' as const,
    label: 'Flow Rate (L/s per machine)',
    default: MAX_FLOW_PER_MACHINE,
    min: 0,
    max: MAX_FLOW_PER_MACHINE,
  },
  input_temperature: {
    type: 'number' as const,
    label: 'Input Fluid Temperature (°C)',
    default: AMBIENT_TEMPERATURE,
    min: -273.15,
  },
};

function computeRadiatorRecipe(
  settingsValues: Record<string, unknown>,
  inputTemperature: number,
  base: Readonly<SpecialRecipeBase>,
  powered: boolean,
): SpecialRecipeOverrides {
  const productId = String(settingsValues.fluid_product ?? 'p_water');
  const configuredFlow = settingsValues.flow_rate;
  const flowRate =
    typeof configuredFlow === 'number' && Number.isFinite(configuredFlow)
      ? Math.min(Math.max(0, configuredFlow), MAX_FLOW_PER_MACHINE)
      : MAX_FLOW_PER_MACHINE;
  const specificHeatCapacity = getProduct(productId, '1.1')?.shc ?? 25;
  const outputTemperature = calculateElectricRadiator(
    inputTemperature,
    flowRate,
    specificHeatCapacity,
    powered,
  );

  return {
    power_use: powered ? POWERED_POWER_USE : 0,
    inputs: [{ ...base.inputs[0], product_id: productId, quantity: flowRate }],
    outputs: [
      {
        ...base.outputs[0],
        product_id: productId,
        quantity: flowRate,
        temperature: roundTo(outputTemperature, 2),
      },
    ],
  };
}

function configureRecipeSelector(productId: string | null, requestedRate: number | null) {
  const distribution =
    requestedRate === null
      ? { machineCount: 1, flowRatePerMachine: MAX_FLOW_PER_MACHINE }
      : distributeFlowAcrossMachines(requestedRate, MAX_FLOW_PER_MACHINE);

  return {
    settings: {
      fluid_product: productId ?? 'p_water',
      flow_rate: distribution.flowRatePerMachine,
    },
    machineCount: distribution.machineCount,
  };
}

function sizeAutocompleteSettings(
  settingsValues: Record<string, unknown>,
  requiredOutputRates: number[],
) {
  const requestedRate = Math.max(0, requiredOutputRates[0] ?? 0);
  const distribution = distributeFlowAcrossMachines(requestedRate, MAX_FLOW_PER_MACHINE);
  return {
    machineCount: distribution.machineCount,
    settings: {
      ...settingsValues,
      ...(requestedRate > 0 ? { flow_rate: distribution.flowRatePerMachine } : {}),
    },
  };
}

const linkedFluidStream = {
  id: 'radiator_fluid',
  inputIndex: 0,
  outputIndex: 0,
  getMaximumFlowPerMachine: () => MAX_FLOW_PER_MACHINE,
};

const r_electric_radiator_01Base: SpecialRecipe['base'] = {
  id: 'r_electric_radiator_01',
  name: 'Fluid Cooling (Unpowered)',
  machine_id: 'm_electric_radiator',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_water',
      quantity: 120,
      product_link_id: 'radiator_fluid',
      port_ids: ['m_electric_radiator_port_1'],
    },
  ],
  outputs: [
    {
      product_id: 'p_water',
      quantity: 120,
      temperature: 18,
      product_link_id: 'radiator_fluid',
      port_ids: ['m_electric_radiator_port_2'],
    },
  ],
};

const r_electric_radiator_02Base: SpecialRecipe['base'] = {
  id: 'r_electric_radiator_02',
  name: 'Fluid Cooling (Powered)',
  machine_id: 'm_electric_radiator',
  cycle_time: 1,
  power_use: 250000,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_water',
      quantity: 120,
      product_link_id: 'radiator_fluid',
      port_ids: ['m_electric_radiator_port_1'],
    },
  ],
  outputs: [
    {
      product_id: 'p_water',
      quantity: 120,
      temperature: 18,
      product_link_id: 'radiator_fluid',
      port_ids: ['m_electric_radiator_port_2'],
    },
  ],
};

const r_electric_radiator_01: SpecialRecipe = {
  base: r_electric_radiator_01Base,

  description: 'Passively cools fluid toward 18°C using a specific-heat-based heat-transfer model.',
  settings,
  thermal: { inlets: { 0: 'input_temperature' } },
  autocompleteOutputTemperatureDependsOnInputs: true,
  autocompleteOnlyForTemperatureRequirements: true,
  potentialInputProductTypes: ['Fluid'],
  potentialOutputProductTypes: ['Fluid'],
  resolveSettings: (productId) => ({
    fluid_product: productId,
    flow_rate: MAX_FLOW_PER_MACHINE,
  }),
  configureRecipeSelector,
  sizeAutocompleteSettings: (settings, context) =>
    sizeAutocompleteSettings(settings, context.requiredOutputRates),
  linkedFlowStreams: [linkedFluidStream],
  compute: ({ settings, temperatures }, base) =>
    computeRadiatorRecipe(settings, temperatures[0], base, false),
};

const r_electric_radiator_02: SpecialRecipe = {
  base: r_electric_radiator_02Base,

  description: 'Uses powered fans to cool fluid toward 18°C with increased heat transfer.',
  settings,
  thermal: { inlets: { 0: 'input_temperature' } },
  autocompleteOutputTemperatureDependsOnInputs: true,
  autocompleteOnlyForTemperatureRequirements: true,
  potentialInputProductTypes: ['Fluid'],
  potentialOutputProductTypes: ['Fluid'],
  resolveSettings: (productId) => ({
    fluid_product: productId,
    flow_rate: MAX_FLOW_PER_MACHINE,
  }),
  configureRecipeSelector,
  sizeAutocompleteSettings: (settings, context) =>
    sizeAutocompleteSettings(settings, context.requiredOutputRates),
  linkedFlowStreams: [linkedFluidStream],
  compute: ({ settings, temperatures }, base) =>
    computeRadiatorRecipe(settings, temperatures[0], base, true),
};

export { r_electric_radiator_01, r_electric_radiator_02 };
