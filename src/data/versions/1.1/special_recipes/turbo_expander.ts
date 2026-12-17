import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { getProduct } from '../../../lookup';
import {
  calculateGasExpansion,
  GAS_MAXIMUM_TEMPERATURE_C,
  GAS_MINIMUM_TEMPERATURE_C,
  gasThermodynamicProperties,
  type GasProcessCalibration,
  type GasThermodynamicProperties,
} from '../../../../utils/gasThermodynamics';

const inputTemperatureSettings = {
  0: 'input_temp',
};

const description =
  'Uses variable heat capacity and isentropic expansion calibrated to the existing 18°C recipe output. Power generation scales with inlet temperature, volumetric flow and SHC. Assumes a 10:1 pressure ratio inferred from the recipe quantities.';

interface TurboExpanderConfiguration {
  id: string;
  name: string;
  inputProductId: string;
  outputProductId: string;
  inputTemperatureMax: number;
  thermodynamicProperties: GasThermodynamicProperties;
  calibration: GasProcessCalibration;
}

const nitrogenConfiguration: TurboExpanderConfiguration = {
  id: 'r_turbo_expander_01',
  name: 'Nitrogen Expansion',
  inputProductId: 'p_pressurized_nitrogen',
  outputProductId: 'p_nitrogen',
  inputTemperatureMax: GAS_MAXIMUM_TEMPERATURE_C,
  thermodynamicProperties: gasThermodynamicProperties.nitrogen,
  calibration: {
    referenceInputTemperatureC: 18,
    inputQuantity: 12,
    outputQuantity: 120,
    baselinePower: 1410000,
    referenceShc: 1040,
    baselineOutputTemperature: -101.2942,
    minimumOutputTemperature: -195,
  },
};

const hydrogenConfiguration: TurboExpanderConfiguration = {
  id: 'r_turbo_expander_02',
  name: 'Hydrogen Expansion',
  inputProductId: 'p_pressurized_hydrogen',
  outputProductId: 'p_hydrogen',
  inputTemperatureMax: GAS_MAXIMUM_TEMPERATURE_C,
  thermodynamicProperties: gasThermodynamicProperties.hydrogen,
  calibration: {
    referenceInputTemperatureC: 18,
    inputQuantity: 12,
    outputQuantity: 120,
    baselinePower: 1140000,
    referenceShc: 1021.7,
    baselineOutputTemperature: -86.74995912354682,
    minimumOutputTemperature: -250,
  },
};

const heliumConfiguration: TurboExpanderConfiguration = {
  id: 'r_turbo_expander_03',
  name: 'Helium Expansion',
  inputProductId: 'p_pressurized_helium',
  outputProductId: 'p_helium',
  inputTemperatureMax: GAS_MAXIMUM_TEMPERATURE_C,
  thermodynamicProperties: gasThermodynamicProperties.helium,
  calibration: {
    referenceInputTemperatureC: 18,
    inputQuantity: 12,
    outputQuantity: 120,
    baselinePower: 1170000,
    referenceShc: 741.4,
    baselineOutputTemperature: -130.7108594048445,
    minimumOutputTemperature: -268,
  },
};

function getProductShc(productId: string): number {
  const shc = getProduct(productId, '1.1')?.shc;
  if (shc === undefined || !Number.isFinite(shc) || shc <= 0) {
    throw new Error(`Missing valid v1.1 heat capacity for gas product "${productId}".`);
  }
  return shc;
}

function createTurboExpanderRecipe(configuration: TurboExpanderConfiguration): SpecialRecipe {
  return {
    id: configuration.id,
    name: configuration.name,
    machine_id: 'm_turbo_expander',
    description,
    settings: {
      input_temp: {
        type: 'number',
        label: 'Input Temperature (°C)',
        default: 18,
        min: GAS_MINIMUM_TEMPERATURE_C,
        max: configuration.inputTemperatureMax,
      },
    },
    inputTemperatureSettings,
    compute: (settings) => {
      const inputTemperature = (settings.input_temp as number) ?? 18;
      const { outputTemperature, powerUse } = calculateGasExpansion(
        configuration.thermodynamicProperties,
        configuration.calibration,
        inputTemperature,
        getProductShc(configuration.inputProductId),
      );

      const recipe: Recipe = {
        id: configuration.id,
        name: configuration.name,
        machine_id: 'm_turbo_expander',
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

export const turbo_expander_01 = createTurboExpanderRecipe(nitrogenConfiguration);
export const turbo_expander_02 = createTurboExpanderRecipe(hydrogenConfiguration);
export const turbo_expander_03 = createTurboExpanderRecipe(heliumConfiguration);
