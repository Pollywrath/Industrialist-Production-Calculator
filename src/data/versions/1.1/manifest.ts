import { V10_PROFIT_MULTIPLIERS } from '../1.0/manifest';
import type { VersionManifest } from '../../versionManifest';

export const manifest: VersionManifest = {
  id: '1.1',
  label: 'V1.1',
  parent: '1.0',
  deletedSpecialRecipeIds: [],
  structuralRecipeChanges: [
    'r_coal_power_plant_01',
    'r_festive_coal_power_plant_01',
    'r_modular_turbine_01',
    'r_heat_exchanger_01',
    'r_heat_exchanger_02',
    'r_vertical_heat_exchanger_01',
    'r_vertical_heat_exchanger_02',
  ],
  taxonomy: {
    categories: {
      added: {},
      deleted: [],
      changed: {
        Modular: { subcategoriesAdded: ['Gas Turbine'] },
      },
    },
    difficulties: { added: {}, deleted: [], changed: {} },
  },
  difficultyRules: {},
  productIcons: {
    added: [],
    changed: {},
    deleted: ['p_refined_gas'],
    cameWithProduct: [
      'p_lng',
      'p_helium',
      'p_methane',
      'p_ngl',
      'p_pressurized_helium',
      'p_pressurized_hydrogen',
      'p_pressurized_nitrogen',
      'p_tail_gas',
    ],
    aliases: {},
  },
  profitMultipliers: V10_PROFIT_MULTIPLIERS,
};
