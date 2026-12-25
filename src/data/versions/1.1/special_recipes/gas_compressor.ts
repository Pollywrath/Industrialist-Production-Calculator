import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { getProduct, getStaticProduct } from '../../../lookup';
import { roundTo } from '../../../../utils/precision';

const KELVIN_OFFSET = 273.15;
const PRESSURE_RATIO = 10;
const ISENTROPIC_EFFICIENCY = 0.9;
const INPUT_FLOW = 30;
const OUTPUT_FLOW = 3;

interface GasProperties {
  minimumTemperature: number;
  gamma: number;
  referencePower: number;
}

const gases: Record<string, GasProperties> = {
  nitrogen: {
    minimumTemperature: -195,
    gamma: 7 / 5,
    referencePower: 940000,
  },
  hydrogen: {
    minimumTemperature: -250,
    gamma: 10 / 7,
    referencePower: 980000,
  },
  helium: {
    minimumTemperature: -268,
    gamma: 5 / 3,
    referencePower: 1100000,
  },
};

function getCompressionTemperature(inputKelvin: number, gas: GasProperties): number {
  const idealRise = inputKelvin * (PRESSURE_RATIO ** ((gas.gamma - 1) / gas.gamma) - 1);
  return inputKelvin + idealRise / ISENTROPIC_EFFICIENCY;
}

function calculateGasProcess(
  inputTemperature: number,
  gas: GasProperties,
  heatCapacityRatio: number,
): { temperature: number; power: number; inputFlow: number; outputFlow: number } {
  const inputKelvin = inputTemperature + KELVIN_OFFSET;
  const outputKelvin = inputKelvin > 0 ? getCompressionTemperature(inputKelvin, gas) : 0;
  const outputTemperature = outputKelvin - KELVIN_OFFSET;
  if (
    !Number.isFinite(inputTemperature) ||
    !Number.isFinite(outputTemperature) ||
    inputTemperature <= gas.minimumTemperature ||
    outputTemperature <= gas.minimumTemperature
  ) {
    return { temperature: gas.minimumTemperature, power: 0, inputFlow: 0, outputFlow: 0 };
  }

  const referenceKelvin = 18 + KELVIN_OFFSET;
  const referenceChange = getCompressionTemperature(referenceKelvin, gas) - referenceKelvin;
  const change = Math.abs(outputKelvin - inputKelvin);
  const power = roundTo(gas.referencePower * heatCapacityRatio * (change / referenceChange), 0);
  return {
    temperature: outputTemperature,
    power: power,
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

const compressorBases: Record<string, SpecialRecipe['base']> = {
  r_gas_compressor_01: {
    id: 'r_gas_compressor_01',
    name: 'Nitrogen Compression',
    machine_id: 'm_gas_compressor',
    cycle_time: 1,
    power_use: 940000,
    power_type: 'MV',
    pollution: 0,
    inputs: [{ product_id: 'p_nitrogen', quantity: INPUT_FLOW }],
    outputs: [
      {
        product_id: 'p_pressurized_nitrogen',
        quantity: OUTPUT_FLOW,
        temperature: 319.08071529373126,
      },
    ],
  },
  r_gas_compressor_02: {
    id: 'r_gas_compressor_02',
    name: 'Hydrogen Compression',
    machine_id: 'm_gas_compressor',
    cycle_time: 1,
    power_use: 980000,
    power_type: 'MV',
    pollution: 0,
    inputs: [{ product_id: 'p_hydrogen', quantity: INPUT_FLOW }],
    outputs: [
      {
        product_id: 'p_pressurized_hydrogen',
        quantity: OUTPUT_FLOW,
        temperature: 339.96735889243257,
      },
    ],
  },
  r_gas_compressor_03: {
    id: 'r_gas_compressor_03',
    name: 'Helium Compression',
    machine_id: 'm_gas_compressor',
    cycle_time: 1,
    power_use: 1100000,
    power_type: 'MV',
    pollution: 0,
    inputs: [{ product_id: 'p_helium', quantity: INPUT_FLOW }],
    outputs: [
      {
        product_id: 'p_pressurized_helium',
        quantity: OUTPUT_FLOW,
        temperature: 507.09526059334905,
      },
    ],
  },
};

const thermalInlets = { 0: 'input_temp' };
const description =
  'Uses a 10:1 pressure ratio and 90% isentropic efficiency with gas-specific adiabatic indices. Inputs and outputs must exceed the gas temperature limit.';

function createRecipe(id: string, gasName: string): SpecialRecipe {
  const gas = gases[gasName];
  const base = compressorBases[id];
  return {
    base,
    description,
    settings: {
      input_temp: {
        type: 'number',
        label: 'Input Temperature (°C)',
        default: 18,
        min: gas.minimumTemperature,
        max: gasName === 'helium' ? 2000 : 5726.85,
      },
    },
    thermal: { inlets: thermalInlets, requirements: { 0: { min: gas.minimumTemperature } } },
    compute: ({ temperatures }, original) => {
      const result = calculateGasProcess(
        temperatures[0],
        gas,
        getHeatCapacityRatio(original.inputs[0].product_id),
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

const r_gas_compressor_01 = createRecipe('r_gas_compressor_01', 'nitrogen');
const r_gas_compressor_02 = createRecipe('r_gas_compressor_02', 'hydrogen');
const r_gas_compressor_03 = createRecipe('r_gas_compressor_03', 'helium');

export { r_gas_compressor_01, r_gas_compressor_02, r_gas_compressor_03 };
