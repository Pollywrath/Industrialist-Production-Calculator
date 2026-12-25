import type { SpecialRecipe } from '../../../../types/specialRecipes';

const r_hand_crank_mk2_01Base: SpecialRecipe['base'] = {
  id: 'r_hand_crank_mk2_01',
  name: 'Manual Power Generation (1 Crankers)',
  machine_id: 'm_hand_crank_mk2',
  cycle_time: 1,
  power_use: -135810,
  power_type: 'MV',
  pollution: 0,
  inputs: [],
  outputs: [],
};

const settingDefinitions = {
  crankers: {
    type: 'number' as const,
    label: 'Crankers',
    default: 1,
    min: 1,
    max: 4,
    step: 1,
  },
};

const r_hand_crank_mk2_01: SpecialRecipe = {
  base: r_hand_crank_mk2_01Base,

  settings: settingDefinitions,
  compute: (context) => {
    const settings = context.settings;
    const crankers = (settings.crankers as number) ?? 1;
    const powerUse = -135810 * crankers;

    const recipe = {
      name: `Manual Power Generation (${crankers} Crankers)`,

      power_use: powerUse,
    };

    return recipe;
  },
};

export { r_hand_crank_mk2_01 };
