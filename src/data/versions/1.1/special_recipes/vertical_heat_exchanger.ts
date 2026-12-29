import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { clamp, roundTo } from '../../../../utils/precision';

const RECIPE_NAME = 'Heat Exchanger';
const DESCRIPTION =
  'Uses the community empirical counter-flow effectiveness-NTU fit. High pressure steam output is limited by the lower hot-side or feed-water flow at a 1:30 output-to-feed ratio.';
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
    label: 'Target HPS Output Flow Rate (L/s)',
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

const linkedCoolantFlowStream = {
  id: 'coolant',
  inputIndex: 1,
  outputIndex: 0,
  getMaximumFlowPerMachine: () => MAX_COOLANT_FLOW,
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
): { waterOutput: number; coolantOutput: number; hpsOutputFlow: number } {
  const coldFlow = hpsFlow / 30;
  const flowMin = Math.min(coolantFlow, coldFlow);
  const flowMax = Math.max(coolantFlow, coldFlow);

  if (flowMin === 0 || flowMax === 0) {
    return { waterOutput: waterTemp, coolantOutput: coolantTemp, hpsOutputFlow: 0 };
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
    waterOutput: waterTemp + effectiveness * (flowMin / coldFlow) * temperatureDifference,
    coolantOutput:
      0.9 * coolantTemp - effectiveness * (flowMin / coolantFlow) * temperatureDifference,
    hpsOutputFlow: flowMin * 30,
  };
}

function calculateInternalTemperature(waterTemp: number, coolantTemp: number): number {
  const k = 2 / 15;
  const predictedTemperature = (2.2 * (1 - k) * coolantTemp + waterTemp) / (3.2 - 2.2 * k);
  return roundTo(Math.max(18, predictedTemperature), 1);
}

const r_vertical_heat_exchanger_01Base: SpecialRecipe['base'] = {
  id: 'r_vertical_heat_exchanger_01',
  name: 'Heat Exchanger',
  machine_id: 'm_vertical_heat_exchanger',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 400,
      allowZeroQuantity: true,
      port_ids: ['m_vertical_heat_exchanger_port_4'],
    },
    {
      product_id: 'p_distilled_water',
      quantity: 400,
      allowZeroQuantity: true,
      product_link_id: 'coolant',
      port_ids: ['m_vertical_heat_exchanger_port_3'],
    },
  ],
  outputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 400,
      allowZeroQuantity: true,
      temperature: 46.86918533726947,
      product_link_id: 'coolant',
      port_ids: ['m_vertical_heat_exchanger_port_1'],
    },
    {
      product_id: 'p_high_pressure_steam',
      quantity: 12000,
      allowZeroQuantity: true,
      temperature: 268.13081466273053,
      port_ids: ['m_vertical_heat_exchanger_port_2'],
    },
  ],
};

const r_vertical_heat_exchanger_02Base: SpecialRecipe['base'] = {
  id: 'r_vertical_heat_exchanger_02',
  name: 'Heat Exchanger',
  machine_id: 'm_vertical_heat_exchanger',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 400,
      allowZeroQuantity: true,
      port_ids: ['m_vertical_heat_exchanger_port_4'],
    },
    {
      product_id: 'p_contaminated_water',
      quantity: 400,
      allowZeroQuantity: true,
      product_link_id: 'coolant',
      port_ids: ['m_vertical_heat_exchanger_port_3'],
    },
  ],
  outputs: [
    {
      product_id: 'p_contaminated_water',
      quantity: 400,
      allowZeroQuantity: true,
      temperature: 46.86918533726947,
      product_link_id: 'coolant',
      port_ids: ['m_vertical_heat_exchanger_port_1'],
    },
    {
      product_id: 'p_high_pressure_steam',
      quantity: 12000,
      allowZeroQuantity: true,
      temperature: 268.13081466273053,
      port_ids: ['m_vertical_heat_exchanger_port_2'],
    },
  ],
};

const thermalInlets: NonNullable<SpecialRecipe['thermal']>['inlets'] = {
  0: 'water_temp',
  1: 'coolant_temp',
};

const r_vertical_heat_exchanger_01: SpecialRecipe = {
  base: r_vertical_heat_exchanger_01Base,

  description: DESCRIPTION,
  excludeFromAutocomplete: true,
  potentialInputs: ['p_distilled_water'],
  potentialOutputs: ['p_distilled_water', 'p_high_pressure_steam'],
  settings,
  thermal: { inlets: thermalInlets },
  autocompleteOutputTemperatureDependsOnInputs: true,
  compute: (context) => {
    const temperatures = context.temperatures;
    const settings = context.settings;
    const coolantFlow = getConfiguredFlow(settings, 'coolant_flow', MAX_COOLANT_FLOW);
    const hpsFlow = getConfiguredFlow(settings, 'hps_flow', MAX_HPS_FLOW);
    const waterTemp = temperatures[0] as number;
    const coolantTemp = temperatures[1] as number;
    const { waterOutput, coolantOutput, hpsOutputFlow } = calculateOutputTemperatures(
      coolantFlow,
      hpsFlow,
      waterTemp,
      coolantTemp,
    );

    const recipe = {
      name: RECIPE_NAME,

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
          quantity: hpsOutputFlow,
          allowZeroQuantity: true,
          temperature: waterOutput,
          port_ids: ['m_vertical_heat_exchanger_port_2'],
        },
      ],
      runtime: { hxTemp: calculateInternalTemperature(waterTemp, coolantTemp) },
    };

    return recipe;
  },
  linkedFlowStreams: [linkedCoolantFlowStream],
};

const r_vertical_heat_exchanger_02: SpecialRecipe = {
  base: r_vertical_heat_exchanger_02Base,

  description: DESCRIPTION,
  excludeFromAutocomplete: true,
  potentialInputs: ['p_distilled_water', 'p_contaminated_water'],
  potentialOutputs: ['p_contaminated_water', 'p_high_pressure_steam'],
  settings,
  thermal: { inlets: thermalInlets },
  autocompleteOutputTemperatureDependsOnInputs: true,
  compute: (context) => {
    const temperatures = context.temperatures;
    const settings = context.settings;
    const coolantFlow = getConfiguredFlow(settings, 'coolant_flow', MAX_COOLANT_FLOW);
    const hpsFlow = getConfiguredFlow(settings, 'hps_flow', MAX_HPS_FLOW);
    const waterTemp = temperatures[0] as number;
    const coolantTemp = temperatures[1] as number;
    const { waterOutput, coolantOutput, hpsOutputFlow } = calculateOutputTemperatures(
      coolantFlow,
      hpsFlow,
      waterTemp,
      coolantTemp,
    );

    const recipe = {
      name: RECIPE_NAME,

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
          quantity: hpsOutputFlow,
          allowZeroQuantity: true,
          temperature: waterOutput,
          port_ids: ['m_vertical_heat_exchanger_port_2'],
        },
      ],
      runtime: { hxTemp: calculateInternalTemperature(waterTemp, coolantTemp) },
    };

    return recipe;
  },
  linkedFlowStreams: [linkedCoolantFlowStream],
};

export { r_vertical_heat_exchanger_01, r_vertical_heat_exchanger_02 };
