import type { PowerType } from '../../../../types/data';
import type {
  SpecialRecipe,
  SpecialRecipeBase,
  SpecialRecipeOverrides,
} from '../../../../types/specialRecipes';
import { getProduct } from '../../../lookup';
import { roundTo } from '../../../../utils/precision';

const FLOW_RATE = 6;
const DEFAULT_TARGET_TEMPERATURE = 200;

const HEATER_MODES: Record<
  number,
  { targetTemperature: number; maximumPower: number; powerType: PowerType }
> = {
  // TODO: Verify the 350C mode max power
  200: { targetTemperature: 200, maximumPower: 6_000_000, powerType: 'MV' },
  300: { targetTemperature: 300, maximumPower: 6_000_000, powerType: 'MV' },
  350: { targetTemperature: 350, maximumPower: 12_000_000, powerType: 'HV' },
};

function computeHeatedWaterRecipe(
  settings: Record<string, unknown>,
  inputTemperature: number,
  base: Readonly<SpecialRecipeBase>,
): SpecialRecipeOverrides {
  const mode =
    HEATER_MODES[settings.target_temperature as number] ?? HEATER_MODES[DEFAULT_TARGET_TEMPERATURE];
  const specificHeatCapacity = getProduct(base.inputs[0].product_id, '1.1')?.shc ?? 25;
  const heatCapacityRate = specificHeatCapacity * FLOW_RATE;
  const requiredPower = Math.max(0, mode.targetTemperature - inputTemperature) * heatCapacityRate;
  const powerUse = Math.min(mode.maximumPower, requiredPower);
  const outputTemperature =
    inputTemperature >= mode.targetTemperature
      ? inputTemperature
      : Math.min(mode.targetTemperature, inputTemperature + powerUse / heatCapacityRate);

  return {
    name: base.name.replace(/\d+°C$/, `${mode.targetTemperature}°C`),
    power_use: powerUse,
    power_type: mode.powerType,
    outputs: base.outputs.map((output) => ({
      ...output,
      temperature: roundTo(outputTemperature, 2),
    })),
  };
}

const r_electric_water_heater_01Base: SpecialRecipe['base'] = {
  id: 'r_electric_water_heater_01',
  name: 'Water Heating to 200°C',
  machine_id: 'm_electric_water_heater',
  cycle_time: 1,
  power_use: 4564560,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_water',
      quantity: 6,
      port_ids: ['m_electric_water_heater_port_1'],
    },
  ],
  outputs: [
    {
      product_id: 'p_water',
      quantity: 6,
      temperature: 200,
      port_ids: ['m_electric_water_heater_port_2'],
    },
  ],
};

const r_electric_water_heater_02Base: SpecialRecipe['base'] = {
  id: 'r_electric_water_heater_02',
  name: 'Filtered Water Heating to 200°C',
  machine_id: 'm_electric_water_heater',
  cycle_time: 1,
  power_use: 4564560,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_filtered_water',
      quantity: 6,
      port_ids: ['m_electric_water_heater_port_1'],
    },
  ],
  outputs: [
    {
      product_id: 'p_filtered_water',
      quantity: 6,
      temperature: 200,
      port_ids: ['m_electric_water_heater_port_2'],
    },
  ],
};

const r_electric_water_heater_03Base: SpecialRecipe['base'] = {
  id: 'r_electric_water_heater_03',
  name: 'Distilled Water Heating to 200°C',
  machine_id: 'm_electric_water_heater',
  cycle_time: 1,
  power_use: 4564560,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 6,
      port_ids: ['m_electric_water_heater_port_1'],
    },
  ],
  outputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 6,
      temperature: 200,
      port_ids: ['m_electric_water_heater_port_2'],
    },
  ],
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
    default: DEFAULT_TARGET_TEMPERATURE,
    options: [
      { label: '200°C', value: 200 },
      { label: '300°C', value: 300 },
      { label: '350°C', value: 350 },
    ],
  },
};

const r_electric_water_heater_01: SpecialRecipe = {
  base: r_electric_water_heater_01Base,

  settings: settingDefinitions,
  thermal: { inlets: { 0: 'input_temperature' } },
  compute: ({ settings, temperatures }, base) =>
    computeHeatedWaterRecipe(settings, temperatures[0], base),
};

const r_electric_water_heater_02: SpecialRecipe = {
  base: r_electric_water_heater_02Base,

  settings: settingDefinitions,
  thermal: { inlets: { 0: 'input_temperature' } },
  compute: ({ settings, temperatures }, base) =>
    computeHeatedWaterRecipe(settings, temperatures[0], base),
};

const r_electric_water_heater_03: SpecialRecipe = {
  base: r_electric_water_heater_03Base,

  settings: settingDefinitions,
  thermal: { inlets: { 0: 'input_temperature' } },
  compute: ({ settings, temperatures }, base) =>
    computeHeatedWaterRecipe(settings, temperatures[0], base),
};

export { r_electric_water_heater_01, r_electric_water_heater_02, r_electric_water_heater_03 };
