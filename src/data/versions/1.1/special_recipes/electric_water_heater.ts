import type { Recipe, PowerType } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { getProduct } from '../../../lookup';
import { roundTo } from '../../../../utils/precision';

const FLOW_RATE = 6;

const HEATER_MODES: Record<
  number,
  { targetTemperature: number; maximumPower: number; powerType: PowerType }
> = {
  // TODO: Verify the 200C mode's 6 MMF/s maximum power in-game.
  200: { targetTemperature: 200, maximumPower: 6_000_000, powerType: 'MV' },
  300: { targetTemperature: 300, maximumPower: 6_000_000, powerType: 'MV' },
  350: { targetTemperature: 350, maximumPower: 8_333_333, powerType: 'HV' },
};

const settingDefinitions = {
  input_temperature: {
    type: 'number' as const,
    label: 'Input Water Temperature (°C)',
    default: 18,
    min: -273.15,
  },
  target_temperature: {
    type: 'select' as const,
    label: 'Target Temperature (°C)',
    default: 200,
    options: [
      { label: '200°C', value: 200 },
      { label: '300°C', value: 300 },
      { label: '350°C', value: 350 },
    ],
  },
};

function computeHeatedWaterRecipe(
  settings: Record<string, unknown>,
  recipeId: string,
  recipeName: string,
  productId: string,
): Recipe {
  const mode = HEATER_MODES[settings.target_temperature as number] ?? HEATER_MODES[200];
  const inputTemperature = (settings.input_temperature as number) ?? 18;
  const specificHeatCapacity = getProduct(productId, '1.1')?.shc ?? 25;
  const heatCapacityRate = specificHeatCapacity * FLOW_RATE;
  const requiredPower = Math.max(0, mode.targetTemperature - inputTemperature) * heatCapacityRate;
  const powerUse = Math.min(mode.maximumPower, requiredPower);
  const outputTemperature =
    inputTemperature >= mode.targetTemperature
      ? inputTemperature
      : Math.min(mode.targetTemperature, inputTemperature + powerUse / heatCapacityRate);

  return {
    id: recipeId,
    name: `${recipeName} to ${mode.targetTemperature}°C`,
    machine_id: 'm_electric_water_heater',
    cycle_time: 1,
    power_use: powerUse,
    power_type: mode.powerType,
    pollution: 0,
    inputs: [
      { product_id: productId, quantity: FLOW_RATE, port_ids: ['m_electric_water_heater_port_1'] },
    ],
    outputs: [
      {
        product_id: productId,
        quantity: FLOW_RATE,
        temperature: roundTo(outputTemperature, 2),
        port_ids: ['m_electric_water_heater_port_2'],
      },
    ],
  };
}

export const electric_water_heater_01: SpecialRecipe = {
  id: 'r_electric_water_heater_01',
  name: 'Water Heating to {target}°C',
  machine_id: 'm_electric_water_heater',
  settings: settingDefinitions,
  inputTemperatureSettings: { 0: 'input_temperature' },
  compute: (settings) =>
    computeHeatedWaterRecipe(settings, 'r_electric_water_heater_01', 'Water Heating', 'p_water'),
};

export const electric_water_heater_02: SpecialRecipe = {
  id: 'r_electric_water_heater_02',
  name: 'Filtered Water Heating to {target}°C',
  machine_id: 'm_electric_water_heater',
  settings: settingDefinitions,
  inputTemperatureSettings: { 0: 'input_temperature' },
  compute: (settings) =>
    computeHeatedWaterRecipe(
      settings,
      'r_electric_water_heater_02',
      'Filtered Water Heating',
      'p_filtered_water',
    ),
};

export const electric_water_heater_03: SpecialRecipe = {
  id: 'r_electric_water_heater_03',
  name: 'Distilled Water Heating to {target}°C',
  machine_id: 'm_electric_water_heater',
  settings: settingDefinitions,
  inputTemperatureSettings: { 0: 'input_temperature' },
  compute: (settings) =>
    computeHeatedWaterRecipe(
      settings,
      'r_electric_water_heater_03',
      'Distilled Water Heating',
      'p_distilled_water',
    ),
};
