import type { SpecialRecipe } from '../../../../types/specialRecipes';

const ZERO_POLLUTION_FLUIDS = [
  'p_water',
  'p_filtered_water',
  'p_distilled_water',
  'p_steam',
  'p_high_pressure_steam',
  'p_low_pressure_steam',
];

const calculatePollution = (fluidId: string, rate: number): number => {
  if (fluidId === 'any_fluid' || ZERO_POLLUTION_FLUIDS.includes(fluidId)) return 0;
  if (fluidId === 'p_residue') return 8.64 * rate;
  return 0.0216 * rate;
};

const r_liquid_burner_01Base: SpecialRecipe['base'] = {
  id: 'r_liquid_burner_01',
  name: 'Burn Fluid',
  machine_id: 'm_liquid_burner',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'any_fluid',
      quantity: 120,
      port_ids: [
        'm_liquid_burner_port_8',
        'm_liquid_burner_port_7',
        'm_liquid_burner_port_6',
        'm_liquid_burner_port_5',
        'm_liquid_burner_port_4',
        'm_liquid_burner_port_3',
        'm_liquid_burner_port_1',
        'm_liquid_burner_port_2',
      ],
    },
  ],
  outputs: [],
};

const r_liquid_burner_01: SpecialRecipe = {
  base: r_liquid_burner_01Base,

  isSellTrash: true,
  autocompleteDisposalPriority: 'secondary',
  settings: {},
  compute: (context) => {
    const helpers = context.helpers;
    let resolvedFluid = 'any_fluid';
    if (helpers?.hasConnection('input', 0)) {
      resolvedFluid = helpers.resolveProduct('input', 0) || 'any_fluid';
    }

    const pollution = calculatePollution(resolvedFluid, 120);

    const recipe = {
      pollution,
      inputs: [
        {
          product_id: resolvedFluid,
          quantity: 120,
          port_ids: [
            'm_liquid_burner_port_8',
            'm_liquid_burner_port_7',
            'm_liquid_burner_port_6',
            'm_liquid_burner_port_5',
            'm_liquid_burner_port_4',
            'm_liquid_burner_port_3',
            'm_liquid_burner_port_1',
            'm_liquid_burner_port_2',
          ],
        },
      ],
    };

    return recipe;
  },
};

export { r_liquid_burner_01 };
