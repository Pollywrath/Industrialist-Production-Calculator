import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { getProduct } from '../../../lookup';
import { distributeFlowAcrossMachines } from '../../../../utils/linkedFlow';
import { roundTo } from '../../../../utils/precision';

const AMBIENT_TEMPERATURE = 18;
const MAX_FLOW_PER_MACHINE = 120;
const PASSIVE_WATER_CONDUCTANCE = 5_050;
const DEFAULT_PASSIVE_CONDUCTANCE = 10_000;
const POWERED_WATER_CONDUCTANCE = 100_000;
// Gas measurements are labeled passive in the supplied notes, but their power state is unverified.
const POWERED_CONDUCTANCE_MULTIPLIER = POWERED_WATER_CONDUCTANCE / PASSIVE_WATER_CONDUCTANCE;
const POWERED_POWER_USE = 250_000;

const WATER_PRODUCTS = new Set([
  'p_water',
  'p_filtered_water',
  'p_distilled_water',
  'p_contaminated_water',
]);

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
  recipeId: string,
  recipeName: string,
  powered: boolean,
): Recipe {
  const productId = String(settingsValues.fluid_product ?? 'p_water');
  const configuredFlow = settingsValues.flow_rate;
  const flowRate =
    typeof configuredFlow === 'number' && Number.isFinite(configuredFlow)
      ? Math.min(Math.max(0, configuredFlow), MAX_FLOW_PER_MACHINE)
      : MAX_FLOW_PER_MACHINE;
  const inputTemperature = (settingsValues.input_temperature as number) ?? AMBIENT_TEMPERATURE;
  const specificHeatCapacity = getProduct(productId, '1.1')?.shc ?? 25;
  const passiveConductance = WATER_PRODUCTS.has(productId)
    ? PASSIVE_WATER_CONDUCTANCE
    : DEFAULT_PASSIVE_CONDUCTANCE;
  const conductance = powered
    ? WATER_PRODUCTS.has(productId)
      ? POWERED_WATER_CONDUCTANCE
      : passiveConductance * POWERED_CONDUCTANCE_MULTIPLIER
    : passiveConductance;
  const outputTemperature =
    flowRate > 0 && specificHeatCapacity > 0
      ? AMBIENT_TEMPERATURE +
        (inputTemperature - AMBIENT_TEMPERATURE) *
          Math.exp(-conductance / (flowRate * specificHeatCapacity))
      : inputTemperature;

  return {
    id: recipeId,
    name: recipeName,
    machine_id: 'm_electric_radiator',
    cycle_time: 1,
    power_use: powered ? POWERED_POWER_USE : 0,
    power_type: 'MV',
    pollution: 0,
    inputs: [
      {
        product_id: productId,
        quantity: flowRate,
        product_link_id: 'radiator_fluid',
        port_ids: ['m_electric_radiator_port_1'],
      },
    ],
    outputs: [
      {
        product_id: productId,
        quantity: flowRate,
        temperature: roundTo(outputTemperature, 2),
        product_link_id: 'radiator_fluid',
        port_ids: ['m_electric_radiator_port_2'],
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

export const electric_radiator_01: SpecialRecipe = {
  id: 'r_electric_radiator_01',
  name: 'Fluid Cooling (Unpowered)',
  machine_id: 'm_electric_radiator',
  description: 'Passively cools fluid toward 18°C using an empirical heat-transfer model.',
  settings,
  inputTemperatureSettings: { 0: 'input_temperature' },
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
  compute: (recipeSettings) =>
    computeRadiatorRecipe(
      recipeSettings,
      'r_electric_radiator_01',
      'Fluid Cooling (Unpowered)',
      false,
    ),
};

export const electric_radiator_02: SpecialRecipe = {
  id: 'r_electric_radiator_02',
  name: 'Fluid Cooling (Powered)',
  machine_id: 'm_electric_radiator',
  description:
    'Uses powered fans to cool fluid toward 18°C. The powered conductance multiplier is calibrated from water and extrapolated to other fluids.',
  settings,
  inputTemperatureSettings: { 0: 'input_temperature' },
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
  compute: (recipeSettings) =>
    computeRadiatorRecipe(
      recipeSettings,
      'r_electric_radiator_02',
      'Fluid Cooling (Powered)',
      true,
    ),
};
