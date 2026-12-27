import type { GameVersion } from './gameVersions';
import { getGameVersionLineage } from './gameVersions';
import type { SpecialRecipe } from '../types/specialRecipes';

type RecipeAlias = NonNullable<SpecialRecipe['compatibilityAliases']>[number];

function naturalGasAlias(
  id: string,
  name: string,
  fluid: '' | 'p_nitrogen' | 'p_pressurized_nitrogen' | 'p_machine_oil',
  item: '' | 'p_sand' | 'p_aggregate',
): RecipeAlias {
  const fluidRates = { '': 0, p_nitrogen: 20, p_pressurized_nitrogen: 2, p_machine_oil: 1 };
  return {
    id,
    name,
    defaultSettings: {
      fluid_booster: fluid,
      fluid_input_per_second: fluidRates[fluid],
      item_booster: item,
      item_input_per_second: item ? 1 : 0,
    },
  };
}

const aliasesByVersion: Partial<Record<GameVersion, Record<string, RecipeAlias[]>>> = {
  '1.0': {
    r_quarry_01: [
      {
        id: 'r_quarry_04',
        name: 'Soil/Clay Extraction w/ Water',
        defaultSettings: { use_water: 'yes', water_flow: 12 },
      },
    ],
    r_quarry_02: [
      {
        id: 'r_quarry_05',
        name: 'Sand Extraction w/ Water',
        defaultSettings: { use_water: 'yes', water_flow: 12 },
      },
    ],
    r_quarry_03: [
      {
        id: 'r_quarry_06',
        name: 'Limestone Extraction w/ Water',
        defaultSettings: { use_water: 'yes', water_flow: 12 },
      },
    ],
  },
  '1.1': {
    r_natural_gas_well_01: [
      naturalGasAlias('r_natural_gas_well_02', 'Raw Gas /w Nitrogen', 'p_nitrogen', ''),
      naturalGasAlias(
        'r_natural_gas_well_03',
        'Raw Gas /w Pressurized N2',
        'p_pressurized_nitrogen',
        '',
      ),
      naturalGasAlias('r_natural_gas_well_04', 'Raw Gas /w Machine Oil', 'p_machine_oil', ''),
      naturalGasAlias('r_natural_gas_well_05', 'Raw Gas /w Sand', '', 'p_sand'),
      naturalGasAlias('r_natural_gas_well_06', 'Raw Gas /w Aggregate', '', 'p_aggregate'),
      naturalGasAlias('r_natural_gas_well_07', 'Raw Gas /w N2 + Sand', 'p_nitrogen', 'p_sand'),
      naturalGasAlias(
        'r_natural_gas_well_08',
        'Raw Gas /w Pressurized N2 + Sand',
        'p_pressurized_nitrogen',
        'p_sand',
      ),
      naturalGasAlias(
        'r_natural_gas_well_09',
        'Raw Gas /w Machine Oil + Sand',
        'p_machine_oil',
        'p_sand',
      ),
      naturalGasAlias(
        'r_natural_gas_well_10',
        'Raw Gas /w N2 + Aggregate',
        'p_nitrogen',
        'p_aggregate',
      ),
      naturalGasAlias(
        'r_natural_gas_well_11',
        'Raw Gas /w Pressurized N2 + Aggregate',
        'p_pressurized_nitrogen',
        'p_aggregate',
      ),
      naturalGasAlias(
        'r_natural_gas_well_12',
        'Raw Gas /w Machine Oil + Aggregate',
        'p_machine_oil',
        'p_aggregate',
      ),
    ],
  },
};

export function getRecipeCompatibilityAliases(id: string, version: GameVersion): RecipeAlias[] {
  const lineage = getGameVersionLineage(version);
  for (const layer of lineage.reverse()) {
    const aliases = aliasesByVersion[layer]?.[id];
    if (aliases) return aliases;
  }
  return [];
}
