import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { getProduct, getStaticProduct } from '../../../lookup';
import { roundTo } from '../../../../utils/precision';

const KELVIN_OFFSET = 273.15;
const PRESSURE_RATIO = 10;
// TODO: Add a flow setting when data is available for less than 12/s flowrate
const INPUT_FLOW = 12;
const OUTPUT_FLOW = 120;
const MAX_GENERATED_POWER = 30000000;

interface GasProperties {
  minimumTemperature: number;
  exponent: number;
  maximumEfficiency: number;
}

const gases: Record<string, GasProperties> = {
  nitrogen: {
    minimumTemperature: -195,
    exponent: 2 / 7,
    maximumEfficiency: 0.85,
  },
  hydrogen: {
    minimumTemperature: -250,
    exponent: 81 / 281,
    maximumEfficiency: 0.85,
  },
  helium: {
    minimumTemperature: -268,
    exponent: 2 / 5,
    maximumEfficiency: 0.9,
  },
};

function getExpansionTemperature(inputKelvin: number, gas: GasProperties): number {
  const idealDrop = inputKelvin * (1 - (1 / PRESSURE_RATIO) ** gas.exponent);
  return inputKelvin - gas.maximumEfficiency * idealDrop;
}

function calculateGasProcess(
  inputTemperature: number,
  gas: GasProperties,
  heatCapacityRatio: number,
  ratedPower: number,
): { temperature: number; power: number; inputFlow: number; outputFlow: number } {
  if (!Number.isFinite(inputTemperature)) {
    return { temperature: gas.minimumTemperature, power: 0, inputFlow: 0, outputFlow: 0 };
  }
  const referenceKelvin = 18 + KELVIN_OFFSET;
  const referenceChange = referenceKelvin - getExpansionTemperature(referenceKelvin, gas);
  const maxDrop =
    (MAX_GENERATED_POWER * referenceChange) / (Math.abs(ratedPower) * heatCapacityRatio);
  const coolingFraction = 1 - getExpansionTemperature(1, gas);
  const maxInputKelvin = Math.max(
    gas.minimumTemperature + KELVIN_OFFSET + maxDrop,
    maxDrop / coolingFraction,
  );
  const operatingInput = Math.min(
    Math.max(inputTemperature, gas.minimumTemperature),
    maxInputKelvin - KELVIN_OFFSET,
  );
  const inputKelvin = operatingInput + KELVIN_OFFSET;
  const outputKelvin = inputKelvin > 0 ? getExpansionTemperature(inputKelvin, gas) : 0;
  const outputTemperature = outputKelvin - KELVIN_OFFSET;
  if (!Number.isFinite(inputTemperature) || !Number.isFinite(outputTemperature)) {
    return { temperature: gas.minimumTemperature, power: 0, inputFlow: 0, outputFlow: 0 };
  }

  const limitedOutputTemperature = Math.max(gas.minimumTemperature, outputTemperature);
  const change = Math.abs(limitedOutputTemperature + KELVIN_OFFSET - inputKelvin);
  const power = Math.max(
    -MAX_GENERATED_POWER,
    roundTo(ratedPower * heatCapacityRatio * (change / referenceChange), 0),
  );
  return {
    temperature: limitedOutputTemperature,
    power,
    inputFlow: INPUT_FLOW,
    outputFlow: OUTPUT_FLOW,
  };
}

function getHeatCapacityRatio(productId: string): number {
  const shc = getProduct(productId, '1.1')?.shc;
  const referenceShc = getStaticProduct(productId, '1.1')?.shc;
  if (
    shc === undefined ||
    !Number.isFinite(shc) ||
    shc <= 0 ||
    referenceShc === undefined ||
    !Number.isFinite(referenceShc) ||
    referenceShc <= 0
  ) {
    throw new Error(`Missing valid v1.1 heat capacity for gas product "${productId}".`);
  }
  return shc / referenceShc;
}

const expanderBases: Record<string, SpecialRecipe['base']> = {
  r_turbo_expander_01: {
    id: 'r_turbo_expander_01',
    name: 'Nitrogen Expansion',
    machine_id: 'm_turbo_expander',
    cycle_time: 1,
    power_use: -1410000,
    power_type: 'MV',
    pollution: 0,
    inputs: [
      {
        product_id: 'p_pressurized_nitrogen',
        quantity: INPUT_FLOW,
        port_ids: ['m_turbo_expander_port_1'],
      },
    ],
    outputs: [
      {
        product_id: 'p_nitrogen',
        quantity: OUTPUT_FLOW,
        temperature: -101.29715550705578,
        port_ids: ['m_turbo_expander_port_2', 'm_turbo_expander_port_3'],
      },
    ],
  },
  r_turbo_expander_02: {
    id: 'r_turbo_expander_02',
    name: 'Hydrogen Expansion',
    machine_id: 'm_turbo_expander',
    cycle_time: 1,
    power_use: -1140000,
    power_type: 'MV',
    pollution: 0,
    inputs: [
      {
        product_id: 'p_pressurized_hydrogen',
        quantity: INPUT_FLOW,
        port_ids: ['m_turbo_expander_port_1'],
      },
    ],
    outputs: [
      {
        product_id: 'p_hydrogen',
        quantity: OUTPUT_FLOW,
        temperature: -102.04520858884035,
        port_ids: ['m_turbo_expander_port_2', 'm_turbo_expander_port_3'],
      },
    ],
  },
  r_turbo_expander_03: {
    id: 'r_turbo_expander_03',
    name: 'Helium Expansion',
    machine_id: 'm_turbo_expander',
    cycle_time: 1,
    power_use: -1170000,
    power_type: 'MV',
    pollution: 0,
    inputs: [
      {
        product_id: 'p_pressurized_helium',
        quantity: INPUT_FLOW,
        port_ids: ['m_turbo_expander_port_1'],
      },
    ],
    outputs: [
      {
        product_id: 'p_helium',
        quantity: OUTPUT_FLOW,
        temperature: -139.71698756401432,
        port_ids: ['m_turbo_expander_port_2', 'm_turbo_expander_port_3'],
      },
    ],
  },
};

const thermalInlets = { 0: 'input_temp' };
const description =
  'Expands gas at a 10:1 pressure ratio with gas-specific efficiency. Inlet temperature is limited by the gas minimum and 30,000,000 maximum power generation per machine. Flow is fixed at 12 per machine.';

function createRecipe(id: string, gasName: string): SpecialRecipe {
  const gas = gases[gasName];
  const base = expanderBases[id];
  return {
    base,
    description,
    settings: {
      input_temp: {
        type: 'number',
        label: 'Input Temperature (°C)',
        default: 18,
        min: -KELVIN_OFFSET,
      },
    },
    thermal: { inlets: thermalInlets, requirements: { 0: { min: -KELVIN_OFFSET } } },
    compute: ({ temperatures }, original) => {
      const result = calculateGasProcess(
        temperatures[0],
        gas,
        getHeatCapacityRatio(original.inputs[0].product_id),
        original.power_use,
      );
      return {
        power_use: result.power,
        inputs: original.inputs.map((input) => ({
          ...input,
          quantity: result.inputFlow,
          ...(result.inputFlow === 0 ? { allowZeroQuantity: true } : {}),
        })),
        outputs: original.outputs.map((output) => ({
          ...output,
          quantity: result.outputFlow,
          temperature: result.temperature,
          ...(result.outputFlow === 0 ? { allowZeroQuantity: true } : {}),
        })),
      };
    },
  };
}

const r_turbo_expander_01 = createRecipe('r_turbo_expander_01', 'nitrogen');
const r_turbo_expander_02 = createRecipe('r_turbo_expander_02', 'hydrogen');
const r_turbo_expander_03 = createRecipe('r_turbo_expander_03', 'helium');

export { r_turbo_expander_01, r_turbo_expander_02, r_turbo_expander_03 };
