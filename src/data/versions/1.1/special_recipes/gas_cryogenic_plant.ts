import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';

const MAX_GAS_FLOW = 1000;
const MAX_PRODUCT_FLOW = 240;
const MAX_COOLANT_FLOW = 120;
const NITROGEN_HEAT_CAPACITY = 104;
const TAIL_GAS_05_NITROGEN_YIELD = 0.05;
const MIN_BOX_TEMPERATURE = -273;
const MAX_BOX_TEMPERATURE = 18;
const MINIMUM_RECIPE_EFFICIENCY = 0.05;
const RECIPE_EFFICIENCY_EPSILON = 1e-8;

type FeedId = 'wfg' | 'tail' | 'methane';
type CoolingMethod = 'self_cooling' | 'nitrogen' | 'hydrogen' | 'helium';

interface FeedDefinition {
  readonly productId: string;
  readonly heatCapacity: number;
  readonly powerPerFlow: number;
  readonly referenceCoolantTemperature: number;
  readonly defaultInletTemperature: number;
  readonly defaultCoolingMethod: Exclude<CoolingMethod, 'self_cooling'>;
}

interface OutputDefinition {
  readonly productId: string;
  readonly heatCapacity: number;
  readonly getYield: (efficiency: number) => number;
  readonly getTemperature: (boxTemperature: number, inletTemperature: number) => number;
}

interface CryogenicPlantRecipeDefinition {
  readonly id: string;
  readonly name: string;
  readonly feed: FeedId;
  readonly optimalTemperature: number;
  readonly warmSigma: number;
  readonly coldSigma: number;
  readonly outputs: readonly OutputDefinition[];
  readonly getSeparationEnergy: (
    boxTemperature: number,
    efficiency: number,
    inletTemperature: number,
  ) => number;
  readonly getBetaReference: (boxTemperature: number) => number;
}

interface CoolantDefinition {
  readonly productId: string;
  readonly heatCapacity: number;
  readonly defaultInletTemperature: number;
}

interface ProductStream {
  readonly productId: string;
  readonly flow: number;
  readonly temperature: number;
}

interface ModelPoint {
  readonly boxTemperature: number;
  readonly recipeInRange: boolean;
  readonly efficiency: number;
  readonly gasFlow: number;
  readonly products: readonly ProductStream[];
  readonly duty: number;
  readonly gasPower: number;
  readonly powerUse: number;
  readonly requiredCoolantFlow: number;
  readonly coolantUsed: number;
  readonly coolantOutletTemperature: number;
  readonly selfCoolingLoadPercent: number;
}

const FEEDS: Record<FeedId, FeedDefinition> = {
  wfg: {
    productId: 'p_water-free_gas',
    heatCapacity: 25,
    powerPerFlow: 300,
    referenceCoolantTemperature: -195,
    defaultInletTemperature: 18,
    defaultCoolingMethod: 'nitrogen',
  },
  tail: {
    productId: 'p_tail_gas',
    heatCapacity: 50,
    powerPerFlow: 400,
    referenceCoolantTemperature: -218,
    defaultInletTemperature: 8.2,
    defaultCoolingMethod: 'hydrogen',
  },
  methane: {
    productId: 'p_methane',
    heatCapacity: 55,
    powerPerFlow: 500,
    referenceCoolantTemperature: -218,
    defaultInletTemperature: 5.7,
    defaultCoolingMethod: 'hydrogen',
  },
};

const COOLANTS: Record<Exclude<CoolingMethod, 'self_cooling'>, CoolantDefinition> = {
  nitrogen: {
    productId: 'p_nitrogen',
    heatCapacity: NITROGEN_HEAT_CAPACITY,
    defaultInletTemperature: -195,
  },
  hydrogen: {
    productId: 'p_hydrogen',
    heatCapacity: 102.17,
    defaultInletTemperature: -218,
  },
  helium: {
    productId: 'p_helium',
    heatCapacity: 74.14,
    defaultInletTemperature: -250,
  },
};

function output(
  productId: string,
  heatCapacity: number,
  getYield: OutputDefinition['getYield'],
  getTemperature: OutputDefinition['getTemperature'],
): OutputDefinition {
  return { productId, heatCapacity, getYield, getTemperature };
}

function warmProductTemperature(boxTemperature: number, inletTemperature: number): number {
  return 0.9 * inletTemperature + 0.1 * boxTemperature;
}

const recipes: readonly CryogenicPlantRecipeDefinition[] = [
  {
    id: 'r_gas_cryogenic_plant_01',
    name: 'Methane · Nitrogen · Tail Gas',
    feed: 'wfg',
    optimalTemperature: -45,
    warmSigma: 12.002,
    coldSigma: 15.03,
    getSeparationEnergy: (temperature) => 618 - 35.54 * temperature,
    getBetaReference: () => 0.0007,
    outputs: [
      output('p_methane', 55, (efficiency) => 0.15 * efficiency, warmProductTemperature),
      output(
        'p_nitrogen',
        NITROGEN_HEAT_CAPACITY,
        (efficiency) => 0.01 * efficiency,
        warmProductTemperature,
      ),
      output(
        'p_tail_gas',
        50,
        (efficiency) => 0.8 - 0.36 * efficiency,
        (temperature, inletTemperature) =>
          Math.max(-1.222, warmProductTemperature(temperature, inletTemperature)),
      ),
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_02',
    name: 'Methane · NGL · Tail Gas',
    feed: 'wfg',
    optimalTemperature: -95,
    warmSigma: 15.04,
    coldSigma: 15.13,
    getSeparationEnergy: (temperature, efficiency) =>
      654.3 - 35.02 * temperature + 1563.6 * efficiency,
    getBetaReference: (temperature) => {
      const mean = -96.7339831;
      const sigma = temperature >= mean ? 14.9134818 : 16.1193965;
      return 0.0638849065 * Math.exp(-0.5 * ((temperature - mean) / sigma) ** 2);
    },
    outputs: [
      output('p_methane', 55, (efficiency) => 0.55 * efficiency, warmProductTemperature),
      output(
        'p_ngl',
        25,
        (efficiency) => 0.12 * efficiency,
        (temperature) => temperature,
      ),
      output('p_tail_gas', 50, (efficiency) => 0.75 - 0.55 * efficiency, warmProductTemperature),
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_03',
    name: 'LNG · Residue · Tail Gas',
    feed: 'wfg',
    optimalTemperature: -160,
    warmSigma: 10.08,
    coldSigma: 15.09,
    getSeparationEnergy: (temperature, efficiency) =>
      3331 - 14.47 * temperature + 6080 * efficiency,
    getBetaReference: (temperature) =>
      0.86885284 / (1 + Math.exp(0.19462517 * (temperature + 153.0424046))),
    outputs: [
      output(
        'p_lng',
        25,
        (efficiency) => 0.03 * efficiency,
        (temperature) => temperature,
      ),
      output(
        'p_residue',
        25,
        (efficiency) => 0.3 - 0.2 * efficiency,
        (temperature) => temperature,
      ),
      output(
        'p_tail_gas',
        50,
        (efficiency) => 0.6 - 0.25 * efficiency,
        (temperature, inletTemperature) =>
          Math.max(-1.222, warmProductTemperature(temperature, inletTemperature)),
      ),
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_04',
    name: 'Methane · NGL · Residue',
    feed: 'tail',
    optimalTemperature: -114.9,
    warmSigma: 11.96,
    coldSigma: 12.15,
    getSeparationEnergy: (_temperature, efficiency) => 1287 * efficiency,
    getBetaReference: (temperature) => {
      const mean = -116.458478;
      const sigma = temperature >= mean ? 11.9608715 : 12.1513479;
      return 0.052645151 * Math.exp(-0.5 * ((temperature - mean) / sigma) ** 2);
    },
    outputs: [
      output('p_methane', 55, (efficiency) => 0.5 * efficiency, warmProductTemperature),
      output(
        'p_ngl',
        25,
        (efficiency) => 0.1 * efficiency,
        (temperature) => temperature,
      ),
      output(
        'p_residue',
        25,
        (efficiency) => 0.4 - 0.35 * efficiency,
        (temperature) => temperature,
      ),
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_05',
    name: 'Methane · NGL · Nitrogen',
    feed: 'tail',
    optimalTemperature: -145.19,
    warmSigma: 10.2,
    coldSigma: 11.92,
    getSeparationEnergy: (temperature, efficiency, inletTemperature) => {
      const baseSeparationEnergy = Math.max(
        0,
        -59.8 + efficiency * (1252.7 + 4.3306 * temperature),
      );
      const nitrogenSensibleHeat =
        NITROGEN_HEAT_CAPACITY *
        TAIL_GAS_05_NITROGEN_YIELD *
        efficiency *
        (warmProductTemperature(temperature, inletTemperature) - temperature);
      return baseSeparationEnergy + nitrogenSensibleHeat;
    },
    getBetaReference: (temperature) => {
      const mean = -145.820844;
      const sigma = temperature >= mean ? 9.22737023 : 14.2313154;
      return 0.0747419437 * Math.exp(-0.5 * ((temperature - mean) / sigma) ** 2);
    },
    outputs: [
      output('p_methane', 55, (efficiency) => 0.5 * efficiency, warmProductTemperature),
      output(
        'p_ngl',
        25,
        (efficiency) => 0.1 * efficiency,
        (temperature) => temperature,
      ),
      output(
        'p_nitrogen',
        NITROGEN_HEAT_CAPACITY,
        (efficiency) => TAIL_GAS_05_NITROGEN_YIELD * efficiency,
        warmProductTemperature,
      ),
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_06',
    name: 'LNG · Nitrogen · Helium',
    feed: 'methane',
    optimalTemperature: -161.9,
    warmSigma: 7.96,
    coldSigma: 12.3,
    getSeparationEnergy: (_temperature, efficiency, inletTemperature) =>
      (12795 + 350 * (inletTemperature - 5.7)) * efficiency,
    getBetaReference: (temperature) => {
      const mean = -163.94124798;
      const sigma = temperature >= mean ? 8.46974019 : 14.86495464;
      return 1.009179 * Math.exp(-0.5 * ((temperature - mean) / sigma) ** 2);
    },
    outputs: [
      output(
        'p_lng',
        25,
        (efficiency) => 0.07 * efficiency,
        (temperature) => temperature,
      ),
      output(
        'p_nitrogen',
        NITROGEN_HEAT_CAPACITY,
        (efficiency) => 0.01 * efficiency,
        (temperature, inletTemperature) =>
          0.9334 * inletTemperature + 0.1033 * temperature + 0.4317,
      ),
      output(
        'p_helium',
        74.14,
        (efficiency) => 0.002 * efficiency,
        (temperature, inletTemperature) => 0.9893 * inletTemperature + 0.1166 * temperature + 2.418,
      ),
    ],
  },
  {
    id: 'r_gas_cryogenic_plant_07',
    name: 'LNG · Helium',
    feed: 'methane',
    optimalTemperature: -185.66,
    warmSigma: 8.73,
    coldSigma: 9.79,
    getSeparationEnergy: (_temperature, efficiency) => 13880 * efficiency,
    getBetaReference: (temperature) => {
      const mean = -188.91107641;
      const sigma = temperature >= mean ? 9.18861988 : 11.78204842;
      return 2.17507264 * Math.exp(-0.5 * ((temperature - mean) / sigma) ** 2);
    },
    outputs: [
      output(
        'p_lng',
        25,
        (efficiency) => 0.075 * efficiency,
        (temperature) => temperature,
      ),
      output('p_helium', 74.14, (efficiency) => 0.004 * efficiency, warmProductTemperature),
    ],
  },
];

function recipeEfficiency(definition: CryogenicPlantRecipeDefinition, temperature: number): number {
  const sigma =
    temperature >= definition.optimalTemperature ? definition.warmSigma : definition.coldSigma;
  return Math.exp(-0.5 * ((temperature - definition.optimalTemperature) / sigma) ** 2);
}

function activeRecipeIdAt(feed: FeedId, temperature: number): string | null {
  let best: { readonly id: string; readonly efficiency: number } | null = null;
  for (const definition of recipes) {
    if (definition.feed !== feed) continue;
    const efficiency = recipeEfficiency(definition, temperature);
    if (!best || efficiency > best.efficiency + RECIPE_EFFICIENCY_EPSILON) {
      best = { id: definition.id, efficiency };
    }
  }
  return best && best.efficiency >= MINIMUM_RECIPE_EFFICIENCY - RECIPE_EFFICIENCY_EPSILON
    ? best.id
    : null;
}

function recipeIsInRange(definition: CryogenicPlantRecipeDefinition, temperature: number): boolean {
  return activeRecipeIdAt(definition.feed, temperature) === definition.id;
}

function baselineDuty(feed: FeedId, temperature: number): number {
  return feed === 'methane'
    ? 504.3 * (18 - temperature) + 8.71 * Math.max(0, -temperature - 165) ** 2
    : 500 * (18 - temperature);
}

function calculatePoint(
  definition: CryogenicPlantRecipeDefinition,
  boxTemperature: number,
  requestedGasFlow: number,
  inletTemperature: number,
  coolingMethod: CoolingMethod,
  coolantInletTemperature: number,
): ModelPoint {
  const feed = FEEDS[definition.feed];
  const recipeInRange = recipeIsInRange(definition, boxTemperature);
  const efficiency = recipeInRange ? recipeEfficiency(definition, boxTemperature) : 0;
  const gasFlow = recipeInRange
    ? Math.min(requestedGasFlow, getFlowCap(definition, efficiency))
    : 0;
  const products = definition.outputs.map((entry) => ({
    productId: entry.productId,
    flow: Math.min(MAX_PRODUCT_FLOW, Math.max(0, entry.getYield(efficiency) * gasFlow)),
    temperature: entry.getTemperature(boxTemperature, inletTemperature),
  }));
  const baseDuty = baselineDuty(definition.feed, boxTemperature);
  const feedSensibleHeat =
    gasFlow > 0 ? feed.heatCapacity * gasFlow * (inletTemperature - boxTemperature) : 0;
  const productEnthalpy =
    gasFlow > 0
      ? products.reduce((sum, entry, index) => {
          const outputDefinition = definition.outputs[index];
          return (
            sum + outputDefinition.heatCapacity * entry.flow * (entry.temperature - boxTemperature)
          );
        }, 0)
      : 0;
  const separationEnergy =
    gasFlow > 0
      ? definition.getSeparationEnergy(boxTemperature, efficiency, inletTemperature) * gasFlow
      : 0;
  const duty = Math.max(0, baseDuty + feedSensibleHeat - productEnthalpy + separationEnergy);
  const gasPower = gasFlow > 0 ? 25000 + feed.powerPerFlow * gasFlow : 0;

  if (coolingMethod === 'self_cooling') {
    const temperatureDelta = Math.max(0, 18 - boxTemperature);
    const idlePower = Math.max(
      (1000 / 6) * temperatureDelta,
      ((10000 / 3) * temperatureDelta ** 2) / Math.max(0.15, boxTemperature + 273.15),
    );
    const powerFactor = boxTemperature <= -70 ? 1.12 + 0.34 * efficiency : 0.92 + 0.3 * efficiency;
    const loadFactor = boxTemperature <= -70 ? 1.46 : 1.22;
    const selfPower = idlePower * (1 + (feed.heatCapacity * powerFactor * gasFlow) / 480);
    const loadPower = idlePower * (1 + (feed.heatCapacity * loadFactor * gasFlow) / 480);
    const capacity = Math.max(1, Math.min(594750 + 750 * boxTemperature, 346000 + 25000 * gasFlow));
    const selfCoolingLoadPercent = (100 * (gasPower + loadPower)) / capacity;
    return {
      boxTemperature,
      recipeInRange,
      efficiency,
      gasFlow,
      products,
      duty,
      gasPower,
      powerUse: gasPower + selfPower,
      requiredCoolantFlow: 0,
      coolantUsed: 0,
      coolantOutletTemperature: coolantInletTemperature,
      selfCoolingLoadPercent,
    };
  }

  const coolant = COOLANTS[coolingMethod];
  const returnTemperatureLimit =
    recipeInRange && definition.id === 'r_gas_cryogenic_plant_07' && coolingMethod === 'helium'
      ? 18
      : 16.2 + 0.1 * boxTemperature;
  const idleTemperatureDelta = boxTemperature - 5 - coolantInletTemperature;
  const idleFlow =
    baseDuty <= 1e-9
      ? 0
      : idleTemperatureDelta > 1e-9
        ? baseDuty / (coolant.heatCapacity * idleTemperatureDelta)
        : Number.POSITIVE_INFINITY;
  const betaReference = recipeInRange ? definition.getBetaReference(boxTemperature) : 0;
  const referenceSpan = Math.max(1, boxTemperature - feed.referenceCoolantTemperature);
  const actualSpan = Math.max(1, boxTemperature - coolantInletTemperature);
  const processFlow = idleFlow + (betaReference * referenceSpan * gasFlow) / actualSpan;
  const thermalTemperatureDelta = returnTemperatureLimit - coolantInletTemperature;
  const thermalFlow =
    thermalTemperatureDelta > 1e-9
      ? duty / (coolant.heatCapacity * thermalTemperatureDelta)
      : Number.POSITIVE_INFINITY;
  const requiredCoolantFlow = Math.max(processFlow, thermalFlow);
  const coolantUsed = Math.min(MAX_COOLANT_FLOW, requiredCoolantFlow);
  const coolantOutletTemperature =
    coolantUsed > 1e-9
      ? coolantInletTemperature + duty / (coolant.heatCapacity * coolantUsed)
      : coolantInletTemperature;

  return {
    boxTemperature,
    recipeInRange,
    efficiency,
    gasFlow,
    products,
    duty,
    gasPower,
    powerUse: gasPower,
    requiredCoolantFlow,
    coolantUsed,
    coolantOutletTemperature,
    selfCoolingLoadPercent: 0,
  };
}

function getNumberSetting(
  settings: Record<string, unknown>,
  key: string,
  fallback: number,
): number {
  const value = settings[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function getCoolingMethod(value: unknown): CoolingMethod {
  return value === 'self_cooling' ||
    value === 'nitrogen' ||
    value === 'hydrogen' ||
    value === 'helium'
    ? value
    : 'nitrogen';
}

function getFlowCap(definition: CryogenicPlantRecipeDefinition, efficiency: number): number {
  const maximumYield = Math.max(
    0,
    ...definition.outputs.map((entry) => entry.getYield(efficiency)),
  );
  return maximumYield > 0 ? MAX_PRODUCT_FLOW / maximumYield : 0;
}

function computeCryogenicPlant(
  definition: CryogenicPlantRecipeDefinition,
  settings: Record<string, unknown>,
): Recipe {
  const feed = FEEDS[definition.feed];
  const coolingMethod = getCoolingMethod(settings.cooling_method);
  const coolant = coolingMethod === 'self_cooling' ? null : COOLANTS[coolingMethod];
  const inletTemperature = Math.max(
    -273.15,
    getNumberSetting(settings, 'input_temperature', feed.defaultInletTemperature),
  );
  const coolantInletTemperature = Math.max(
    -273.15,
    getNumberSetting(
      settings,
      'coolant_inlet_temperature',
      coolant?.defaultInletTemperature ?? COOLANTS.nitrogen.defaultInletTemperature,
    ),
  );
  const targetTemperature = Math.max(
    MIN_BOX_TEMPERATURE,
    Math.min(
      MAX_BOX_TEMPERATURE,
      getNumberSetting(settings, 'target_coldbox_temperature', definition.optimalTemperature),
    ),
  );
  const requestedGasFlow = Math.max(
    0,
    Math.min(MAX_GAS_FLOW, getNumberSetting(settings, 'target_gas_flow', 100)),
  );
  let point = calculatePoint(
    definition,
    targetTemperature,
    requestedGasFlow,
    inletTemperature,
    coolingMethod,
    coolantInletTemperature,
  );
  const canMeetCoolingRequirement = (candidate: ModelPoint) =>
    coolingMethod === 'self_cooling'
      ? candidate.selfCoolingLoadPercent <= 100 + RECIPE_EFFICIENCY_EPSILON
      : candidate.requiredCoolantFlow <= MAX_COOLANT_FLOW + RECIPE_EFFICIENCY_EPSILON;

  if (!canMeetCoolingRequirement(point)) {
    let foundPoint: ModelPoint | null = null;
    for (let step = 1; step <= 2910; step += 1) {
      const temperature = Math.min(MAX_BOX_TEMPERATURE, targetTemperature + step * 0.1);
      const candidate = calculatePoint(
        definition,
        temperature,
        requestedGasFlow,
        inletTemperature,
        coolingMethod,
        coolantInletTemperature,
      );
      if (canMeetCoolingRequirement(candidate)) {
        foundPoint = candidate;
        break;
      }
      if (temperature >= MAX_BOX_TEMPERATURE) break;
    }
    point =
      foundPoint ??
      calculatePoint(
        definition,
        MAX_BOX_TEMPERATURE,
        requestedGasFlow,
        inletTemperature,
        coolingMethod,
        coolantInletTemperature,
      );
  }

  const outsideRecipeRange = !point.recipeInRange;
  const recipe: Recipe = {
    id: definition.id,
    name: outsideRecipeRange ? 'Outside recipe range' : definition.name,
    machine_id: 'm_gas_cryogenic_plant',
    cycle_time: 1,
    power_use: point.powerUse,
    power_type: 'MV',
    pollution: 0,
    inputs: [
      {
        product_id: feed.productId,
        quantity: point.gasFlow,
        allowZeroQuantity: true,
      },
      ...(coolant
        ? [
            {
              product_id: coolant.productId,
              quantity: point.coolantUsed,
              allowZeroQuantity: true,
              product_link_id: 'coolant',
            },
          ]
        : []),
    ],
    outputs: [
      ...point.products.map((entry) => ({
        product_id: entry.productId,
        quantity: entry.flow,
        temperature: entry.temperature,
        allowZeroQuantity: true,
      })),
      ...(coolant
        ? [
            {
              product_id: coolant.productId,
              quantity: point.coolantUsed,
              temperature: point.coolantOutletTemperature,
              allowZeroQuantity: true,
              product_link_id: 'coolant',
            },
          ]
        : []),
    ],
  };

  return recipe;
}

const coolingOptions = [
  { label: 'Self-cooling', value: 'self_cooling' },
  { label: 'Nitrogen', value: 'nitrogen' },
  { label: 'Hydrogen', value: 'hydrogen' },
  { label: 'Helium', value: 'helium' },
];

export const gas_cryogenic_plant_recipes: SpecialRecipe[] = recipes.map((definition) => ({
  id: definition.id,
  name: definition.name,
  machine_id: 'm_gas_cryogenic_plant',
  description:
    'Models recipe efficiency, gas outflows, heat duty, and self-cooling or linked coolant circulation for the selected coldbox recipe.',
  settings: {
    input_temperature: {
      type: 'number',
      label: 'Gas Inlet Temperature (°C)',
      default: FEEDS[definition.feed].defaultInletTemperature,
      min: -273.15,
    },
    cooling_method: {
      type: 'select',
      label: 'Cooling Method',
      default: FEEDS[definition.feed].defaultCoolingMethod,
      options: coolingOptions,
    },
    coolant_inlet_temperature: {
      type: 'number',
      label: 'Coolant Inlet Temperature (°C)',
      default: COOLANTS[FEEDS[definition.feed].defaultCoolingMethod].defaultInletTemperature,
      min: -273.15,
    },
    target_coldbox_temperature: {
      type: 'number',
      label: 'Target Coldbox Temperature (°C)',
      default: definition.optimalTemperature,
      min: MIN_BOX_TEMPERATURE,
      max: MAX_BOX_TEMPERATURE,
      step: 0.1,
    },
    target_gas_flow: {
      type: 'number',
      label: 'Target Gas Flow (L/s)',
      default: 100,
      min: 0,
      max: MAX_GAS_FLOW,
      step: 0.1,
    },
  },
  inputTemperatureSettings: {
    0: 'input_temperature',
    1: 'coolant_inlet_temperature',
  },
  compute: (settings) => computeCryogenicPlant(definition, settings),
}));
