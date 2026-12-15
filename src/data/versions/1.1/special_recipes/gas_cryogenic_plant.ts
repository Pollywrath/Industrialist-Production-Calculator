import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';

const AUTOCOMPLETE_STRICT_BOUNDARY_EPSILON = 2e-6;

interface CryogenicPlantRecipeDefinition {
  id: string;
  name: string;
  inputProductId: string;
  maximumInputTemperature: number;
  minimumInputTemperatureExclusive?: number;
  powerUse: number;
  outputs: { productId: string; quantity: number }[];
}

const recipes: CryogenicPlantRecipeDefinition[] = [
  {
    id: 'r_gas_cryogenic_plant_01',
    name: '-45C Water-Free Gas',
    inputProductId: 'p_water-free_gas',
    maximumInputTemperature: -45,
    minimumInputTemperatureExclusive: -95,
    powerUse: 55000,
    outputs: [
      { productId: 'p_methane', quantity: 15 },
      { productId: 'p_nitrogen', quantity: 1 },
      { productId: 'p_tail_gas', quantity: 44 },
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_02',
    name: '-95C Water-Free Gas',
    inputProductId: 'p_water-free_gas',
    maximumInputTemperature: -95,
    minimumInputTemperatureExclusive: -160,
    powerUse: 55000,
    outputs: [
      { productId: 'p_methane', quantity: 55 },
      { productId: 'p_ngl', quantity: 12 },
      { productId: 'p_tail_gas', quantity: 20 },
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_03',
    name: '-160C Water-Free Gas',
    inputProductId: 'p_water-free_gas',
    maximumInputTemperature: -160,
    powerUse: 55000,
    outputs: [
      { productId: 'p_lng', quantity: 3 },
      { productId: 'p_residue', quantity: 10 },
      { productId: 'p_tail_gas', quantity: 35 },
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_04',
    name: '-115C Tail Gas',
    inputProductId: 'p_tail_gas',
    maximumInputTemperature: -115,
    minimumInputTemperatureExclusive: -145,
    powerUse: 65000,
    outputs: [
      { productId: 'p_methane', quantity: 50 },
      { productId: 'p_ngl', quantity: 10 },
      { productId: 'p_residue', quantity: 5 },
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_05',
    name: '-145C Tail Gas',
    inputProductId: 'p_tail_gas',
    maximumInputTemperature: -145,
    powerUse: 65000,
    outputs: [
      { productId: 'p_methane', quantity: 50 },
      { productId: 'p_ngl', quantity: 10 },
      { productId: 'p_nitrogen', quantity: 5 },
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_06',
    name: '-162C Methane',
    inputProductId: 'p_methane',
    maximumInputTemperature: -162,
    minimumInputTemperatureExclusive: -185,
    powerUse: 75000,
    outputs: [
      { productId: 'p_lng', quantity: 7 },
      { productId: 'p_nitrogen', quantity: 1 },
      { productId: 'p_helium', quantity: 0.2 },
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_07',
    name: '-185C Methane',
    inputProductId: 'p_methane',
    maximumInputTemperature: -185,
    powerUse: 75000,
    outputs: [
      { productId: 'p_lng', quantity: 7.5 },
      { productId: 'p_helium', quantity: 0.4 },
    ],
  },
];

export const gas_cryogenic_plant_recipes: SpecialRecipe[] = recipes.map((definition) => ({
  id: definition.id,
  name: definition.name,
  machine_id: 'm_gas_cryogenic_plant',
  settings: {
    input_temperature: {
      type: 'number',
      label: 'Input Temperature (°C)',
      default: definition.maximumInputTemperature,
      min: -273.15,
    },
  },
  inputTemperatureSettings: { 0: 'input_temperature' },
  getAutocompleteInputTemperatureRange: (_settings, inputIndex, productId) => {
    if (inputIndex !== 0 || productId !== definition.inputProductId) return null;

    return {
      ...(definition.minimumInputTemperatureExclusive === undefined
        ? {}
        : {
            min: definition.minimumInputTemperatureExclusive + AUTOCOMPLETE_STRICT_BOUNDARY_EPSILON,
          }),
      max: definition.maximumInputTemperature,
    };
  },
  compute: (settings) => {
    const inputTemperature =
      (settings.input_temperature as number) ?? definition.maximumInputTemperature;
    const canProcess =
      Number.isFinite(inputTemperature) &&
      inputTemperature <= definition.maximumInputTemperature &&
      (definition.minimumInputTemperatureExclusive === undefined ||
        inputTemperature > definition.minimumInputTemperatureExclusive);

    const recipe: Recipe = {
      id: definition.id,
      name: definition.name,
      machine_id: 'm_gas_cryogenic_plant',
      cycle_time: 1,
      power_use: definition.powerUse,
      power_type: 'MV',
      pollution: 0,
      inputs: [{ product_id: definition.inputProductId, quantity: 100 }],
      outputs: definition.outputs.map(({ productId, quantity }) => ({
        product_id: productId,
        quantity: canProcess ? quantity : 0,
        temperature: 18,
      })),
    };

    return recipe;
  },
}));
