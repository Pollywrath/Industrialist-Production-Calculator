import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { clamp } from '../../../../utils/precision';

const RECIPE_NAME = 'Heat Exchanger';
const DESCRIPTION =
  'Estimates outlet temperatures with an empirical effectiveness-NTU model. Distilled feed water converts to high pressure steam at a 1:30 flow ratio.';
const MAX_COOLANT_FLOW = 400;
const MAX_HPS_FLOW = 12000;

const settings: SpecialRecipe['settings'] = {
  coolant_flow: {
    type: 'number',
    label: 'Coolant Flow Rate (L/s)',
    default: 400,
    min: 0,
    max: MAX_COOLANT_FLOW,
  },
  hps_flow: {
    type: 'number',
    label: 'HPS Output Flow Rate (L/s)',
    default: 12000,
    min: 0,
    max: MAX_HPS_FLOW,
  },
  water_temp: {
    type: 'number',
    label: 'Feed Water Temperature (°C)',
    default: 18,
    min: -273.15,
  },
  coolant_temp: {
    type: 'number',
    label: 'Coolant Temperature (°C)',
    default: 330,
    min: -273.15,
  },
};

const inputTemperatureSettings: NonNullable<SpecialRecipe['inputTemperatureSettings']> = {
  0: 'water_temp',
  1: 'coolant_temp',
};

function getConfiguredFlow(
  recipeSettings: Record<string, unknown>,
  setting: string,
  maximum: number,
): number {
  const flow = recipeSettings[setting];
  return typeof flow === 'number' && Number.isFinite(flow) ? clamp(flow, 0, maximum) : 0;
}

function calculateOutputTemperatures(
  coolantFlow: number,
  hpsFlow: number,
  waterTemp: number,
  coolantTemp: number,
): { waterOutput: number; coolantOutput: number } {
  const coldFlow = hpsFlow / 30;
  const coldFlowEffective = Math.min(coldFlow, coolantFlow);
  const flowMin = Math.min(coolantFlow, coldFlowEffective);
  const flowMax = Math.max(coolantFlow, coldFlowEffective);

  if (flowMin === 0 || flowMax === 0) {
    return { waterOutput: waterTemp, coolantOutput: coolantTemp };
  }

  const ua = 13.4 * coolantFlow ** 0.8;
  const ntu = ua / flowMin;
  const capacityRatio = flowMin / flowMax;
  const effectiveness =
    capacityRatio === 1
      ? ntu / (1 + ntu)
      : (1 - Math.exp(-ntu * (1 - capacityRatio))) /
        (1 - capacityRatio * Math.exp(-ntu * (1 - capacityRatio)));
  const temperatureDifference = coolantTemp - waterTemp;

  return {
    waterOutput: waterTemp + effectiveness * (flowMin / coldFlowEffective) * temperatureDifference,
    coolantOutput:
      coolantTemp - effectiveness * (flowMin / coolantFlow) * temperatureDifference - 40,
  };
}

export const vertical_heat_exchanger_distilled_water: SpecialRecipe = {
  id: 'r_vertical_heat_exchanger_01',
  name: RECIPE_NAME,
  machine_id: 'm_vertical_heat_exchanger',
  description: DESCRIPTION,
  excludeFromAutocomplete: true,
  potentialInputs: ['p_distilled_water'],
  potentialOutputs: ['p_distilled_water', 'p_high_pressure_steam'],
  settings,
  inputTemperatureSettings,
  autocompleteOutputTemperatureDependsOnInputs: true,
  compute: (settings) => {
    const coolantFlow = getConfiguredFlow(settings, 'coolant_flow', MAX_COOLANT_FLOW);
    const hpsFlow = getConfiguredFlow(settings, 'hps_flow', MAX_HPS_FLOW);
    const waterTemp = (settings.water_temp as number) ?? 18;
    const coolantTemp = (settings.coolant_temp as number) ?? 330;
    const { waterOutput, coolantOutput } = calculateOutputTemperatures(
      coolantFlow,
      hpsFlow,
      waterTemp,
      coolantTemp,
    );

    const recipe: Recipe = {
      id: 'r_vertical_heat_exchanger_01',
      name: RECIPE_NAME,
      machine_id: 'm_vertical_heat_exchanger',
      cycle_time: 1,
      power_use: 0,
      power_type: 'MV',
      pollution: 0,
      inputs: [
        {
          product_id: 'p_distilled_water',
          quantity: hpsFlow / 30,
          allowZeroQuantity: true,
          port_ids: ['m_vertical_heat_exchanger_port_4'],
        },
        {
          product_id: 'p_distilled_water',
          quantity: coolantFlow,
          allowZeroQuantity: true,
          product_link_id: 'coolant',
          port_ids: ['m_vertical_heat_exchanger_port_3'],
        },
      ],
      outputs: [
        {
          product_id: 'p_distilled_water',
          quantity: coolantFlow,
          allowZeroQuantity: true,
          temperature: coolantOutput,
          product_link_id: 'coolant',
          port_ids: ['m_vertical_heat_exchanger_port_1'],
        },
        {
          product_id: 'p_high_pressure_steam',
          quantity: hpsFlow,
          allowZeroQuantity: true,
          temperature: waterOutput,
          port_ids: ['m_vertical_heat_exchanger_port_2'],
        },
      ],
    };

    return recipe;
  },
};

export const vertical_heat_exchanger_contaminated_water: SpecialRecipe = {
  id: 'r_vertical_heat_exchanger_02',
  name: RECIPE_NAME,
  machine_id: 'm_vertical_heat_exchanger',
  description: DESCRIPTION,
  excludeFromAutocomplete: true,
  potentialInputs: ['p_distilled_water', 'p_contaminated_water'],
  potentialOutputs: ['p_contaminated_water', 'p_high_pressure_steam'],
  settings,
  inputTemperatureSettings,
  autocompleteOutputTemperatureDependsOnInputs: true,
  compute: (settings) => {
    const coolantFlow = getConfiguredFlow(settings, 'coolant_flow', MAX_COOLANT_FLOW);
    const hpsFlow = getConfiguredFlow(settings, 'hps_flow', MAX_HPS_FLOW);
    const waterTemp = (settings.water_temp as number) ?? 18;
    const coolantTemp = (settings.coolant_temp as number) ?? 330;
    const { waterOutput, coolantOutput } = calculateOutputTemperatures(
      coolantFlow,
      hpsFlow,
      waterTemp,
      coolantTemp,
    );

    const recipe: Recipe = {
      id: 'r_vertical_heat_exchanger_02',
      name: RECIPE_NAME,
      machine_id: 'm_vertical_heat_exchanger',
      cycle_time: 1,
      power_use: 0,
      power_type: 'MV',
      pollution: 0,
      inputs: [
        {
          product_id: 'p_distilled_water',
          quantity: hpsFlow / 30,
          allowZeroQuantity: true,
          port_ids: ['m_vertical_heat_exchanger_port_4'],
        },
        {
          product_id: 'p_contaminated_water',
          quantity: coolantFlow,
          allowZeroQuantity: true,
          product_link_id: 'coolant',
          port_ids: ['m_vertical_heat_exchanger_port_3'],
        },
      ],
      outputs: [
        {
          product_id: 'p_contaminated_water',
          quantity: coolantFlow,
          allowZeroQuantity: true,
          temperature: coolantOutput,
          product_link_id: 'coolant',
          port_ids: ['m_vertical_heat_exchanger_port_1'],
        },
        {
          product_id: 'p_high_pressure_steam',
          quantity: hpsFlow,
          allowZeroQuantity: true,
          temperature: waterOutput,
          port_ids: ['m_vertical_heat_exchanger_port_2'],
        },
      ],
    };

    return recipe;
  },
};
