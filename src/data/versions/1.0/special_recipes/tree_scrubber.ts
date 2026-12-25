import type { SpecialRecipe } from '../../../../types/specialRecipes';

// These formulas are only assumptions, inform me if they are wrong - Pollywrath
const MAX_POSITIVE_POLLUTION_REDUCTION = 6.6;
const CURVE_STEEPNESS = 0.55;
const TAIL_SCALE = 10;
const ZERO_POLLUTION_REDUCTION = 3.88;

const sinh = (value: number): number => (Math.exp(value) - Math.exp(-value)) / 2;

const asinh = (value: number): number => {
  if (value === 0) return 0;
  return Math.sign(value) * Math.log(Math.abs(value) + Math.sqrt(value * value + 1));
};

const ZERO_ANCHOR_LOGIT = Math.log(
  ZERO_POLLUTION_REDUCTION / (MAX_POSITIVE_POLLUTION_REDUCTION - ZERO_POLLUTION_REDUCTION),
);

const CENTER_OFFSET = -TAIL_SCALE * sinh(ZERO_ANCHOR_LOGIT / CURVE_STEEPNESS);

const calculatePollution = (globalPollution: number): number => {
  const normalizedPollution = (globalPollution - CENTER_OFFSET) / TAIL_SCALE;
  const shapedPollution = asinh(normalizedPollution);

  return -MAX_POSITIVE_POLLUTION_REDUCTION / (1 + Math.exp(-CURVE_STEEPNESS * shapedPollution));
};

const r_tree_scrubber_01Base: SpecialRecipe['base'] = {
  id: 'r_tree_scrubber_01',
  name: 'Pollution Scrubbing',
  machine_id: 'm_tree_scrubber',
  cycle_time: 1,
  power_use: 0,
  power_type: 'MV',
  pollution: -4.429198845517922,
  inputs: [
    {
      product_id: 'p_water',
      quantity: 18,
      port_ids: ['m_tree_scrubber_port_1'],
    },
  ],
  outputs: [
    {
      product_id: 'p_residue',
      quantity: 6,
      temperature: 18,
      port_ids: ['m_tree_scrubber_port_2'],
    },
  ],
};

const r_tree_scrubber_01: SpecialRecipe = {
  base: r_tree_scrubber_01Base,

  settings: {},
  compute: (context) => {
    const globalSettings = context.helpers.globalSettings;
    const globalPollution = (globalSettings?.global_pollution as number) ?? 0;
    const pollution = calculatePollution(globalPollution);
    const residueQuantity = globalPollution <= -1500 ? 0 : 6;

    const recipe = {
      pollution,

      outputs: [
        {
          product_id: 'p_residue',
          quantity: residueQuantity,
          temperature: 18,
          port_ids: ['m_tree_scrubber_port_2'],
        },
      ],
    };

    return recipe;
  },
};

export { r_tree_scrubber_01 };
