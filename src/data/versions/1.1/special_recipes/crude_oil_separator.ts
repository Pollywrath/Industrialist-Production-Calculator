import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';

interface CrudeOilSeparatorOutput {
  crudeDieselFlow: number;
  gasolineFlow: number;
  residueFlow: number;
  crudeDieselPercent: number;
  gasolinePercent: number;
  residuePercent: number;
}

const INPUT_FLOW = 1.5;

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function calculateCrudeOilSeparator(temperature: number): CrudeOilSeparatorOutput {
  const gasolineYield = round(
    Math.min(
      0.25,
      Math.max(0.02, 0.02 + 0.23 * (Math.max(0, temperature) / 950) ** 0.58),
    ),
    2,
  );
  const gasolineFlow = INPUT_FLOW * gasolineYield;
  const crudeDieselFlow = gasolineFlow * 2.25;
  const residueFlow = 0.09 / gasolineFlow;

  return {
    crudeDieselFlow,
    gasolineFlow,
    residueFlow,
    crudeDieselPercent: (crudeDieselFlow / INPUT_FLOW) * 100,
    gasolinePercent: (gasolineFlow / INPUT_FLOW) * 100,
    residuePercent: (residueFlow / INPUT_FLOW) * 100,
  };
}

const settingDefinitions = {
  input_temperature: {
    type: 'number' as const,
    label: 'Crude Oil Temperature (°C)',
    default: 600,
    min: -273.15,
  },
};

export const crude_oil_separator_01: SpecialRecipe = {
  id: 'r_crude_oil_separator_01',
  name: 'Hot Crude Oil Separation',
  machine_id: 'm_crude_oil_separator',
  description:
    'Output rates vary with crude oil temperature, which determines gasoline yield and the resulting crude diesel and residue flows. Credits to sulf for collecting the data.',
  settings: settingDefinitions,
  inputTemperatureSettings: { 0: 'input_temperature' },
  compute: (settings) => {
    const inputTemperature = (settings.input_temperature as number) ?? 600;
    const output = calculateCrudeOilSeparator(inputTemperature);

    const recipe: Recipe = {
      id: 'r_crude_oil_separator_01',
      name: 'Hot Crude Oil Separation',
      machine_id: 'm_crude_oil_separator',
      cycle_time: 1,
      power_use: 2200,
      power_type: 'MV',
      pollution: 0.432,
      inputs: [
        {
          product_id: 'p_crude_oil',
          quantity: 1.5,
          port_ids: ['m_crude_oil_separator_port_2'],
        },
      ],
      outputs: [
        {
          product_id: 'p_crude_diesel',
          quantity: output.crudeDieselFlow,
          temperature: 18,
          port_ids: ['m_crude_oil_separator_port_3'],
        },
        {
          product_id: 'p_gasoline',
          quantity: output.gasolineFlow,
          temperature: 18,
          port_ids: ['m_crude_oil_separator_port_5', 'm_crude_oil_separator_port_4'],
        },
        {
          product_id: 'p_residue',
          quantity: output.residueFlow,
          temperature: 18,
          port_ids: ['m_crude_oil_separator_port_7', 'm_crude_oil_separator_port_8'],
        },
      ],
    };

    return recipe;
  },
};
