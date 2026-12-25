import type { SpecialRecipe } from '../../../../types/specialRecipes';

const calculateCycleTime = (tempC: number): number => {
  const t = Math.max(0, tempC);
  return Math.max(2, 40 / (1 + t / 100));
};

const r_alloyer_01Base: SpecialRecipe['base'] = {
  id: 'r_alloyer_01',
  name: 'FeAl Alloying',
  machine_id: 'm_alloyer',
  cycle_time: 10,
  power_use: 150000,
  power_type: 'MV',
  pollution: 0.324,
  inputs: [
    {
      product_id: 'p_iron_ingot',
      quantity: 4,
      port_ids: ['m_alloyer_port_4'],
    },
    {
      product_id: 'p_aluminium_ingot',
      quantity: 2,
      port_ids: ['m_alloyer_port_3'],
    },
    {
      product_id: 'p_steam',
      quantity: 200,
      port_ids: ['m_alloyer_port_5'],
    },
  ],
  outputs: [
    {
      product_id: 'p_molten_ferroaluminium_alloy',
      quantity: 2,
      temperature: 18,
      port_ids: ['m_alloyer_port_2'],
    },
  ],
};

const r_alloyer_02Base: SpecialRecipe['base'] = {
  id: 'r_alloyer_02',
  name: 'Purple Gold Alloying',
  machine_id: 'm_alloyer',
  cycle_time: 10,
  power_use: 150000,
  power_type: 'MV',
  pollution: 0.324,
  inputs: [
    {
      product_id: 'p_gold_ingot',
      quantity: 1,
      port_ids: ['m_alloyer_port_4'],
    },
    {
      product_id: 'p_aluminium_ingot',
      quantity: 2,
      port_ids: ['m_alloyer_port_3'],
    },
    {
      product_id: 'p_steam',
      quantity: 200,
      port_ids: ['m_alloyer_port_5'],
    },
  ],
  outputs: [
    {
      product_id: 'p_molten_purple_gold',
      quantity: 2,
      temperature: 18,
      port_ids: ['m_alloyer_port_2'],
    },
  ],
};

const r_alloyer_03Base: SpecialRecipe['base'] = {
  id: 'r_alloyer_03',
  name: 'Brass Alloying',
  machine_id: 'm_alloyer',
  cycle_time: 10,
  power_use: 150000,
  power_type: 'MV',
  pollution: 0.324,
  inputs: [
    {
      product_id: 'p_copper_ingot',
      quantity: 6,
      port_ids: ['m_alloyer_port_4'],
    },
    {
      product_id: 'p_zinc',
      quantity: 3,
      port_ids: ['m_alloyer_port_3'],
    },
    {
      product_id: 'p_steam',
      quantity: 200,
      port_ids: ['m_alloyer_port_5'],
    },
  ],
  outputs: [
    {
      product_id: 'p_liquid_brass',
      quantity: 9,
      temperature: 18,
      port_ids: ['m_alloyer_port_2'],
    },
  ],
};

const settingDefinitions = {
  steam_temp: {
    type: 'number' as const,
    label: 'Steam Temperature (°C)',
    default: 300,
    min: -273.15,
  },
};

const thermalInlets = {
  2: 'steam_temp',
};

const r_alloyer_01: SpecialRecipe = {
  base: r_alloyer_01Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperatures = context.temperatures;
    const steamTemp = temperatures[2] as number;
    const cycleTime = calculateCycleTime(steamTemp);

    const recipe = {
      cycle_time: cycleTime,
    };

    return recipe;
  },
};

const r_alloyer_02: SpecialRecipe = {
  base: r_alloyer_02Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperatures = context.temperatures;
    const steamTemp = temperatures[2] as number;
    const cycleTime = calculateCycleTime(steamTemp);

    const recipe = {
      cycle_time: cycleTime,
    };

    return recipe;
  },
};

const r_alloyer_03: SpecialRecipe = {
  base: r_alloyer_03Base,

  settings: settingDefinitions,
  thermal: { inlets: thermalInlets },
  compute: (context) => {
    const temperatures = context.temperatures;
    const steamTemp = temperatures[2] as number;
    const cycleTime = calculateCycleTime(steamTemp);

    const recipe = {
      cycle_time: cycleTime,
    };

    return recipe;
  },
};

export { r_alloyer_01, r_alloyer_02, r_alloyer_03 };
