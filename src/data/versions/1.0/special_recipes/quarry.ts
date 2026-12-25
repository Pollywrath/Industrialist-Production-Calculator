import type { SpecialRecipe, SpecialRecipeComputeContext } from '../../../../types/specialRecipes';

const CYCLE_TIME = 20;
const WATER_FLOW_PER_MACHINE = 12;
const BASE_OUTPUT_PER_CYCLE = 60;

function getRequestedWaterFlow(settings: Record<string, unknown>): number {
  const configured = settings.water_flow;
  return typeof configured === 'number' && Number.isFinite(configured)
    ? Math.min(WATER_FLOW_PER_MACHINE, Math.max(0, configured))
    : 0;
}

function getWaterFlow(context: SpecialRecipeComputeContext, requested: number): number {
  const { helpers } = context;
  if (!helpers.flowRatesResolved) return requested;
  if (!helpers.hasConnection('input', 0)) return 0;
  if (!helpers.getFlowRate) return requested;
  const machineCount = helpers.machineCount ?? 1;
  if (machineCount <= 0) return 0;
  return Math.min(requested, Math.max(0, helpers.getFlowRate('input', 0) / machineCount));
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
    inputs: [
      {
        product_id: 'p_water',
        quantity: 0,
        allowZeroQuantity: true,
        port_ids: ['m_quarry_port_2'],
      },
    ],
    outputs: definition.outputs.map((output) => ({
      ...output,
      quantity: BASE_OUTPUT_PER_CYCLE,
      temperature: 18,
      voidable: true,
    })),
  };

  return {
    base,
    description: 'Water increases extraction output in proportion to the flow per machine.',
    settings: {
      water_flow: {
        type: 'number',
        label: 'Water Flow (L/s per machine)',
        default: 0,
        min: 0,
        max: WATER_FLOW_PER_MACHINE,
        step: 0.01,
      },
    },
    flowDependentInputs: true,
    compute: (context) => {
      const requested = getRequestedWaterFlow(context.settings);
      const waterFlow = getWaterFlow(context, requested);
      const outputMultiplier = 1 + waterFlow / WATER_FLOW_PER_MACHINE;
      return {
        inputs: [{ ...base.inputs[0], quantity: requested * CYCLE_TIME }],
        outputs: base.outputs.map((output) => ({
          ...output,
          quantity: output.quantity * outputMultiplier,
        })),
      };
    },
  };
});

export { quarryRecipes };
