import type { SpecialRecipe } from '../../../../types/specialRecipes';

const CYCLE_TIME = 20;
const WATER_FLOW_PER_MACHINE = 12;
const BASE_OUTPUT_PER_CYCLE = 60;

function getRequestedWaterFlow(settings: Record<string, unknown>): number {
  if (settings.use_water !== 'yes') return 0;

  const configured = settings.water_flow;
  return typeof configured === 'number' && Number.isFinite(configured)
    ? Math.min(WATER_FLOW_PER_MACHINE, Math.max(0, configured))
    : 0;
}

const definitions = [
  {
    id: 'r_quarry_01',
    name: 'Soil/Clay Extraction',
    outputs: [
      { product_id: 'p_soil', port_ids: ['m_quarry_port_3'] },
      { product_id: 'p_clay', port_ids: ['m_quarry_port_4'] },
    ],
  },
  {
    id: 'r_quarry_02',
    name: 'Sand Extraction',
    outputs: [{ product_id: 'p_sand', port_ids: ['m_quarry_port_3'] }],
  },
  {
    id: 'r_quarry_03',
    name: 'Limestone Extraction',
    outputs: [{ product_id: 'p_limestone', port_ids: ['m_quarry_port_3'] }],
  },
];

const quarryRecipes: SpecialRecipe[] = definitions.map((definition) => {
  const base: SpecialRecipe['base'] = {
    id: definition.id,
    name: definition.name,
    machine_id: 'm_quarry',
    cycle_time: CYCLE_TIME,
    power_use: 50000,
    power_type: 'MV',
    pollution: 0.504,
    inputs: [],
    outputs: definition.outputs.map((output) => ({
      ...output,
      quantity: BASE_OUTPUT_PER_CYCLE,
      temperature: 18,
      voidable: true,
    })),
  };

  return {
    base,
    description:
      'Enable water use to request up to 12 L/s per machine. Output increases in proportion to the configured flow; 12 L/s per machine doubles extraction.',
    potentialInputs: ['p_water'],
    settings: {
      use_water: {
        type: 'select',
        label: 'Enable Water',
        default: 'no',
        options: [
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
        ],
      },
      water_flow: {
        type: 'number',
        label: 'Water Flow Rate (L/s per machine)',
        visibleWhen: (settings) => settings.use_water === 'yes',
        default: WATER_FLOW_PER_MACHINE,
        min: 0,
        max: WATER_FLOW_PER_MACHINE,
        step: 0.01,
      },
    },
    compute: (context) => {
      const waterEnabled = context.settings.use_water === 'yes';
      const requested = getRequestedWaterFlow(context.settings);
      const outputMultiplier = 1 + requested / WATER_FLOW_PER_MACHINE;
      return {
        inputs: waterEnabled
          ? [
              {
                product_id: 'p_water',
                quantity: requested * CYCLE_TIME,
                allowZeroQuantity: true,
                port_ids: ['m_quarry_port_2'],
              },
            ]
          : [],
        outputs: base.outputs.map((output) => ({
          ...output,
          quantity: output.quantity * outputMultiplier,
        })),
      };
    },
  };
});

export { quarryRecipes };
