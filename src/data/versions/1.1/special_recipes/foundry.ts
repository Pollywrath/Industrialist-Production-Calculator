import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { clamp } from '../../../../utils/precision';

function computeFoundryMultipliers(speedFactor: number, efficiencyFactor: number) {
  const speed = clamp(speedFactor, 50, 150);
  const efficiency = clamp(efficiencyFactor, 100, 200);
  const speedPowerMultiplier = Math.max(0.1, 1 + ((speed - 100) / 5) * 0.1);
  const efficiencyMultiplier = efficiency / 100;

  return {
    inputMultiplier: speed / 100 / efficiencyMultiplier,
    outputMultiplier: speed / 100,
    totalPowerMultiplier: speedPowerMultiplier + efficiencyMultiplier - 1,
  };
}

const baseRecipes: SpecialRecipe['base'][] = [
  {
    id: 'r_foundry_01',
    name: 'Lead Ingot Casting (Raw/Coke)',
    machine_id: 'm_foundry',
    cycle_time: 182,
    power_use: 6000000,
    power_type: 'HV' as const,
    pollution: 0.05,
    inputs: [
      { product_id: 'p_raw_lead', quantity: 2000, port_ids: ['m_foundry_port_3'] },
      { product_id: 'p_coke_fuel', quantity: 168, port_ids: ['m_foundry_port_4'] },
      { product_id: 'p_water', quantity: 3500, port_ids: ['m_foundry_port_1'] },
    ],
    outputs: [
      {
        product_id: 'p_lead_ingot',
        quantity: 1000,
        temperature: 18,
        port_ids: ['m_foundry_port_2'],
      },
    ],
  },
  {
    id: 'r_foundry_02',
    name: 'Copper Ingot Casting (Raw/Coke)',
    machine_id: 'm_foundry',
    cycle_time: 182,
    power_use: 6000000,
    power_type: 'HV' as const,
    pollution: 0.05,
    inputs: [
      { product_id: 'p_raw_copper', quantity: 2000, port_ids: ['m_foundry_port_3'] },
      { product_id: 'p_coke_fuel', quantity: 168, port_ids: ['m_foundry_port_4'] },
      { product_id: 'p_water', quantity: 3500, port_ids: ['m_foundry_port_1'] },
    ],
    outputs: [
      {
        product_id: 'p_copper_ingot',
        quantity: 1000,
        temperature: 18,
        port_ids: ['m_foundry_port_2'],
      },
    ],
  },
  {
    id: 'r_foundry_03',
    name: 'Iron Ingot Casting (Raw/Coke)',
    machine_id: 'm_foundry',
    cycle_time: 182,
    power_use: 6000000,
    power_type: 'HV' as const,
    pollution: 0.05,
    inputs: [
      { product_id: 'p_raw_iron', quantity: 2000, port_ids: ['m_foundry_port_3'] },
      { product_id: 'p_coke_fuel', quantity: 168, port_ids: ['m_foundry_port_4'] },
      { product_id: 'p_water', quantity: 3500, port_ids: ['m_foundry_port_1'] },
    ],
    outputs: [
      {
        product_id: 'p_iron_ingot',
        quantity: 1000,
        temperature: 18,
        port_ids: ['m_foundry_port_2'],
      },
    ],
  },
  {
    id: 'r_foundry_04',
    name: 'Copper Ingot Casting (Treated/Coke)',
    machine_id: 'm_foundry',
    cycle_time: 182,
    power_use: 6000000,
    power_type: 'HV' as const,
    pollution: 0.05,
    inputs: [
      { product_id: 'p_treated_raw_copper', quantity: 400, port_ids: ['m_foundry_port_3'] },
      { product_id: 'p_coke_fuel', quantity: 168, port_ids: ['m_foundry_port_4'] },
      { product_id: 'p_water', quantity: 3500, port_ids: ['m_foundry_port_1'] },
    ],
    outputs: [
      {
        product_id: 'p_copper_ingot',
        quantity: 1200,
        temperature: 18,
        port_ids: ['m_foundry_port_2'],
      },
    ],
  },
  {
    id: 'r_foundry_05',
    name: 'Iron Ingot Casting (Treated/Coke)',
    machine_id: 'm_foundry',
    cycle_time: 182,
    power_use: 6000000,
    power_type: 'HV' as const,
    pollution: 0.05,
    inputs: [
      { product_id: 'p_treated_raw_iron', quantity: 400, port_ids: ['m_foundry_port_3'] },
      { product_id: 'p_coke_fuel', quantity: 168, port_ids: ['m_foundry_port_4'] },
      { product_id: 'p_water', quantity: 3500, port_ids: ['m_foundry_port_1'] },
    ],
    outputs: [
      {
        product_id: 'p_iron_ingot',
        quantity: 1200,
        temperature: 18,
        port_ids: ['m_foundry_port_2'],
      },
    ],
  },
  {
    id: 'r_foundry_06',
    name: 'Lead Ingot Casting (Raw/Coal)',
    machine_id: 'm_foundry',
    cycle_time: 182,
    power_use: 6000000,
    power_type: 'HV' as const,
    pollution: 0.29,
    inputs: [
      { product_id: 'p_raw_lead', quantity: 2000, port_ids: ['m_foundry_port_3'] },
      { product_id: 'p_coal', quantity: 1680, port_ids: ['m_foundry_port_4'] },
      { product_id: 'p_water', quantity: 3500, port_ids: ['m_foundry_port_1'] },
    ],
    outputs: [
      {
        product_id: 'p_lead_ingot',
        quantity: 1000,
        temperature: 18,
        port_ids: ['m_foundry_port_2'],
      },
    ],
  },
  {
    id: 'r_foundry_07',
    name: 'Copper Ingot Casting (Raw/Coal)',
    machine_id: 'm_foundry',
    cycle_time: 182,
    power_use: 6000000,
    power_type: 'HV' as const,
    pollution: 0.29,
    inputs: [
      { product_id: 'p_raw_copper', quantity: 2000, port_ids: ['m_foundry_port_3'] },
      { product_id: 'p_coal', quantity: 1680, port_ids: ['m_foundry_port_4'] },
      { product_id: 'p_water', quantity: 3500, port_ids: ['m_foundry_port_1'] },
    ],
    outputs: [
      {
        product_id: 'p_copper_ingot',
        quantity: 1000,
        temperature: 18,
        port_ids: ['m_foundry_port_2'],
      },
    ],
  },
  {
    id: 'r_foundry_08',
    name: 'Iron Ingot Casting (Raw/Coal)',
    machine_id: 'm_foundry',
    cycle_time: 182,
    power_use: 6000000,
    power_type: 'HV' as const,
    pollution: 0.29,
    inputs: [
      { product_id: 'p_raw_iron', quantity: 2000, port_ids: ['m_foundry_port_3'] },
      { product_id: 'p_coal', quantity: 1680, port_ids: ['m_foundry_port_4'] },
      { product_id: 'p_water', quantity: 3500, port_ids: ['m_foundry_port_1'] },
    ],
    outputs: [
      {
        product_id: 'p_iron_ingot',
        quantity: 1000,
        temperature: 18,
        port_ids: ['m_foundry_port_2'],
      },
    ],
  },
  {
    id: 'r_foundry_09',
    name: 'Copper Ingot Casting (Treated/Coal)',
    machine_id: 'm_foundry',
    cycle_time: 182,
    power_use: 6000000,
    power_type: 'HV' as const,
    pollution: 0.29,
    inputs: [
      { product_id: 'p_treated_raw_copper', quantity: 400, port_ids: ['m_foundry_port_3'] },
      { product_id: 'p_coal', quantity: 1680, port_ids: ['m_foundry_port_4'] },
      { product_id: 'p_water', quantity: 3500, port_ids: ['m_foundry_port_1'] },
    ],
    outputs: [
      {
        product_id: 'p_copper_ingot',
        quantity: 1200,
        temperature: 18,
        port_ids: ['m_foundry_port_2'],
      },
    ],
  },
  {
    id: 'r_foundry_10',
    name: 'Iron Ingot Casting (Treated/Coal)',
    machine_id: 'm_foundry',
    cycle_time: 182,
    power_use: 6000000,
    power_type: 'HV' as const,
    pollution: 0.29,
    inputs: [
      { product_id: 'p_treated_raw_iron', quantity: 400, port_ids: ['m_foundry_port_3'] },
      { product_id: 'p_coal', quantity: 1680, port_ids: ['m_foundry_port_4'] },
      { product_id: 'p_water', quantity: 3500, port_ids: ['m_foundry_port_1'] },
    ],
    outputs: [
      {
        product_id: 'p_iron_ingot',
        quantity: 1200,
        temperature: 18,
        port_ids: ['m_foundry_port_2'],
      },
    ],
  },
];

const foundry_recipes: SpecialRecipe[] = baseRecipes.map((base) => ({
  base,
  settings: {
    speed_factor: {
      type: 'number',
      label: 'Speed Factor (%)',
      default: 100,
      min: 50,
      max: 150,
      step: 5,
    },
    efficiency_factor: {
      type: 'number',
      label: 'Efficiency Factor (%)',
      default: 100,
      min: 100,
      max: 200,
      step: 5,
    },
  },
  getAutocompleteSettings: (defaults) => [
    {
      ...defaults,
      speed_factor: 150,
      efficiency_factor: 200,
    },
  ],
  compute: (context, resolvedBase) => {
    const settings = context.settings;
    const speed = (settings.speed_factor as number) ?? 100;
    const efficiency = (settings.efficiency_factor as number) ?? 100;
    const { inputMultiplier, outputMultiplier, totalPowerMultiplier } = computeFoundryMultipliers(
      speed,
      efficiency,
    );

    return {
      power_use: resolvedBase.power_use * totalPowerMultiplier,
      inputs: resolvedBase.inputs.map((input) => ({
        ...input,
        quantity: input.quantity * inputMultiplier,
      })),
      outputs: resolvedBase.outputs.map((output) => ({
        ...output,
        quantity: output.quantity * outputMultiplier,
      })),
    };
  },
}));

export { foundry_recipes };

export { computeFoundryMultipliers };
