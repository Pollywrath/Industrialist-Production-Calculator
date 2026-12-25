import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';

function rodsPerSecond(settings: Record<string, unknown>, key: string): number {
  return ((settings[key] as number) ?? 0) / 3600;
}

const r_nuclear_power_plant_01Base: SpecialRecipe['base'] = {
  id: 'r_nuclear_power_plant_01',
  name: 'Edit in Settings',
  machine_id: 'm_nuclear_power_plant',
  cycle_time: 1,
  power_use: 0,
  power_type: 'HV',
  powerEffects: [
    {
      power_type: 'MV',
      power_use: 0,
      label: 'MV Power Consumption',
    },
    {
      power_type: 'HV',
      power_use: 0,
      label: 'HV Power Consumption',
    },
  ],
  pollution: 0,
  inputs: [
    {
      product_id: 'p_boric_acid',
      quantity: 0,
      allowZeroQuantity: true,
      port_ids: ['m_nuclear_power_plant_port_7'],
    },
    {
      product_id: 'p_contaminated_water',
      quantity: 0,
      allowZeroQuantity: true,
      port_ids: ['m_nuclear_power_plant_port_9'],
    },
    {
      product_id: 'p_low_enrichment_fuel_rod',
      quantity: 0,
      allowZeroQuantity: true,
      port_ids: ['m_nuclear_power_plant_port_12'],
    },
    {
      product_id: 'p_standard_fuel_rod',
      quantity: 0,
      allowZeroQuantity: true,
      port_ids: ['m_nuclear_power_plant_port_12'],
    },
    {
      product_id: 'p_mox_fuel_rod',
      quantity: 0,
      allowZeroQuantity: true,
      port_ids: ['m_nuclear_power_plant_port_12'],
    },
  ],
  outputs: [
    {
      product_id: 'p_contaminated_water',
      quantity: 0,
      allowZeroQuantity: true,
      temperature: 0,
      port_ids: ['m_nuclear_power_plant_port_8'],
    },
    {
      product_id: 'p_spent_fuel',
      quantity: 0,
      allowZeroQuantity: true,
      temperature: 18,
      port_ids: ['m_nuclear_power_plant_port_10'],
    },
    {
      product_id: 'p_spent_mox_fuel',
      quantity: 0,
      allowZeroQuantity: true,
      temperature: 18,
      port_ids: ['m_nuclear_power_plant_port_11'],
    },
  ],
};

const r_nuclear_power_plant_01: SpecialRecipe = {
  base: r_nuclear_power_plant_01Base,

  description:
    'Measure your nuclear plant in-game and enter fuel rod and spent-fuel rates per hour; enter all other rates per second and power consumption in MMF/s.',
  excludeFromAutocomplete: true,
  potentialInputs: [
    'p_low_enrichment_fuel_rod',
    'p_standard_fuel_rod',
    'p_mox_fuel_rod',
    'p_boric_acid',
    'p_contaminated_water',
  ],
  potentialOutputs: ['p_spent_fuel', 'p_spent_mox_fuel', 'p_contaminated_water'],
  settings: {
    low_enrichment_fuel_flow: {
      type: 'number',
      label: 'Low-Enrichment Fuel Rods (/h)',
      default: 0,
      min: 0,
    },
    standard_fuel_flow: {
      type: 'number',
      label: 'Standard Fuel Rods (/h)',
      default: 0,
      min: 0,
    },
    mox_fuel_flow: {
      type: 'number',
      label: 'MOX Fuel Rods (/h)',
      default: 0,
      min: 0,
    },
    spent_fuel_output: {
      type: 'number',
      label: 'Spent Fuel Output (/h)',
      default: 0,
      min: 0,
    },
    spent_mox_output: {
      type: 'number',
      label: 'Spent MOX Fuel Output (/h)',
      default: 0,
      min: 0,
    },
    boric_acid_flow_per_second: {
      type: 'number',
      label: 'Boric Acid Flow Rate (/s)',
      default: 0,
      min: 0,
    },
    contaminated_water_flow: {
      type: 'number',
      label: 'Contaminated Water Flow Rate (L/s)',
      default: 0,
      min: 0,
    },
    contaminated_water_temperature: {
      type: 'number',
      label: 'Contaminated Water Output Temperature (°C)',
      default: 0,
      min: -273.15,
    },
    mv_power_consumption_mmf: {
      type: 'number',
      label: 'MV Power Consumption (MMF/s)',
      default: 0,
      min: 0,
    },
    hv_power_consumption_mmf: {
      type: 'number',
      label: 'HV Power Consumption (MMF/s)',
      default: 0,
      min: 0,
    },
  },
  compute: (context) => {
    const settings = context.settings;
    const mvPower = ((settings.mv_power_consumption_mmf as number) ?? 0) * 1_000_000;
    const hvPower = ((settings.hv_power_consumption_mmf as number) ?? 0) * 1_000_000;
    const boricAcidFlow = (settings.boric_acid_flow_per_second as number) ?? 0;
    const contaminatedWaterFlow = (settings.contaminated_water_flow as number) ?? 0;
    const inputs: Recipe['inputs'] = [
      {
        product_id: 'p_boric_acid',
        quantity: boricAcidFlow,
        allowZeroQuantity: true,
        port_ids: ['m_nuclear_power_plant_port_7'],
      },
      {
        product_id: 'p_contaminated_water',
        quantity: contaminatedWaterFlow,
        allowZeroQuantity: true,
        port_ids: ['m_nuclear_power_plant_port_9'],
      },
    ];
    inputs.push(
      ...[
        {
          product_id: 'p_low_enrichment_fuel_rod',
          quantity: rodsPerSecond(settings, 'low_enrichment_fuel_flow'),
          allowZeroQuantity: true,
          port_ids: ['m_nuclear_power_plant_port_12'],
        },
        {
          product_id: 'p_standard_fuel_rod',
          quantity: rodsPerSecond(settings, 'standard_fuel_flow'),
          allowZeroQuantity: true,
          port_ids: ['m_nuclear_power_plant_port_12'],
        },
        {
          product_id: 'p_mox_fuel_rod',
          quantity: rodsPerSecond(settings, 'mox_fuel_flow'),
          allowZeroQuantity: true,
          port_ids: ['m_nuclear_power_plant_port_12'],
        },
      ],
    );

    const outputs: Recipe['outputs'] = [
      {
        product_id: 'p_contaminated_water',
        quantity: contaminatedWaterFlow,
        allowZeroQuantity: true,
        temperature: (settings.contaminated_water_temperature as number) ?? 0,
        port_ids: ['m_nuclear_power_plant_port_8'],
      },
    ];
    outputs.push(
      ...[
        {
          product_id: 'p_spent_fuel',
          quantity: rodsPerSecond(settings, 'spent_fuel_output'),
          allowZeroQuantity: true,
          temperature: 18,
          port_ids: ['m_nuclear_power_plant_port_10'],
        },
        {
          product_id: 'p_spent_mox_fuel',
          quantity: rodsPerSecond(settings, 'spent_mox_output'),
          allowZeroQuantity: true,
          temperature: 18,
          port_ids: ['m_nuclear_power_plant_port_11'],
        },
      ],
    );

    const recipe = {
      power_use: mvPower + hvPower,

      powerEffects: [
        { power_type: 'MV' as const, power_use: mvPower, label: 'MV Power Consumption' },
        { power_type: 'HV' as const, power_use: hvPower, label: 'HV Power Consumption' },
      ],

      inputs,
      outputs,
    };

    return recipe;
  },
};

export { r_nuclear_power_plant_01 };
