import type { SpecialRecipe } from '../../../../types/specialRecipes';

const MV_POWER_OUTPUT = 30000000000;
const HV_POWER_OUTPUT = 3141600000000;

const r_dev_solar_panel_01Base: SpecialRecipe['base'] = {
  id: 'r_dev_solar_panel_01',
  name: 'Massive Power Generation',
  machine_id: 'm_dev_solar_panel',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  powerEffects: [
    {
      power_type: 'MV',
      power_use: -30000000000,
      label: 'MV Output',
    },
    {
      power_type: 'HV',
      power_use: -3141600000000,
      label: 'HV Output',
    },
  ],
  pollution: 0,
  inputs: [],
  outputs: [],
};

const r_dev_solar_panel_01: SpecialRecipe = {
  base: r_dev_solar_panel_01Base,

  settings: {},
  compute: () => {
    const recipe = {
      powerEffects: [
        {
          power_type: 'MV' as const,
          power_use: -MV_POWER_OUTPUT,
          label: 'MV Output',
        },
        {
          power_type: 'HV' as const,
          power_use: -HV_POWER_OUTPUT,
          label: 'HV Output',
        },
      ],
    };

    return recipe;
  },
};

export { r_dev_solar_panel_01 };
