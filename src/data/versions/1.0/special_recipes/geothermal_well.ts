import type { SpecialRecipe } from '../../../../types/specialRecipes';

const inputQty = 9.09;
const outputQty = 6.05;

const r_geothermal_well_01Base: SpecialRecipe['base'] = {
  id: 'r_geothermal_well_01',
  name: 'Geothermal Water Heating',
  machine_id: 'm_geothermal_well',
  cycle_time: 1,
  power_use: 3000,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_water',
      quantity: 9.09,
      port_ids: ['m_geothermal_well_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_water',
      quantity: 6.05,
      temperature: 98,
      port_ids: ['m_geothermal_well_port_3'],
    },
  ],
};

const r_geothermal_well_02Base: SpecialRecipe['base'] = {
  id: 'r_geothermal_well_02',
  name: 'Geothermal Filtered Water Heating',
  machine_id: 'm_geothermal_well',
  cycle_time: 1,
  power_use: 3000,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_filtered_water',
      quantity: 9.09,
      port_ids: ['m_geothermal_well_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_filtered_water',
      quantity: 6.05,
      temperature: 98,
      port_ids: ['m_geothermal_well_port_3'],
    },
  ],
};

const r_geothermal_well_03Base: SpecialRecipe['base'] = {
  id: 'r_geothermal_well_03',
  name: 'Geothermal Distilled Water Heating',
  machine_id: 'm_geothermal_well',
  cycle_time: 1,
  power_use: 3000,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 9.09,
      port_ids: ['m_geothermal_well_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 6.05,
      temperature: 98,
      port_ids: ['m_geothermal_well_port_3'],
    },
  ],
};

const settingDefinitions = {
  input_temp: {
    type: 'number' as const,
    label: 'Input Temperature (°C)',
    default: 18,
    min: -273.15,
  },
};

const thermalInlets = {
  0: 'input_temp',
};

const r_geothermal_well_01: SpecialRecipe = {
  base: r_geothermal_well_01Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperatures = context.temperatures;
    const inputTemp = temperatures[0] as number;
    const outputTemp = Math.min(inputTemp + 80, 220);

    const recipe = {
      inputs: [
        { product_id: 'p_water', quantity: inputQty, port_ids: ['m_geothermal_well_port_2'] },
      ],
      outputs: [
        {
          product_id: 'p_water',
          quantity: outputQty,
          temperature: outputTemp,
          port_ids: ['m_geothermal_well_port_3'],
        },
      ],
    };

    return recipe;
  },
};

const r_geothermal_well_02: SpecialRecipe = {
  base: r_geothermal_well_02Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperatures = context.temperatures;
    const inputTemp = temperatures[0] as number;
    const outputTemp = Math.min(inputTemp + 80, 220);

    const recipe = {
      inputs: [
        {
          product_id: 'p_filtered_water',
          quantity: inputQty,
          port_ids: ['m_geothermal_well_port_2'],
        },
      ],
      outputs: [
        {
          product_id: 'p_filtered_water',
          quantity: outputQty,
          temperature: outputTemp,
          port_ids: ['m_geothermal_well_port_3'],
        },
      ],
    };

    return recipe;
  },
};

const r_geothermal_well_03: SpecialRecipe = {
  base: r_geothermal_well_03Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperatures = context.temperatures;
    const inputTemp = temperatures[0] as number;
    const outputTemp = Math.min(inputTemp + 80, 220);

    const recipe = {
      inputs: [
        {
          product_id: 'p_distilled_water',
          quantity: inputQty,
          port_ids: ['m_geothermal_well_port_2'],
        },
      ],
      outputs: [
        {
          product_id: 'p_distilled_water',
          quantity: outputQty,
          temperature: outputTemp,
          port_ids: ['m_geothermal_well_port_3'],
        },
      ],
    };

    return recipe;
  },
};

export { r_geothermal_well_01, r_geothermal_well_02, r_geothermal_well_03 };
