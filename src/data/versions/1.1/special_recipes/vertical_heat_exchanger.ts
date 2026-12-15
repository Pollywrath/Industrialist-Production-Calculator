import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';

const RECIPE_NAME = 'Edit in Settings';
const DESCRIPTION =
  'Distilled feed water converts to high pressure steam at a 1:30 flow ratio. Coolant flow and outlet temperatures are manually measured.';

export const vertical_heat_exchanger_distilled_water: SpecialRecipe = {
  id: 'r_vertical_heat_exchanger_01',
  name: RECIPE_NAME,
  machine_id: 'm_vertical_heat_exchanger',
  description: DESCRIPTION,
  excludeFromAutocomplete: true,
  potentialInputs: ['p_distilled_water'],
  potentialOutputs: ['p_distilled_water', 'p_high_pressure_steam'],
  settings: {
    coolant_flow: {
      type: 'number',
      label: 'Coolant Flow Rate (L/s)',
      default: 0,
      min: 0,
    },
    hps_flow: {
      type: 'number',
      label: 'HPS Output Flow Rate (L/s)',
      default: 0,
      min: 0,
    },
    coolant_output_temperature: {
      type: 'number',
      label: 'Coolant Output Temperature (°C)',
      default: 0,
      min: -273.15,
    },
    hps_output_temperature: {
      type: 'number',
      label: 'HPS Output Temperature (°C)',
      default: 0,
      min: -273.15,
    },
  },
  compute: (settings) => {
    const coolantFlow = (settings.coolant_flow as number) ?? 0;
    const hpsFlow = (settings.hps_flow as number) ?? 0;
    const coolantOutputTemperature = (settings.coolant_output_temperature as number) ?? 0;
    const hpsOutputTemperature = (settings.hps_output_temperature as number) ?? 0;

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
          temperature: coolantOutputTemperature,
          product_link_id: 'coolant',
          port_ids: ['m_vertical_heat_exchanger_port_1'],
        },
        {
          product_id: 'p_high_pressure_steam',
          quantity: hpsFlow,
          allowZeroQuantity: true,
          temperature: hpsOutputTemperature,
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
  settings: {
    coolant_flow: {
      type: 'number',
      label: 'Coolant Flow Rate (L/s)',
      default: 0,
      min: 0,
    },
    hps_flow: {
      type: 'number',
      label: 'HPS Output Flow Rate (L/s)',
      default: 0,
      min: 0,
    },
    coolant_output_temperature: {
      type: 'number',
      label: 'Coolant Output Temperature (°C)',
      default: 0,
      min: -273.15,
    },
    hps_output_temperature: {
      type: 'number',
      label: 'HPS Output Temperature (°C)',
      default: 0,
      min: -273.15,
    },
  },
  compute: (settings) => {
    const coolantFlow = (settings.coolant_flow as number) ?? 0;
    const hpsFlow = (settings.hps_flow as number) ?? 0;
    const coolantOutputTemperature = (settings.coolant_output_temperature as number) ?? 0;
    const hpsOutputTemperature = (settings.hps_output_temperature as number) ?? 0;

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
          temperature: coolantOutputTemperature,
          product_link_id: 'coolant',
          port_ids: ['m_vertical_heat_exchanger_port_1'],
        },
        {
          product_id: 'p_high_pressure_steam',
          quantity: hpsFlow,
          allowZeroQuantity: true,
          temperature: hpsOutputTemperature,
          port_ids: ['m_vertical_heat_exchanger_port_2'],
        },
      ],
    };

    return recipe;
  },
};
