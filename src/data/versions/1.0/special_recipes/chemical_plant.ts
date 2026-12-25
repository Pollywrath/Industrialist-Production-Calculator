import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { clamp } from '../../../../utils/precision';

function computeChemicalPlantMultipliers(speedFactor: number, efficiencyFactor: number) {
  const clampedSpeed = clamp(speedFactor, 50, 200);
  const clampedEfficiency = clamp(efficiencyFactor, 80, 120);

  const speedDiff = clampedSpeed - 100;
  const speedSteps = speedDiff / 5;

  let inputOutputMultFromSpeed = 1;
  let powerMultFromSpeed = 1;

  if (clampedSpeed < 100) {
    inputOutputMultFromSpeed = 1 + speedSteps * 0.05;
    powerMultFromSpeed = 1 + speedSteps * (1 / 15);
  } else if (clampedSpeed > 100) {
    inputOutputMultFromSpeed = 1 + speedSteps * 0.05;
    powerMultFromSpeed = 1 + speedSteps * 0.1;
  }

  const efficiencyDiff = clampedEfficiency - 100;
  const efficiencySteps = efficiencyDiff / 5;

  let inputMultFromEfficiency = 1;
  let powerMultFromEfficiency = 1;

  if (clampedEfficiency < 100) {
    inputMultFromEfficiency = 1 + efficiencySteps * -0.0625;
    powerMultFromEfficiency = 1 + efficiencySteps * 0.05;
  } else if (clampedEfficiency > 100) {
    inputMultFromEfficiency = 1 + efficiencySteps * (-1 / 24);
    powerMultFromEfficiency = 1 + efficiencySteps * 0.25;
  }

  const inputMultiplier = inputOutputMultFromSpeed * inputMultFromEfficiency;
  const outputMultiplier = inputOutputMultFromSpeed;
  const totalPowerMultiplier = powerMultFromSpeed + powerMultFromEfficiency - 1;

  return { inputMultiplier, outputMultiplier, totalPowerMultiplier };
}

const baseRecipes: SpecialRecipe['base'][] = [
  {
    id: 'r_chemical_plant_01',
    name: 'Ammonia Production',
    machine_id: 'm_chemical_plant',
    cycle_time: 1,
    power_use: 100000,
    power_type: 'HV' as const,
    pollution: 0.72,
    inputs: [
      {
        product_id: 'p_hydrogen',
        quantity: 30,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
      {
        product_id: 'p_nitrogen',
        quantity: 10,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
    ],
    outputs: [
      {
        product_id: 'p_ammonia',
        quantity: 20,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_12'],
      },
    ],
  },
  {
    id: 'r_chemical_plant_02',
    name: 'Hardened Plastic Production',
    machine_id: 'm_chemical_plant',
    cycle_time: 5,
    power_use: 1000000,
    power_type: 'HV' as const,
    pollution: 0.72,
    inputs: [
      {
        product_id: 'p_ammonia',
        quantity: 25,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
      {
        product_id: 'p_naphtha',
        quantity: 5,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
    ],
    outputs: [
      {
        product_id: 'p_hardened_plastic_pellets',
        quantity: 50,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_10'],
      },
    ],
  },
  {
    id: 'r_chemical_plant_03',
    name: 'Hydrogen Production',
    machine_id: 'm_chemical_plant',
    cycle_time: 1,
    power_use: 500000,
    power_type: 'HV' as const,
    pollution: 0.72,
    inputs: [
      {
        product_id: 'p_steam',
        quantity: 90,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
      {
        product_id: 'p_refined_gas',
        quantity: 60,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
    ],
    outputs: [
      {
        product_id: 'p_hydrogen',
        quantity: 15,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_12'],
      },
    ],
  },
  {
    id: 'r_chemical_plant_04',
    name: 'Unenriched UF6 Production',
    machine_id: 'm_chemical_plant',
    cycle_time: 1,
    power_use: 500000,
    power_type: 'HV' as const,
    pollution: 0.72,
    inputs: [
      {
        product_id: 'p_yellowcake',
        quantity: 0.5,
        port_ids: ['m_chemical_plant_port_6', 'm_chemical_plant_port_7'],
      },
      {
        product_id: 'p_hydrofluoric_acid',
        quantity: 0.5,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
    ],
    outputs: [
      {
        product_id: 'p_unenriched_uf6_gas',
        quantity: 1.5,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_12'],
      },
    ],
  },
  {
    id: 'r_chemical_plant_05',
    name: 'Nuclear Fuel Reprocessing',
    machine_id: 'm_chemical_plant',
    cycle_time: 1,
    power_use: 500000,
    power_type: 'HV' as const,
    pollution: 0.72,
    inputs: [
      {
        product_id: 'p_mixed_fissile_oxides',
        quantity: 0.5,
        port_ids: ['m_chemical_plant_port_6', 'm_chemical_plant_port_7'],
      },
      {
        product_id: 'p_hydrochloric_acid',
        quantity: 0.5,
        port_ids: [
          'm_chemical_plant_port_5',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_2',
        ],
      },
      {
        product_id: 'p_sodium_hydroxide_solution',
        quantity: 0.5,
        port_ids: [
          'm_chemical_plant_port_5',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_2',
        ],
      },
      {
        product_id: 'p_argon',
        quantity: 30,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
    ],
    outputs: [
      {
        product_id: 'p_residue',
        quantity: 3,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_11'],
      },
      {
        product_id: 'p_reprocessed_uranium',
        quantity: 0.1,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_10'],
      },
      {
        product_id: 'p_plutonium_oxide_pellets',
        quantity: 0.05,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_9'],
      },
    ],
  },
  {
    id: 'r_chemical_plant_06',
    name: 'Hydrofluoric Acid Production',
    machine_id: 'm_chemical_plant',
    cycle_time: 1,
    power_use: 100000,
    power_type: 'HV' as const,
    pollution: 0.72,
    inputs: [
      {
        product_id: 'p_deep_earth_fragment',
        quantity: 0.5,
        port_ids: ['m_chemical_plant_port_6', 'm_chemical_plant_port_7'],
      },
      {
        product_id: 'p_sulfuric_acid',
        quantity: 0.5,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
    ],
    outputs: [
      {
        product_id: 'p_hydrofluoric_acid',
        quantity: 2,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_12'],
      },
      {
        product_id: 'p_residue',
        quantity: 2,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_11'],
      },
    ],
  },
  {
    id: 'r_chemical_plant_07',
    name: 'Slightly Enriched UF6 Production',
    machine_id: 'm_chemical_plant',
    cycle_time: 1,
    power_use: 100000,
    power_type: 'HV' as const,
    pollution: 0.72,
    inputs: [
      {
        product_id: 'p_reprocessed_uranium',
        quantity: 1,
        port_ids: ['m_chemical_plant_port_6', 'm_chemical_plant_port_7'],
      },
      {
        product_id: 'p_hydrofluoric_acid',
        quantity: 0.5,
        port_ids: [
          'm_chemical_plant_port_5',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_2',
        ],
      },
    ],
    outputs: [
      {
        product_id: 'p_slightly_enriched_uf6_gas',
        quantity: 2,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_12'],
      },
    ],
  },
  {
    id: 'r_chemical_plant_08',
    name: 'Boric Acid Production (HCl)',
    machine_id: 'm_chemical_plant',
    cycle_time: 10,
    power_use: 250000,
    power_type: 'HV' as const,
    pollution: 0.72,
    inputs: [
      {
        product_id: 'p_impure_boron',
        quantity: 1.6,
        port_ids: ['m_chemical_plant_port_6', 'm_chemical_plant_port_7'],
      },
      {
        product_id: 'p_hydrochloric_acid',
        quantity: 0.5,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
    ],
    outputs: [
      {
        product_id: 'p_boric_acid',
        quantity: 2,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_12'],
      },
      {
        product_id: 'p_residue',
        quantity: 2,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_11'],
      },
    ],
  },
  {
    id: 'r_chemical_plant_09',
    name: 'Boric Acid Production (Sulfuric)',
    machine_id: 'm_chemical_plant',
    cycle_time: 10,
    power_use: 250000,
    power_type: 'HV' as const,
    pollution: 0.72,
    inputs: [
      {
        product_id: 'p_impure_boron',
        quantity: 1.6,
        port_ids: ['m_chemical_plant_port_6', 'm_chemical_plant_port_7'],
      },
      {
        product_id: 'p_sulfuric_acid',
        quantity: 0.35,
        port_ids: [
          'm_chemical_plant_port_5',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_2',
        ],
      },
    ],
    outputs: [
      {
        product_id: 'p_boric_acid',
        quantity: 2,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_12'],
      },
      {
        product_id: 'p_residue',
        quantity: 2,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_11'],
      },
    ],
  },
  {
    id: 'r_chemical_plant_10',
    name: 'Phosphorus Oxychloride Production',
    machine_id: 'm_chemical_plant',
    cycle_time: 1,
    power_use: 1000000,
    power_type: 'HV' as const,
    pollution: 0.72,
    inputs: [
      {
        product_id: 'p_shallow_earth_fragment',
        quantity: 2,
        port_ids: ['m_chemical_plant_port_6', 'm_chemical_plant_port_7'],
      },
      {
        product_id: 'p_hydrochloric_acid',
        quantity: 6,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
    ],
    outputs: [
      {
        product_id: 'p_phosphorus_oxychloride',
        quantity: 3,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_12'],
      },
      {
        product_id: 'p_residue',
        quantity: 2,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_11'],
      },
    ],
  },
  {
    id: 'r_chemical_plant_11',
    name: 'Tributyl Phosphate Production',
    machine_id: 'm_chemical_plant',
    cycle_time: 1,
    power_use: 1100000,
    power_type: 'HV' as const,
    pollution: 0.72,
    inputs: [
      {
        product_id: 'p_phosphorus_oxychloride',
        quantity: 1.5,
        port_ids: [
          'm_chemical_plant_port_5',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_2',
        ],
      },
      {
        product_id: 'p_ethanol',
        quantity: 1.5,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
      {
        product_id: 'p_steam',
        quantity: 90,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
    ],
    outputs: [
      {
        product_id: 'p_tributyl_phosphate',
        quantity: 1,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_12'],
      },
      {
        product_id: 'p_hydrochloric_acid',
        quantity: 1,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_11'],
      },
    ],
  },
  {
    id: 'r_chemical_plant_12',
    name: 'Enriched UO2 Production (TBP)',
    machine_id: 'm_chemical_plant',
    cycle_time: 1,
    power_use: 2000000,
    power_type: 'HV' as const,
    pollution: 0.72,
    inputs: [
      {
        product_id: 'p_enriched_uf6_gas',
        quantity: 0.05,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
      {
        product_id: 'p_steam',
        quantity: 90,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
      {
        product_id: 'p_tributyl_phosphate',
        quantity: 1,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
    ],
    outputs: [
      {
        product_id: 'p_enriched_uo2_pellets',
        quantity: 0.05,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_10'],
      },
      {
        product_id: 'p_residue',
        quantity: 5,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_11'],
      },
    ],
  },
  {
    id: 'r_chemical_plant_13',
    name: 'Enriched UO2 Production (Hydrogen)',
    machine_id: 'm_chemical_plant',
    cycle_time: 1,
    power_use: 2500000,
    power_type: 'HV' as const,
    pollution: 0.72,
    inputs: [
      {
        product_id: 'p_enriched_uf6_gas',
        quantity: 0.02,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
      {
        product_id: 'p_steam',
        quantity: 90,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
      {
        product_id: 'p_hydrogen',
        quantity: 4,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
    ],
    outputs: [
      {
        product_id: 'p_enriched_uo2_pellets',
        quantity: 0.01,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_10'],
      },
      {
        product_id: 'p_residue',
        quantity: 5,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_11'],
      },
    ],
  },
  {
    id: 'r_chemical_plant_14',
    name: 'Sulfuric Acid Production',
    machine_id: 'm_chemical_plant',
    cycle_time: 1,
    power_use: 1500000,
    power_type: 'HV' as const,
    pollution: 0.72,
    inputs: [
      {
        product_id: 'p_sulfur_trioxide',
        quantity: 14,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
      {
        product_id: 'p_distilled_water',
        quantity: 11,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
      {
        product_id: 'p_argon',
        quantity: 70,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
    ],
    outputs: [
      {
        product_id: 'p_sulfuric_acid',
        quantity: 11,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_12'],
      },
      {
        product_id: 'p_residue',
        quantity: 2,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_11'],
      },
    ],
  },
  {
    id: 'r_chemical_plant_15',
    name: 'Hydrochloric Acid Production',
    machine_id: 'm_chemical_plant',
    cycle_time: 1,
    power_use: 1500000,
    power_type: 'HV' as const,
    pollution: 0.72,
    inputs: [
      {
        product_id: 'p_chlorine',
        quantity: 20,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
      {
        product_id: 'p_hydrogen',
        quantity: 20,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
      {
        product_id: 'p_distilled_water',
        quantity: 10,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
      {
        product_id: 'p_argon',
        quantity: 20,
        port_ids: [
          'm_chemical_plant_port_2',
          'm_chemical_plant_port_3',
          'm_chemical_plant_port_4',
          'm_chemical_plant_port_5',
        ],
      },
    ],
    outputs: [
      {
        product_id: 'p_hydrochloric_acid',
        quantity: 10,
        temperature: 18,
        port_ids: ['m_chemical_plant_port_12'],
      },
    ],
  },
];

const chemical_plant_recipes: SpecialRecipe[] = baseRecipes.map((base) => ({
  base,
  settings: {
    speed_factor: {
      type: 'number',
      label: 'Speed Factor (%)',
      default: 100,
      min: 50,
      max: 200,
      step: 5,
    },
    efficiency_factor: {
      type: 'number',
      label: 'Efficiency Factor (%)',
      default: 100,
      min: 80,
      max: 120,
      step: 5,
    },
  },
  getAutocompleteSettings: (defaults) => [
    {
      ...defaults,
      speed_factor: 200,
      efficiency_factor: 120,
    },
  ],
  compute: (context, resolvedBase) => {
    const settings = context.settings;
    const speed = (settings.speed_factor as number) ?? 100;
    const efficiency = (settings.efficiency_factor as number) ?? 100;

    const { inputMultiplier, outputMultiplier, totalPowerMultiplier } =
      computeChemicalPlantMultipliers(speed, efficiency);

    return {
      power_use: resolvedBase.power_use * totalPowerMultiplier,
      inputs: resolvedBase.inputs.map((inp) => ({
        ...inp,
        quantity: inp.quantity * inputMultiplier,
      })),
      outputs: resolvedBase.outputs.map((out) => ({
        ...out,
        quantity: out.quantity * outputMultiplier,
      })),
    };
  },
}));

export { chemical_plant_recipes };

export { computeChemicalPlantMultipliers };
