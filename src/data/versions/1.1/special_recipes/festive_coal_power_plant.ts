import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';

const RECIPE_NAME = 'Edit in Settings';
const DESCRIPTION =
  'Game updates have changed coal-plant behavior; measure your plant in-game and enter its consumption, flow rates, and output temperatures.';

export const festive_coal_power_plant_01: SpecialRecipe = {
  id: 'r_festive_coal_power_plant_01',
  name: RECIPE_NAME,
  machine_id: 'm_festive_coal_power_plant',
  description: DESCRIPTION,
  excludeFromAutocomplete: true,
  potentialInputs: ['p_coal', 'p_distilled_water'],
  potentialOutputs: ['p_distilled_water', 'p_exhaust'],
  settings: {
    coal_flow: {
      type: 'number',
      label: 'Coal Flow Rate (/s)',
      default: 0,
      min: 0,
    },
    water_flow: {
      type: 'number',
      label: 'Water Flow Rate (L/s)',
      default: 0,
      min: 0,
    },
    exhaust_flow: {
      type: 'number',
      label: 'Exhaust Flow Rate (L/s)',
      default: 0,
      min: 0,
    },
    output_water_temperature: {
      type: 'number',
      label: 'Output Water Temperature (°C)',
      default: 0,
      min: -273.15,
    },
    exhaust_temperature: {
      type: 'number',
      label: 'Exhaust Temperature (°C)',
      default: 0,
      min: -273.15,
    },
    hv_power_consumption_mmf: {
      type: 'number',
      label: 'HV Power Consumption (MMF/s)',
      default: 0,
      min: 0,
    },
  },
  compute: (settings) => {
    const coalFlow = (settings.coal_flow as number) ?? 0;
    const waterFlow = (settings.water_flow as number) ?? 0;
    const exhaustFlow = (settings.exhaust_flow as number) ?? 0;
    const outputWaterTemperature = (settings.output_water_temperature as number) ?? 0;
    const exhaustTemperature = (settings.exhaust_temperature as number) ?? 0;
    const powerConsumption = ((settings.hv_power_consumption_mmf as number) ?? 0) * 1_000_000;
    const recipe: Recipe = {
      id: 'r_festive_coal_power_plant_01',
      name: RECIPE_NAME,
      machine_id: 'm_festive_coal_power_plant',
      cycle_time: 1,
      power_use: powerConsumption,
      power_type: 'HV',
      powerEffects: [
        {
          power_type: 'HV',
          power_use: powerConsumption,
          label: 'HV Power Consumption',
        },
      ],
      pollution: 0,
      inputs: [
        {
          product_id: 'p_coal',
          quantity: coalFlow,
          allowZeroQuantity: true,
          port_ids: ['m_festive_coal_power_plant_port_6', 'm_festive_coal_power_plant_port_7'],
        },
        {
          product_id: 'p_distilled_water',
          quantity: waterFlow,
          allowZeroQuantity: true,
          port_ids: ['m_festive_coal_power_plant_port_5'],
        },
      ],
      outputs: [
        {
          product_id: 'p_distilled_water',
          quantity: waterFlow,
          allowZeroQuantity: true,
          temperature: outputWaterTemperature,
          port_ids: ['m_festive_coal_power_plant_port_4'],
        },
        {
          product_id: 'p_exhaust',
          quantity: exhaustFlow,
          allowZeroQuantity: true,
          temperature: exhaustTemperature,
          port_ids: ['m_festive_coal_power_plant_port_3'],
        },
      ],
    };

    return recipe;
  },
};
