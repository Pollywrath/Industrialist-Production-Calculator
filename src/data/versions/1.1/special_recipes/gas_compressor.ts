import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { getProduct } from '../../../lookup';
import {
  calculateGasCompression,
  GAS_MAXIMUM_TEMPERATURE_C,
  gasThermodynamicProperties,
  type GasProcessCalibration,
  type GasThermodynamicProperties,
} from '../../../../utils/gasThermodynamics';

const inputTemperatureSettings = {
  0: 'input_temp',
};

const description =
  'Uses variable heat capacity and isentropic compression calibrated to the existing 18°C recipe output. Power scales with inlet temperature, volumetric flow and SHC. Assumes a 10:1 pressure ratio inferred from the recipe quantities.';

interface GasCompressorConfiguration {
  id: string;
  name: string;
  inputProductId: string;
  outputProductId: string;
  inputTemperatureMin: number;
  inputTemperatureMax: number;
  thermodynamicProperties: GasThermodynamicProperties;
  calibration: GasProcessCalibration;
}

const nitrogenConfiguration: GasCompressorConfiguration = {
  id: 'r_gas_compressor_01',
  name: 'Nitrogen Compression',
  inputProductId: 'p_nitrogen',
  outputProductId: 'p_pressurized_nitrogen',
  inputTemperatureMin: -195,
  inputTemperatureMax: GAS_MAXIMUM_TEMPERATURE_C,
  thermodynamicProperties: gasThermodynamicProperties.nitrogen,
  calibration: {
    referenceInputTemperatureC: 18,
    inputQuantity: 30,
    outputQuantity: 3,
    baselinePower: 940000,
    referenceShc: 104,
    baselineOutputTemperature: 318.47,
  },
};

const hydrogenConfiguration: GasCompressorConfiguration = {
  id: 'r_gas_compressor_02',
  name: 'Hydrogen Compression',
  inputProductId: 'p_hydrogen',
  outputProductId: 'p_pressurized_hydrogen',
  inputTemperatureMin: -250,
  inputTemperatureMax: GAS_MAXIMUM_TEMPERATURE_C,
  thermodynamicProperties: gasThermodynamicProperties.hydrogen,
  calibration: {
    referenceInputTemperatureC: 18,
    inputQuantity: 30,
    outputQuantity: 3,
    baselinePower: 980000,
    referenceShc: 102.17,
    baselineOutputTemperature: 340.02,
  },
};

const heliumConfiguration: GasCompressorConfiguration = {
  id: 'r_gas_compressor_03',
  name: 'Helium Compression',
  inputProductId: 'p_helium',
  outputProductId: 'p_pressurized_helium',
  inputTemperatureMin: -268,
  inputTemperatureMax: 2000,
  thermodynamicProperties: gasThermodynamicProperties.helium,
  calibration: {
    referenceInputTemperatureC: 18,
    inputQuantity: 30,
    outputQuantity: 3,
    baselinePower: 1100000,
    referenceShc: 74.14,
    baselineOutputTemperature: 506.33,
  },
};

function getProductShc(productId: string): number {
  const shc = getProduct(productId, '1.1')?.shc;
  if (shc === undefined || !Number.isFinite(shc) || shc <= 0) {
    throw new Error(`Missing valid v1.1 heat capacity for gas product "${productId}".`);
  }
  return shc;
}

function createGasCompressorRecipe(configuration: GasCompressorConfiguration): SpecialRecipe {
  return {
    id: configuration.id,
    name: configuration.name,
    machine_id: 'm_gas_compressor',
    description,
    settings: {
      input_temp: {
        type: 'number',
        label: 'Input Temperature (°C)',
        default: 18,
        min: configuration.inputTemperatureMin,
        max: configuration.inputTemperatureMax,
      },
    },
    inputTemperatureSettings,
    compute: (settings) => {
      const inputTemperature = (settings.input_temp as number) ?? 18;
      const { outputTemperature, powerUse } = calculateGasCompression(
        configuration.thermodynamicProperties,
        configuration.calibration,
        inputTemperature,
        getProductShc(configuration.inputProductId),
      );

      const recipe: Recipe = {
        id: configuration.id,
        name: configuration.name,
        machine_id: 'm_gas_compressor',
        cycle_time: 1,
        power_use: powerUse,
        power_type: 'MV',
        pollution: 0,
        inputs: [
          {
            product_id: configuration.inputProductId,
            quantity: configuration.calibration.inputQuantity,
          },
        ],
        outputs: [
          {
            product_id: configuration.outputProductId,
            quantity: configuration.calibration.outputQuantity,
            temperature: outputTemperature,
          },
        ],
      };

      return recipe;
    },
  };
}

export const gas_compressor_01 = createGasCompressorRecipe(nitrogenConfiguration);
export const gas_compressor_02 = createGasCompressorRecipe(hydrogenConfiguration);
export const gas_compressor_03 = createGasCompressorRecipe(heliumConfiguration);
