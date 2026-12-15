import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';

const MINIMUM_INPUT_TEMPERATURE = 550;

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
  settings: settingDefinitions,
  inputTemperatureSettings: { 0: 'input_temperature' },
  getAutocompleteInputTemperatureRange: (_settings, inputIndex, productId) =>
    inputIndex === 0 && productId === 'p_crude_oil' ? { min: MINIMUM_INPUT_TEMPERATURE } : null,
  compute: (settings) => {
    const inputTemperature = (settings.input_temperature as number) ?? 600;
    const canSeparate = inputTemperature >= MINIMUM_INPUT_TEMPERATURE;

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
          quantity: canSeparate ? 0.675 : 0,
          temperature: 18,
          port_ids: ['m_crude_oil_separator_port_3'],
        },
        {
          product_id: 'p_gasoline',
          quantity: canSeparate ? 0.3 : 0,
          temperature: 18,
          port_ids: ['m_crude_oil_separator_port_5', 'm_crude_oil_separator_port_4'],
        },
        {
          product_id: 'p_residue',
          quantity: canSeparate ? 0.3 : 0,
          temperature: 18,
          port_ids: ['m_crude_oil_separator_port_7', 'm_crude_oil_separator_port_8'],
        },
      ],
    };

    return recipe;
  },
};
