import products from './products.json';
import type { GameDifficulty } from '../../../types/globalSettings';
import type { ProfitMultiplier, VersionManifest } from '../../versionManifest';

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

export const V10_PROFIT_MULTIPLIERS: Record<GameDifficulty, ProfitMultiplier> = {
  normal: (pollution) => clamp((-5 * pollution) / 29, -2800 / 29, 200 / 29),
  hard: (pollution) => clamp((-77 * pollution) / 290, -2800 / 29, 200 / 29),
  impossible: (pollution) => clamp(-(pollution * pollution) / 290, -2800 / 29, 0),
  impossible2: (pollution) => clamp(-pollution / 2, -2850 / 29, 200 / 29),
  sandbox: (pollution) => clamp((-5 * pollution) / 29, -2800 / 29, 200 / 29),
  sandbox_plus: (pollution) => clamp((-5 * pollution) / 29, -2800 / 29, 200 / 29),
};

const productIds = (products as { upserts: { id: string }[] }).upserts.map(({ id }) => id);

export const manifest: VersionManifest = {
  id: '1.0',
  label: 'V1.0',
  parent: null,
  deletedSpecialRecipeIds: [],
  taxonomy: {
    categories: {
      added: {
        Extractor: ['Fluid Extractor', 'Item Extractor'],
        Factory: [
          'Assembler',
          'Furnace',
          'Misc',
          'Molder',
          'Plant',
          'Processor',
          'Refinery',
          'Separator',
        ],
        Logic: ['Logic Gate', 'Logic Input', 'Logic Output', 'Miscellaneous'],
        Miscellaneous: ['Decoration', 'Depot', 'Pipes', 'Other', 'Research'],
        Modular: ['Modular Diesel Engine', 'Modular Turbine', 'Tree Farm'],
        Power: [
          'Battery',
          'Large Power Plant',
          'Misc',
          'Non-Renewable',
          'Power Rate Calculator',
          'Renewable',
          'Transfer Pole',
        ],
        'Storage Silo': ['Fluid Silo', 'Item Silo'],
      },
      deleted: [],
      changed: {},
    },
    difficulties: {
      added: {
        normal: 'Normal',
        hard: 'Hard',
        impossible: 'Impossible',
        impossible2: 'Impossible²',
        sandbox: 'Sandbox',
        sandbox_plus: 'Sandbox+',
      },
      deleted: [],
      changed: {},
    },
  },
  difficultyRules: {
    normal: {
      research: {
        alwaysUnlockedResearchIds: {
          added: [
            's_production_production',
            's_production_coal_extracting',
            's_production_research_station_1',
            's_energy_energy',
            's_energy_renewables',
            's_energy_hand_crank',
            's_energy_solar_panel_1',
            's_energy_low_capacity_infrastructure',
            's_energy_lv_pole',
            's_utility_utility',
            's_utility_transportation',
            's_utility_truck_depot',
            's_utility_pipes',
          ],
        },
      },
      worldSettings: { defaultsOnSelect: { oreNodesEnabled: false } },
    },
    hard: {
      research: {
        blockedResearchSeeds: {
          added: [
            's_energy_hand_crank',
            's_energy_wind_turbine_1',
            's_energy_geothermal_plant',
            's_energy_solar_panel_2',
          ],
        },
        alwaysUnlockedResearchIds: {
          added: [
            's_production_production',
            's_production_coal_extracting',
            's_production_research_station_1',
            's_energy_energy',
            's_energy_renewables',
            's_energy_solar_panel_1',
            's_energy_low_capacity_infrastructure',
            's_energy_lv_pole',
            's_utility_utility',
            's_utility_transportation',
            's_utility_truck_depot',
            's_utility_pipes',
          ],
        },
      },
      worldSettings: { defaultsOnSelect: { oreNodesEnabled: false } },
    },
    impossible: {
      research: {
        blockedResearchSeeds: {
          added: [
            's_production_advanced_copper_extraction',
            's_production_advanced_coal_extraction',
            's_energy_hand_crank',
            's_energy_wind_turbine_1',
            's_energy_geothermal_plant',
            's_energy_lv_pole',
            's_energy_energy_storage',
            's_energy_solar_panel_2',
            's_utility_scrubber',
            's_utility_gold_item_storage_silo',
            's_utility_gold_fluid_storage_silo',
          ],
        },
        alwaysUnlockedResearchIds: {
          added: [
            's_production_production',
            's_production_coal_extracting',
            's_production_research_station_1',
            's_energy_energy',
            's_energy_renewables',
            's_energy_solar_panel_1',
            's_energy_low_capacity_infrastructure',
            's_utility_utility',
            's_utility_transportation',
            's_utility_truck_depot',
            's_utility_pipes',
          ],
        },
      },
      worldSettings: {
        defaultsOnSelect: { oreNodesEnabled: false },
        minimumGlobalPollution: 0,
      },
    },
    impossible2: {
      research: {
        blockedResearchSeeds: {
          added: [
            's_production_advanced_copper_extraction',
            's_production_advanced_coal_extraction',
            's_energy_hand_crank',
            's_energy_wind_turbine_1',
            's_energy_geothermal_plant',
            's_energy_lv_pole',
            's_energy_energy_storage',
            's_energy_solar_panel_2',
            's_utility_scrubber',
            's_utility_gold_item_storage_silo',
            's_utility_gold_fluid_storage_silo',
          ],
        },
        alwaysUnlockedResearchIds: {
          added: [
            's_production_production',
            's_production_coal_extracting',
            's_production_research_station_1',
            's_energy_energy',
            's_energy_renewables',
            's_energy_solar_panel_1',
            's_energy_low_capacity_infrastructure',
            's_utility_utility',
            's_utility_transportation',
            's_utility_truck_depot',
            's_utility_pipes',
          ],
        },
      },
      worldSettings: {
        defaultsOnSelect: { oreNodesEnabled: true },
        forced: { oreNodesEnabled: true },
        minimumGlobalPollution: 0,
      },
    },
    sandbox: {
      research: { unlockAllResearch: true },
      worldSettings: { defaultsOnSelect: { oreNodesEnabled: false } },
    },
    sandbox_plus: {
      research: { unlockAllResearch: true },
      worldSettings: { defaultsOnSelect: { oreNodesEnabled: false } },
      machineAccess: { allMachinesAvailable: true, forceVariantsAndLimited: true },
    },
  },
  productIcons: {
    added: [],
    changed: {},
    deleted: [],
    cameWithProduct: productIds,
    aliases: {
      p_2x_microchip: 'p_logic_plate',
      p_4x_microchip: 'p_logic_plate',
      p_8x_microchip: 'p_logic_plate',
      p_16x_microchip: 'p_logic_plate',
      p_32x_microchip: 'p_logic_plate',
      p_64x_microchip: 'p_logic_plate',
      p_2x64x_microchip: 'p_logic_plate',
      p_3x64x_microchip: 'p_logic_plate',
      p_4x64x_microchip: 'p_logic_plate',
      p_5x64x_microchip: 'p_logic_plate',
      p_6x64x_microchip: 'p_logic_plate',
      p_7x64x_microchip: 'p_logic_plate',
      p_8x64x_microchip: 'p_logic_plate',
      any_fluid: 'p_logic_plate',
      any_item: 'p_logic_plate',
      p_microchip_scrap: 'p_logic_plate',
    },
  },
  profitMultipliers: V10_PROFIT_MULTIPLIERS,
};
