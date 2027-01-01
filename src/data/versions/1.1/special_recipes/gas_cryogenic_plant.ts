import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe, SpecialRecipeComputeContext } from '../../../../types/specialRecipes';
import { getProduct } from '../../../lookup';
import { areNearlyEqual, clamp, roundTo } from '../../../../utils/precision';

const MAX_GAS_FLOW = 1000;
const MAX_PRODUCT_FLOW = 240;
const MAX_COOLANT_FLOW = 120;
const MIN_BOX_TEMPERATURE = -273.15;
const MAX_BOX_TEMPERATURE = 18;
const MINIMUM_RECIPE_EFFICIENCY = 0.05;
const WATER_FREE_GAS_SHC_MULTIPLIER = 2.4;
const SEARCH_STEP = 0.1;
const SEARCH_REFINEMENT_STEP = 0.001;

type FeedId = 'wfg' | 'tail' | 'methane';
type TemperatureRule = 'warm' | 'cold' | number;

interface FeedDefinition {
  readonly productId: string;
  readonly powerPerFlow: number;
  readonly defaultInletTemperature: number;
  readonly defaultCoolant: string;
  readonly defaultCoolantTemperature: number;
}

interface OutputDefinition {
  readonly productId: string;
  readonly getYield: (efficiency: number) => number;
  readonly temperatureRule: TemperatureRule;
}

interface CryogenicPlantRecipeDefinition {
  readonly id: string;
  readonly name: string;
  readonly feed: FeedId;
  readonly optimalTemperature: number;
  readonly warmSigma: number;
  readonly coldSigma: number;
  readonly activeOffset: number;
  readonly idleOffset: number;
  readonly latentHeat: number;
  readonly lngFraction: number;
  readonly defaultCoolant?: string;
  readonly defaultCoolantTemperature?: number;
  readonly outputs: readonly OutputDefinition[];
}

interface ModelPoint {
  readonly temperature: number;
  readonly inRange: boolean;
  readonly efficiency: number;
  readonly gasFlow: number;
  readonly power: number;
  readonly coolingLoad: number;
  readonly coolantFlow: number;
  readonly coolantOutlet: number;
  readonly coolantTemperaturesValid: boolean;
  readonly coolingSufficient: boolean;
}

interface CoolingContext {
  readonly inlet: number;
  readonly requestedFlow: number;
  readonly coolantId: string | null;
  readonly coolantInlet: number;
  readonly coolantShc: number;
  readonly gasShc: number;
}

const FEEDS: Record<FeedId, FeedDefinition> = {
  wfg: {
    productId: 'p_water-free_gas',
    powerPerFlow: 300,
    defaultInletTemperature: 18,
    defaultCoolant: 'p_nitrogen',
    defaultCoolantTemperature: -195,
  },
  tail: {
    productId: 'p_tail_gas',
    powerPerFlow: 400,
    defaultInletTemperature: 8.2,
    defaultCoolant: 'p_hydrogen',
    defaultCoolantTemperature: -218,
  },
  methane: {
    productId: 'p_methane',
    powerPerFlow: 500,
    defaultInletTemperature: 5.7,
    defaultCoolant: 'p_hydrogen',
    defaultCoolantTemperature: -218,
  },
};

function output(
  productId: string,
  getYield: OutputDefinition['getYield'],
  temperatureRule: TemperatureRule,
): OutputDefinition {
  return { productId, getYield, temperatureRule };
}

const recipes: readonly CryogenicPlantRecipeDefinition[] = [
  {
    id: 'r_gas_cryogenic_plant_01',
    name: 'Methane Pre-Cut',
    feed: 'wfg',
    optimalTemperature: -45,
    warmSigma: 12,
    coldSigma: 15,
    activeOffset: 37.56,
    idleOffset: 40,
    latentHeat: 0,
    lngFraction: 0,
    outputs: [
      output('p_methane', (e) => 0.2 * e, 'warm'),
      output('p_nitrogen', (e) => 0.015 * e, 'warm'),
      output('p_tail_gas', (e) => 0.8 - 0.3 * e, 'warm'),
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_02',
    name: 'NGL Recovery',
    feed: 'wfg',
    optimalTemperature: -95,
    warmSigma: 15,
    coldSigma: 15,
    activeOffset: 40.25,
    idleOffset: 37.5,
    latentHeat: 1560,
    lngFraction: 0,
    outputs: [
      output('p_methane', (e) => 0.55 * e, 'warm'),
      output('p_ngl', (e) => 0.12 * e, 'cold'),
      output('p_tail_gas', (e) => 0.75 - 0.55 * e, 'warm'),
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_03',
    name: 'Direct Liquefaction',
    feed: 'wfg',
    optimalTemperature: -160,
    warmSigma: 10,
    coldSigma: 15,
    activeOffset: 17.5,
    idleOffset: 30,
    latentHeat: 4500,
    lngFraction: 0.025,
    outputs: [
      output('p_lng', (e) => 0.025 * e, -160),
      output('p_residue', (e) => 0.1 * e, -160),
      output('p_tail_gas', (e) => 0.35 * e, 0.2),
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_04',
    name: 'Tail Gas Recovery',
    feed: 'tail',
    optimalTemperature: -115,
    warmSigma: 12,
    coldSigma: 12,
    activeOffset: 27.5,
    idleOffset: 0,
    latentHeat: 1300,
    lngFraction: 0,
    outputs: [
      output('p_methane', (e) => 0.5 * e, 'warm'),
      output('p_ngl', (e) => 0.1 * e, 'cold'),
      output('p_residue', (e) => 0.4 - 0.35 * e, 'cold'),
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_05',
    name: 'Nitrogen Rejection',
    feed: 'tail',
    optimalTemperature: -145,
    warmSigma: 10,
    coldSigma: 12,
    activeOffset: 32.7,
    idleOffset: 0,
    latentHeat: 1300,
    lngFraction: 0,
    outputs: [
      output('p_methane', (e) => 0.5 * e, -7.139),
      output('p_ngl', (e) => 0.1 * e, -145.19),
      output('p_nitrogen', (e) => 0.05 * e, -7.139),
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_06',
    name: 'Liquefaction',
    feed: 'methane',
    optimalTemperature: -162,
    warmSigma: 8,
    coldSigma: 12,
    activeOffset: 1.188,
    idleOffset: 0,
    latentHeat: 7740,
    lngFraction: 0.043,
    outputs: [
      output('p_lng', (e) => 0.043 * e, -161.9),
      output('p_nitrogen', (e) => 0.01 * e, -10.97219),
      output('p_helium', (e) => 0.002 * e, -10.82053),
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_07',
    name: 'Helium Recovery',
    feed: 'methane',
    optimalTemperature: -185,
    warmSigma: 8,
    coldSigma: 10,
    activeOffset: 0.371,
    idleOffset: 0,
    latentHeat: 9900,
    lngFraction: 0.055,
    outputs: [
      output('p_lng', (e) => 0.055 * e, -176.86),
      output('p_helium', (e) => 0.005 * e, -12.556),
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_08',
    name: 'Super Cold Recovery',
    feed: 'methane',
    optimalTemperature: -230,
    warmSigma: 8,
    coldSigma: 10,
    activeOffset: 0.742,
    idleOffset: 0,
    latentHeat: 14400,
    lngFraction: 0.08,
    defaultCoolant: 'p_helium',
    defaultCoolantTemperature: -268,
    outputs: [output('p_lng', (e) => 0.08 * e, -230), output('p_helium', (e) => 0.01 * e, 18)],
  },
];

const boundaries: readonly { feed: FeedId; warmer: number; colder: number; temperature: number }[] =
  [
    { feed: 'wfg', warmer: 0, colder: 1, temperature: -70.005 },
    { feed: 'wfg', warmer: 1, colder: 2, temperature: -134 },
    { feed: 'tail', warmer: 3, colder: 4, temperature: -131.36 },
    { feed: 'methane', warmer: 5, colder: 6, temperature: -175.8 },
    { feed: 'methane', warmer: 6, colder: 7, temperature: -210 },
  ];

function isInRecipeRange(definition: CryogenicPlantRecipeDefinition, temperature: number): boolean {
  if (definition.feed === 'wfg') {
    if (definition.id === recipes[0].id) return temperature >= -70.005;
    if (definition.id === recipes[1].id) return temperature > -134 && temperature < -70.005;
    return temperature <= -134;
  }
  if (definition.feed === 'tail') {
    return definition.id === recipes[3].id ? temperature > -131.36 : temperature <= -131.36;
  }
  if (definition.id === recipes[5].id) return temperature > -175.8;
  if (definition.id === recipes[6].id) return temperature > -210 && temperature <= -175.8;
  return temperature <= -210;
}

function recipeEfficiency(definition: CryogenicPlantRecipeDefinition, temperature: number): number {
  const width =
    temperature > definition.optimalTemperature ? definition.warmSigma : definition.coldSigma;
  const raw = Math.exp(-0.5 * ((temperature - definition.optimalTemperature) / width) ** 2);
  return raw < MINIMUM_RECIPE_EFFICIENCY ? 0 : raw;
}

function getSpecificHeat(productId: string): number {
  return getProduct(productId, '1.1')?.shc ?? 25;
}

function getNumberSetting(
  settings: Record<string, unknown>,
  key: string,
  fallback: number,
): number {
  const value = settings[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function getCoolingContext(
  definition: CryogenicPlantRecipeDefinition,
  context: SpecialRecipeComputeContext,
): CoolingContext {
  const feed = FEEDS[definition.feed];
  const { settings, temperatures, helpers } = context;
  const connectedProduct = helpers.hasConnection('input', 1)
    ? helpers.resolveProduct('input', 1)
    : '';
  const coolantId =
    settings.cooling_method === 'self_cooling'
      ? null
      : connectedProduct ||
        String(settings.coolant_product || definition.defaultCoolant || feed.defaultCoolant);
  return {
    inlet: Math.max(MIN_BOX_TEMPERATURE, temperatures[0] ?? feed.defaultInletTemperature),
    requestedFlow: clamp(getNumberSetting(settings, 'target_gas_flow', 100), 0, MAX_GAS_FLOW),
    coolantId,
    coolantInlet: Math.max(MIN_BOX_TEMPERATURE, temperatures[1] ?? feed.defaultCoolantTemperature),
    coolantShc: coolantId ? getSpecificHeat(coolantId) : 0,
    gasShc:
      getSpecificHeat(feed.productId) *
      (definition.feed === 'wfg' ? WATER_FREE_GAS_SHC_MULTIPLIER : 1),
  };
}

function calculatePoint(
  definition: CryogenicPlantRecipeDefinition,
  temperature: number,
  context: CoolingContext,
  forceRange = false,
  stopProcessing = false,
): ModelPoint {
  const inRange = forceRange || isInRecipeRange(definition, temperature);
  const efficiency = inRange ? recipeEfficiency(definition, temperature) : 0;
  let largestYield = 0;
  for (const entry of definition.outputs) {
    largestYield = Math.max(largestYield, entry.getYield(efficiency));
  }
  const gasFlow =
    !stopProcessing && efficiency > 0 && largestYield > 0
      ? Math.min(context.requestedFlow, MAX_PRODUCT_FLOW / largestYield)
      : 0;
  const offset = definition.activeOffset * efficiency + definition.idleOffset * (1 - efficiency);
  const latent = definition.latentHeat * efficiency;
  const lng = definition.lngFraction * efficiency;
  const ambientLoad = 500 * (18 - temperature);
  const heatLoad =
    ambientLoad +
    (gasFlow > 0
      ? gasFlow *
        ((context.inlet - temperature) * (context.gasShc - 0.9 * offset) +
          latent -
          1250 * lng * Math.max(0, -162 - temperature))
      : 0);
  const basePower = gasFlow > 0 ? 25000 + FEEDS[definition.feed].powerPerFlow * gasFlow : 0;
  if (!context.coolantId) {
    const cop =
      temperature >= 18 ? 2.6 : Math.min(2.6, (0.13 * (temperature + 273.15)) / (18 - temperature));
    const coolPower = heatLoad <= 0 ? 0 : cop > 0 ? Math.max(0, heatLoad / cop) : Infinity;
    const capacity = 750000 * clamp((temperature + 125) / 25, 0, 1);
    const coolingLoad = coolPower === 0 ? 0 : capacity === 0 ? 999 : (100 * coolPower) / capacity;
    return {
      temperature,
      inRange,
      efficiency,
      gasFlow,
      power: basePower + Math.min(coolPower, capacity),
      coolingLoad,
      coolantFlow: 0,
      coolantOutlet: context.coolantInlet,
      coolantTemperaturesValid: true,
      coolingSufficient:
        Number.isFinite(coolPower) &&
        (coolPower <= capacity || areNearlyEqual(coolPower, capacity)),
    };
  }

  const returnLimit = 0.9 * Math.max(18, context.inlet) + 0.1 * temperature;
  const temperaturesValid =
    context.coolantInlet < temperature - 2 && context.coolantInlet < returnLimit;
  const coreLoad = ambientLoad + gasFlow * Math.max(0, 0.15 * latent + 3.08 * (context.inlet - 18));
  const heatFlow = temperaturesValid
    ? Math.max(
        0,
        heatLoad /
          (context.coolantShc *
            (gasFlow > 0
              ? returnLimit - context.coolantInlet
              : temperature - 2 - context.coolantInlet)),
      )
    : Infinity;
  const need = temperaturesValid
    ? Math.max(
        0,
        heatFlow,
        gasFlow > 0
          ? coreLoad / (context.coolantShc * (temperature - 2 - context.coolantInlet))
          : 0,
      )
    : Infinity;
  const coolantFlow = temperaturesValid ? Math.max(0, Math.min(need, MAX_COOLANT_FLOW)) : 0;
  return {
    temperature,
    inRange,
    efficiency,
    gasFlow,
    power: basePower,
    coolingLoad: (100 * heatFlow) / MAX_COOLANT_FLOW,
    coolantFlow,
    coolantOutlet:
      coolantFlow > 0
        ? Math.max(
            MIN_BOX_TEMPERATURE,
            context.coolantInlet + Math.max(0, heatLoad) / (coolantFlow * context.coolantShc),
          )
        : context.coolantInlet,
    coolantTemperaturesValid: temperaturesValid,
    coolingSufficient:
      temperaturesValid && (need <= MAX_COOLANT_FLOW || areNearlyEqual(need, MAX_COOLANT_FLOW)),
  };
}

function materializeOutputs(
  definition: CryogenicPlantRecipeDefinition,
  point: ModelPoint,
  context: CoolingContext,
  running: boolean,
): Recipe['outputs'] {
  const { temperature, gasFlow, efficiency } = point;
  return definition.outputs.map((entry, index) => ({
    product_id: entry.productId,
    port_ids: baseRecipes[definition.id].outputs[index].port_ids,
    quantity:
      running && gasFlow > 0 ? Math.min(MAX_PRODUCT_FLOW, gasFlow * entry.getYield(efficiency)) : 0,
    allowZeroQuantity: true,
    ...(entry.temperatureRule === 'warm'
      ? { temperature: 0.9 * context.inlet + 0.1 * temperature }
      : entry.temperatureRule === 'cold'
        ? { temperature }
        : { temperature: entry.temperatureRule }),
  }));
}

function isFluctuating(
  definition: CryogenicPlantRecipeDefinition,
  target: number,
  context: CoolingContext,
): number | null {
  for (const boundary of boundaries) {
    if (
      boundary.feed !== definition.feed ||
      target >= boundary.temperature ||
      (recipes[boundary.warmer].id !== definition.id &&
        recipes[boundary.colder].id !== definition.id)
    )
      continue;
    const colder = calculatePoint(recipes[boundary.colder], boundary.temperature, context, true);
    const warmer = calculatePoint(recipes[boundary.warmer], boundary.temperature, context, true);
    if (
      colder.efficiency > 0 &&
      warmer.efficiency > 0 &&
      !colder.coolingSufficient &&
      warmer.coolingSufficient &&
      (context.coolantId ? warmer.coolantFlow < MAX_COOLANT_FLOW : warmer.coolingLoad < 100)
    )
      return boundary.temperature;
  }
  return null;
}

function findOperatingPoint(
  definition: CryogenicPlantRecipeDefinition,
  target: number,
  context: CoolingContext,
): ModelPoint | null {
  const initial = calculatePoint(definition, target, context);
  if (initial.coolingSufficient) return initial;
  let previous = target;
  const steps = Math.ceil((MAX_BOX_TEMPERATURE - target) / SEARCH_STEP);
  for (let step = 1; step <= steps; step += 1) {
    const temperature = Math.min(MAX_BOX_TEMPERATURE, target + step * SEARCH_STEP);
    const candidate = calculatePoint(definition, temperature, context);
    if (candidate.coolingSufficient) {
      const refinements = Math.ceil((temperature - previous) / SEARCH_REFINEMENT_STEP);
      for (let substep = 1; substep <= refinements; substep += 1) {
        const refined = calculatePoint(
          definition,
          Math.min(temperature, previous + substep * SEARCH_REFINEMENT_STEP),
          context,
        );
        if (refined.coolingSufficient) return refined;
      }
      return candidate;
    }
    previous = temperature;
  }
  return null;
}

function computeCryogenicPlant(
  definition: CryogenicPlantRecipeDefinition,
  context: SpecialRecipeComputeContext,
): Partial<Omit<Recipe, 'id' | 'machine_id'>> {
  const cooling = getCoolingContext(definition, context);
  const target = clamp(
    getNumberSetting(context.settings, 'target_coldbox_temperature', definition.optimalTemperature),
    MIN_BOX_TEMPERATURE,
    MAX_BOX_TEMPERATURE,
  );
  const fluctuation = isFluctuating(definition, target, cooling);
  const point = fluctuation === null ? findOperatingPoint(definition, target, cooling) : null;
  const display =
    point ?? calculatePoint(definition, fluctuation ?? MAX_BOX_TEMPERATURE, cooling, false, true);
  const running = point !== null && point.inRange && point.efficiency > 0;
  const name =
    fluctuation !== null
      ? 'Fluctuating'
      : !point
        ? 'Cooling insufficient'
        : !running
          ? 'Outside recipe range'
          : roundTo(point.efficiency * 100, 1) +
            '% Eff | ' +
            roundTo(point.coolingLoad, 1) +
            '% Load';
  const outputs = materializeOutputs(definition, display, cooling, running);
  const coolant = cooling.coolantId;
  const coolantFlow = fluctuation !== null ? 0 : display.coolantFlow;
  return {
    name,
    runtime: { boilerTemp: fluctuation ?? display.temperature },
    cycle_time: 1,
    power_use: fluctuation !== null ? 0 : display.power,
    power_type: 'MV',
    pollution: 0,
    inputs: [
      {
        product_id: FEEDS[definition.feed].productId,
        quantity: running ? display.gasFlow : 0,
        port_ids: baseRecipes[definition.id].inputs[0].port_ids,
        allowZeroQuantity: true,
      },
      ...(coolant
        ? [
            {
              product_id: coolant,
              quantity: coolantFlow,
              port_ids: baseRecipes[definition.id].inputs[1].port_ids,
              allowZeroQuantity: true,
              product_link_id: 'coolant',
            },
          ]
        : []),
    ],
    outputs: [
      ...outputs,
      ...(coolant
        ? [
            {
              product_id: coolant,
              quantity: coolantFlow,
              port_ids: baseRecipes[definition.id].outputs[definition.outputs.length].port_ids,
              temperature: display.coolantOutlet,
              allowZeroQuantity: true,
              product_link_id: 'coolant',
            },
          ]
        : []),
    ],
  };
}

const baseRecipes: Record<string, SpecialRecipe['base']> = {
  r_gas_cryogenic_plant_01: {
    id: 'r_gas_cryogenic_plant_01',
    name: 'Methane Pre-Cut',
    machine_id: 'm_gas_cryogenic_plant',
    cycle_time: 1,
    power_use: 55000,
    power_type: 'MV',
    pollution: 0,
    inputs: [
      {
        product_id: 'p_water-free_gas',
        quantity: 100,
        allowZeroQuantity: true,
        port_ids: ['m_gas_cryogenic_plant_port_1', 'm_gas_cryogenic_plant_port_2'],
      },
      {
        product_id: 'p_nitrogen',
        quantity: 9.142514234676788,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_3'],
      },
    ],
    outputs: [
      {
        product_id: 'p_methane',
        quantity: 20,
        allowZeroQuantity: true,
        temperature: 11.7,
        port_ids: ['m_gas_cryogenic_plant_port_6'],
      },
      {
        product_id: 'p_nitrogen',
        quantity: 1.5,
        allowZeroQuantity: true,
        temperature: 11.7,
        port_ids: ['m_gas_cryogenic_plant_port_5'],
      },
      {
        product_id: 'p_tail_gas',
        quantity: 50,
        allowZeroQuantity: true,
        temperature: 11.7,
        port_ids: ['m_gas_cryogenic_plant_port_4'],
      },
      {
        product_id: 'p_nitrogen',
        quantity: 9.142514234676788,
        temperature: 11.700000000000017,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_8'],
      },
    ],
    runtime: {
      boilerTemp: -45,
    },
  },
  r_gas_cryogenic_plant_02: {
    id: 'r_gas_cryogenic_plant_02',
    name: 'NGL Recovery',
    machine_id: 'm_gas_cryogenic_plant',
    cycle_time: 1,
    power_use: 55000,
    power_type: 'MV',
    pollution: 0,
    inputs: [
      {
        product_id: 'p_water-free_gas',
        quantity: 100,
        allowZeroQuantity: true,
        port_ids: ['m_gas_cryogenic_plant_port_1', 'm_gas_cryogenic_plant_port_2'],
      },
      {
        product_id: 'p_nitrogen',
        quantity: 22.937602494184052,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_3'],
      },
    ],
    outputs: [
      {
        product_id: 'p_methane',
        quantity: 55.00000000000001,
        allowZeroQuantity: true,
        temperature: 6.699999999999999,
        port_ids: ['m_gas_cryogenic_plant_port_6'],
      },
      {
        product_id: 'p_ngl',
        quantity: 12,
        allowZeroQuantity: true,
        temperature: -95,
        port_ids: ['m_gas_cryogenic_plant_port_5'],
      },
      {
        product_id: 'p_tail_gas',
        quantity: 19.999999999999996,
        allowZeroQuantity: true,
        temperature: 6.699999999999999,
        port_ids: ['m_gas_cryogenic_plant_port_4'],
      },
      {
        product_id: 'p_nitrogen',
        quantity: 22.937602494184052,
        temperature: 6.699999999999989,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_8'],
      },
    ],
    runtime: {
      boilerTemp: -95,
    },
  },
  r_gas_cryogenic_plant_03: {
    id: 'r_gas_cryogenic_plant_03',
    name: 'Direct Liquefaction',
    machine_id: 'm_gas_cryogenic_plant',
    cycle_time: 1,
    power_use: 55000,
    power_type: 'MV',
    pollution: 0,
    inputs: [
      {
        product_id: 'p_water-free_gas',
        quantity: 100,
        allowZeroQuantity: true,
        port_ids: ['m_gas_cryogenic_plant_port_1', 'm_gas_cryogenic_plant_port_2'],
      },
      {
        product_id: 'p_nitrogen',
        quantity: 65.34964139344262,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_3'],
      },
    ],
    outputs: [
      {
        product_id: 'p_lng',
        quantity: 2.5,
        allowZeroQuantity: true,
        temperature: -160,
        port_ids: ['m_gas_cryogenic_plant_port_7'],
      },
      {
        product_id: 'p_residue',
        quantity: 10,
        allowZeroQuantity: true,
        temperature: -160,
        port_ids: ['m_gas_cryogenic_plant_port_4'],
      },
      {
        product_id: 'p_tail_gas',
        quantity: 35,
        allowZeroQuantity: true,
        temperature: 0.2,
        port_ids: ['m_gas_cryogenic_plant_port_5'],
      },
      {
        product_id: 'p_nitrogen',
        quantity: 65.34964139344262,
        temperature: 0.19999999999998863,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_8'],
      },
    ],
    runtime: {
      boilerTemp: -160,
    },
  },
  r_gas_cryogenic_plant_04: {
    id: 'r_gas_cryogenic_plant_04',
    name: 'Tail Gas Recovery',
    machine_id: 'm_gas_cryogenic_plant',
    cycle_time: 1,
    power_use: 65000,
    power_type: 'MV',
    pollution: 0,
    inputs: [
      {
        product_id: 'p_tail_gas',
        quantity: 100,
        allowZeroQuantity: true,
        port_ids: ['m_gas_cryogenic_plant_port_1', 'm_gas_cryogenic_plant_port_2'],
      },
      {
        product_id: 'p_hydrogen',
        quantity: 22.308013107045458,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_3'],
      },
    ],
    outputs: [
      {
        product_id: 'p_methane',
        quantity: 50,
        allowZeroQuantity: true,
        temperature: -4.12,
        port_ids: ['m_gas_cryogenic_plant_port_6'],
      },
      {
        product_id: 'p_ngl',
        quantity: 10,
        allowZeroQuantity: true,
        temperature: -115,
        port_ids: ['m_gas_cryogenic_plant_port_5'],
      },
      {
        product_id: 'p_residue',
        quantity: 5.000000000000004,
        allowZeroQuantity: true,
        temperature: -115,
        port_ids: ['m_gas_cryogenic_plant_port_4'],
      },
      {
        product_id: 'p_hydrogen',
        quantity: 22.308013107045458,
        temperature: 4.699999999999989,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_8'],
      },
    ],
    runtime: {
      boilerTemp: -115,
    },
  },
  r_gas_cryogenic_plant_05: {
    id: 'r_gas_cryogenic_plant_05',
    name: 'Nitrogen Rejection',
    machine_id: 'm_gas_cryogenic_plant',
    cycle_time: 1,
    power_use: 65000,
    power_type: 'MV',
    pollution: 0,
    inputs: [
      {
        product_id: 'p_tail_gas',
        quantity: 100,
        allowZeroQuantity: true,
        port_ids: ['m_gas_cryogenic_plant_port_1', 'm_gas_cryogenic_plant_port_2'],
      },
      {
        product_id: 'p_hydrogen',
        quantity: 23.461410826128983,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_3'],
      },
    ],
    outputs: [
      {
        product_id: 'p_methane',
        quantity: 50,
        allowZeroQuantity: true,
        temperature: -7.139,
        port_ids: ['m_gas_cryogenic_plant_port_6'],
      },
      {
        product_id: 'p_ngl',
        quantity: 10,
        allowZeroQuantity: true,
        temperature: -145.19,
        port_ids: ['m_gas_cryogenic_plant_port_5'],
      },
      {
        product_id: 'p_nitrogen',
        quantity: 5,
        allowZeroQuantity: true,
        temperature: -7.139,
        port_ids: ['m_gas_cryogenic_plant_port_4'],
      },
      {
        product_id: 'p_hydrogen',
        quantity: 23.461410826128983,
        temperature: 1.6999999999999602,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_8'],
      },
    ],
    runtime: {
      boilerTemp: -145,
    },
  },
  r_gas_cryogenic_plant_06: {
    id: 'r_gas_cryogenic_plant_06',
    name: 'Liquefaction',
    machine_id: 'm_gas_cryogenic_plant',
    cycle_time: 1,
    power_use: 75000,
    power_type: 'MV',
    pollution: 0,
    inputs: [
      {
        product_id: 'p_methane',
        quantity: 100,
        allowZeroQuantity: true,
        port_ids: ['m_gas_cryogenic_plant_port_1', 'm_gas_cryogenic_plant_port_2'],
      },
      {
        product_id: 'p_hydrogen',
        quantity: 79.39724115141789,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_3'],
      },
    ],
    outputs: [
      {
        product_id: 'p_lng',
        quantity: 4.3,
        allowZeroQuantity: true,
        temperature: -161.9,
        port_ids: ['m_gas_cryogenic_plant_port_7'],
      },
      {
        product_id: 'p_nitrogen',
        quantity: 1,
        allowZeroQuantity: true,
        temperature: -10.97219,
        port_ids: ['m_gas_cryogenic_plant_port_5'],
      },
      {
        product_id: 'p_helium',
        quantity: 0.2,
        allowZeroQuantity: true,
        temperature: -10.82053,
        port_ids: ['m_gas_cryogenic_plant_port_4'],
      },
      {
        product_id: 'p_hydrogen',
        quantity: 79.39724115141789,
        temperature: 0,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_8'],
      },
    ],
    runtime: {
      boilerTemp: -162,
    },
  },
  r_gas_cryogenic_plant_07: {
    id: 'r_gas_cryogenic_plant_07',
    name: 'Helium Recovery',
    machine_id: 'm_gas_cryogenic_plant',
    cycle_time: 1,
    power_use: 75000,
    power_type: 'MV',
    pollution: 0,
    inputs: [
      {
        product_id: 'p_methane',
        quantity: 100,
        allowZeroQuantity: true,
        port_ids: ['m_gas_cryogenic_plant_port_1', 'm_gas_cryogenic_plant_port_2'],
      },
      {
        product_id: 'p_hydrogen',
        quantity: 89.65656324063602,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_3'],
      },
    ],
    outputs: [
      {
        product_id: 'p_lng',
        quantity: 5.5,
        allowZeroQuantity: true,
        temperature: -176.86,
        port_ids: ['m_gas_cryogenic_plant_port_7'],
      },
      {
        product_id: 'p_helium',
        quantity: 0.5,
        allowZeroQuantity: true,
        temperature: -12.556,
        port_ids: ['m_gas_cryogenic_plant_port_4'],
      },
      {
        product_id: 'p_hydrogen',
        quantity: 89.65656324063602,
        temperature: -2.299999999999983,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_8'],
      },
    ],
    runtime: {
      boilerTemp: -185,
    },
  },
  r_gas_cryogenic_plant_08: {
    id: 'r_gas_cryogenic_plant_08',
    name: 'Super Cold Recovery',
    machine_id: 'm_gas_cryogenic_plant',
    cycle_time: 1,
    power_use: 75000,
    power_type: 'MV',
    pollution: 0,
    inputs: [
      {
        product_id: 'p_methane',
        quantity: 100,
        allowZeroQuantity: true,
        port_ids: ['m_gas_cryogenic_plant_port_1', 'm_gas_cryogenic_plant_port_2'],
      },
      {
        product_id: 'p_helium',
        quantity: 119.99735929103682,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_3'],
      },
    ],
    outputs: [
      {
        product_id: 'p_lng',
        quantity: 7.884559999825158,
        allowZeroQuantity: true,
        temperature: -230,
        port_ids: ['m_gas_cryogenic_plant_port_7'],
      },
      {
        product_id: 'p_helium',
        quantity: 0.9855699999781448,
        allowZeroQuantity: true,
        temperature: 18,
        port_ids: ['m_gas_cryogenic_plant_port_4'],
      },
      {
        product_id: 'p_helium',
        quantity: 119.99735929103682,
        temperature: -25.298495212437615,
        allowZeroQuantity: true,
        product_link_id: 'coolant',
        port_ids: ['m_gas_cryogenic_plant_port_8'],
      },
    ],
    runtime: {
      boilerTemp: -228.636,
    },
  },
};

const coolingOptions = [
  { label: 'Self-cooling', value: 'self_cooling' },
  { label: 'External coolant', value: 'external' },
];

const usesExternalCoolant = (settings: Record<string, unknown>) =>
  settings.cooling_method === 'external';

const gas_cryogenic_plant_recipes: SpecialRecipe[] = recipes.map((definition) => ({
  base: baseRecipes[definition.id],
  description:
    "Chills and separates gas using self-cooling or an external fluid. Based on Sulf's cryo plant calculator.",
  settings: {
    input_temperature: {
      type: 'number',
      label: 'Gas Inlet Temperature (°C)',
      default: FEEDS[definition.feed].defaultInletTemperature,
      min: MIN_BOX_TEMPERATURE,
      step: 0.01,
    },
    cooling_method: {
      type: 'select',
      label: 'Cooling Method',
      default: 'external',
      options: coolingOptions,
    },
    coolant_product: {
      type: 'product',
      label: 'External Coolant',
      visibleWhen: usesExternalCoolant,
      productType: 'Fluid',
      default: definition.defaultCoolant ?? FEEDS[definition.feed].defaultCoolant,
    },
    coolant_inlet_temperature: {
      type: 'number',
      label: 'Coolant Inlet Temperature (°C)',
      visibleWhen: usesExternalCoolant,
      default:
        definition.defaultCoolantTemperature ?? FEEDS[definition.feed].defaultCoolantTemperature,
      min: MIN_BOX_TEMPERATURE,
      step: 0.01,
    },
    target_coldbox_temperature: {
      type: 'number',
      label: 'Target Coldbox Temperature (°C)',
      default: definition.optimalTemperature,
      min: MIN_BOX_TEMPERATURE,
      max: MAX_BOX_TEMPERATURE,
      step: 0.01,
    },
    target_gas_flow: {
      type: 'number',
      label: 'Target Gas Flow (L/s)',
      default: 100,
      min: 0,
      max: MAX_GAS_FLOW,
      step: 0.01,
    },
  },
  thermal: { inlets: { 0: 'input_temperature', 1: 'coolant_inlet_temperature' } },
  compute: (context) => computeCryogenicPlant(definition, context),
  linkedFlowStreams: [
    {
      id: 'coolant',
      inputIndex: 1,
      outputIndex: definition.outputs.length,
      getMaximumFlowPerMachine: () => MAX_COOLANT_FLOW,
    },
  ],
}));

export { gas_cryogenic_plant_recipes };
