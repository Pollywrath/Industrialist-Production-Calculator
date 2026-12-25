import type { SpecialRecipe } from '../../../../types/specialRecipes';

const MAMYFLUX_PER_BOLT = 60000000;
const SECONDS_PER_HOUR = 3600;

const r_lightning_rod_01Base: SpecialRecipe['base'] = {
  id: 'r_lightning_rod_01',
  name: 'Lightning Power (1/hr)',
  machine_id: 'm_lightning_rod',
  cycle_time: 1,
  power_use: -16666.666666666668,
  power_type: 'HV',
  pollution: 0,
  inputs: [],
  outputs: [],
};

const settingDefinitions = {
  bolts_per_hour: {
    type: 'number' as const,
    label: 'Bolts per Hour',
    default: 1,
    min: 0,
    step: 0.1,
  },
};

const r_lightning_rod_01: SpecialRecipe = {
  base: r_lightning_rod_01Base,

  settings: settingDefinitions,
  compute: (context) => {
    const settings = context.settings;
    const boltsPerHour = (settings.bolts_per_hour as number) ?? 1;
    const averagePower = (MAMYFLUX_PER_BOLT * boltsPerHour) / SECONDS_PER_HOUR;

    const recipe = {
      name: `Lightning Power (${boltsPerHour}/hr)`,

      power_use: -averagePower,
    };

    return recipe;
  },
};

export { r_lightning_rod_01 };
