import type { SpecialRecipe } from '../../../../types/specialRecipes';

const r_footstep_power_generator_01Base: SpecialRecipe['base'] = {
  id: 'r_footstep_power_generator_01',
  name: 'Footstep Power',
  machine_id: 'm_footstep_power_generator',
  cycle_time: 1,
  power_use: -4.1,
  power_type: 'MV',
  pollution: 0,
  inputs: [],
  outputs: [],
};

const settingDefinitions = {
  steps_per_second: {
    type: 'number' as const,
    label: 'Steps per Second',
    default: 2,
    min: 0,
    step: 0.1,
  },
  power_per_step: {
    type: 'number' as const,
    label: 'Power per Step',
    default: 2.05,
    min: 1.4,
    max: 2.7,
    step: 0.01,
  },
};

const r_footstep_power_generator_01: SpecialRecipe = {
  base: r_footstep_power_generator_01Base,

  settings: settingDefinitions,
  compute: (context) => {
    const settings = context.settings;
    const stepsPerSecond = (settings.steps_per_second as number) ?? 2;
    const powerPerStep = (settings.power_per_step as number) ?? 2.05;

    const recipe = {
      power_use: -(stepsPerSecond * powerPerStep),
    };

    return recipe;
  },
};

export { r_footstep_power_generator_01 };
