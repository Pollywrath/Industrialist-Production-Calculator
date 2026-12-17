import type { Recipe } from '../../../../types/data';
import type { SelectSettingDefinition, SpecialRecipe } from '../../../../types/specialRecipes';

interface Booster {
  productId: string;
  inputQuantity: number;
  outputMultiplier: number;
  powerMultiplier: number;
}

interface ItemBooster extends Booster {
  fluidRequirementMultiplier: number;
}

const FLUID_BOOSTERS = {
  p_nitrogen: {
    productId: 'p_nitrogen',
    inputQuantity: 20,
    outputMultiplier: 5 / 3,
    powerMultiplier: 1.75,
  },
  p_pressurized_nitrogen: {
    productId: 'p_pressurized_nitrogen',
    inputQuantity: 2,
    outputMultiplier: 2.5,
    powerMultiplier: 2.5,
  },
  p_machine_oil: {
    productId: 'p_machine_oil',
    inputQuantity: 1,
    outputMultiplier: 3.2,
    powerMultiplier: 4,
  },
} satisfies Record<string, Booster>;

const ITEM_BOOSTERS = {
  p_sand: {
    productId: 'p_sand',
    inputQuantity: 1,
    outputMultiplier: 1.25,
    powerMultiplier: 2,
    fluidRequirementMultiplier: 0.5,
  },
  p_aggregate: {
    productId: 'p_aggregate',
    inputQuantity: 1,
    outputMultiplier: 2.5,
    powerMultiplier: 2,
    fluidRequirementMultiplier: 1,
  },
} satisfies Record<string, ItemBooster>;

type FluidBoosterId = keyof typeof FLUID_BOOSTERS;
type ItemBoosterId = keyof typeof ITEM_BOOSTERS;

interface NaturalGasWellOptions {
  fluidBooster: FluidBoosterId | '';
  fluidInputPerSecond: number;
  itemBooster: ItemBoosterId | '';
  itemInputPerSecond: number;
}

interface SteadyStateMetrics {
  outputMultiplier: number;
  powerMultiplier: number;
  fluidConsumptionPerSecond: number;
  itemConsumptionPerSecond: number;
}

interface CycleTotals {
  outputMultiplier: number;
  powerMultiplier: number;
  fluidConsumptionHundredths: number;
  itemConsumptionHundredths: number;
}

interface LegacyRecipeDefinition {
  id: string;
  name: string;
  fluidBooster?: FluidBoosterId;
  itemBooster?: ItemBoosterId;
}

const LEGACY_RECIPES: LegacyRecipeDefinition[] = [
  {
    id: 'r_natural_gas_well_02',
    name: 'Raw Gas /w Nitrogen',
    fluidBooster: 'p_nitrogen',
  },
  {
    id: 'r_natural_gas_well_03',
    name: 'Raw Gas /w Pressurized N2',
    fluidBooster: 'p_pressurized_nitrogen',
  },
  {
    id: 'r_natural_gas_well_04',
    name: 'Raw Gas /w Machine Oil',
    fluidBooster: 'p_machine_oil',
  },
  { id: 'r_natural_gas_well_05', name: 'Raw Gas /w Sand', itemBooster: 'p_sand' },
  {
    id: 'r_natural_gas_well_06',
    name: 'Raw Gas /w Aggregate',
    itemBooster: 'p_aggregate',
  },
  {
    id: 'r_natural_gas_well_07',
    name: 'Raw Gas /w N2 + Sand',
    fluidBooster: 'p_nitrogen',
    itemBooster: 'p_sand',
  },
  {
    id: 'r_natural_gas_well_08',
    name: 'Raw Gas /w Pressurized N2 + Sand',
    fluidBooster: 'p_pressurized_nitrogen',
    itemBooster: 'p_sand',
  },
  {
    id: 'r_natural_gas_well_09',
    name: 'Raw Gas /w Machine Oil + Sand',
    fluidBooster: 'p_machine_oil',
    itemBooster: 'p_sand',
  },
  {
    id: 'r_natural_gas_well_10',
    name: 'Raw Gas /w N2 + Aggregate',
    fluidBooster: 'p_nitrogen',
    itemBooster: 'p_aggregate',
  },
  {
    id: 'r_natural_gas_well_11',
    name: 'Raw Gas /w Pressurized N2 + Aggregate',
    fluidBooster: 'p_pressurized_nitrogen',
    itemBooster: 'p_aggregate',
  },
  {
    id: 'r_natural_gas_well_12',
    name: 'Raw Gas /w Machine Oil + Aggregate',
    fluidBooster: 'p_machine_oil',
    itemBooster: 'p_aggregate',
  },
];

function isFluidBoosterId(value: unknown): value is FluidBoosterId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FLUID_BOOSTERS, value);
}

function isItemBoosterId(value: unknown): value is ItemBoosterId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ITEM_BOOSTERS, value);
}

function getFluidBooster(value: unknown): Booster | undefined {
  return isFluidBoosterId(value) ? FLUID_BOOSTERS[value] : undefined;
}

function getItemBooster(value: unknown): ItemBooster | undefined {
  return isItemBoosterId(value) ? ITEM_BOOSTERS[value] : undefined;
}

function getInputRate(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function getInputRateHundredths(value: unknown, maximum: number): number {
  return Math.min(
    Math.round((getInputRate(value) + Number.EPSILON) * INPUT_RATE_SCALE),
    Math.round(maximum * INPUT_RATE_SCALE),
  );
}

function getRequiredHundredths(quantity: number): number {
  return Math.round(quantity * INPUT_RATE_SCALE);
}

function getSingleBoosterMetrics(
  fluid: Booster | undefined,
  fluidInputHundredths: number,
  item: ItemBooster | undefined,
  itemInputHundredths: number,
): SteadyStateMetrics {
  const fluidRequirement = fluid ? getRequiredHundredths(fluid.inputQuantity) : 0;
  const itemRequirement = item ? getRequiredHundredths(item.inputQuantity) : 0;
  const fluidFrequency = fluidRequirement ? fluidInputHundredths / fluidRequirement : 0;
  const itemFrequency = itemRequirement ? itemInputHundredths / itemRequirement : 0;
  const fluidOutputMultiplier = 1 + fluidFrequency * ((fluid?.outputMultiplier ?? 1) - 1);
  const itemOutputMultiplier = 1 + itemFrequency * ((item?.outputMultiplier ?? 1) - 1);
  const fluidPowerMultiplier = 1 + fluidFrequency * ((fluid?.powerMultiplier ?? 1) - 1);
  const itemPowerMultiplier = 1 + itemFrequency * ((item?.powerMultiplier ?? 1) - 1);

  return {
    outputMultiplier: fluidOutputMultiplier * itemOutputMultiplier,
    powerMultiplier: fluidPowerMultiplier * itemPowerMultiplier,
    fluidConsumptionPerSecond: fluidInputHundredths / INPUT_RATE_SCALE,
    itemConsumptionPerSecond: itemInputHundredths / INPUT_RATE_SCALE,
  };
}

function greatestCommonDivisor(left: number, right: number): number {
  let a = left;
  let b = right;
  while (b !== 0) {
    [a, b] = [b, a % b];
  }
  return a;
}

function getActivationPeriod(rate: number, requirement: number): number {
  return rate === 0 ? 1 : requirement / greatestCommonDivisor(rate, requirement);
}

function isBoosterActive(cycle: number, rate: number, requirement: number): boolean {
  return rate > 0 && (cycle * rate) % requirement < rate;
}

function getCycleMetrics(
  fluid: Booster,
  fluidInputHundredths: number,
  item: ItemBooster,
  itemInputHundredths: number,
): SteadyStateMetrics {
  const fluidRequirement = getRequiredHundredths(fluid.inputQuantity);
  const itemRequirement = getRequiredHundredths(item.inputQuantity);
  const fluidPeriod = getActivationPeriod(fluidInputHundredths, fluidRequirement);
  const itemPeriod = getActivationPeriod(itemInputHundredths, itemRequirement);
  const period = (fluidPeriod / greatestCommonDivisor(fluidPeriod, itemPeriod)) * itemPeriod;
  let outputMultiplier = 0;
  let powerMultiplier = 0;
  let fluidConsumptionHundredths = 0;
  let itemConsumptionHundredths = 0;

  for (let cycle = 1; cycle <= period; cycle++) {
    const fluidActive = isBoosterActive(cycle, fluidInputHundredths, fluidRequirement);
    const itemActive = isBoosterActive(cycle, itemInputHundredths, itemRequirement);
    outputMultiplier +=
      (fluidActive ? fluid.outputMultiplier : 1) * (itemActive ? item.outputMultiplier : 1);
    powerMultiplier +=
      (fluidActive ? fluid.powerMultiplier : 1) * (itemActive ? item.powerMultiplier : 1);
    if (fluidActive) fluidConsumptionHundredths += fluidRequirement;
    if (itemActive) itemConsumptionHundredths += itemRequirement;
  }

  return {
    outputMultiplier: outputMultiplier / period,
    powerMultiplier: powerMultiplier / period,
    fluidConsumptionPerSecond: fluidConsumptionHundredths / period / INPUT_RATE_SCALE,
    itemConsumptionPerSecond: itemConsumptionHundredths / period / INPUT_RATE_SCALE,
  };
}

function averageCycleTotals(totals: CycleTotals[], start: number, end: number): SteadyStateMetrics {
  const period = end - start;
  const startTotals = totals[start];
  const endTotals = totals[end];

  return {
    outputMultiplier: (endTotals.outputMultiplier - startTotals.outputMultiplier) / period,
    powerMultiplier: (endTotals.powerMultiplier - startTotals.powerMultiplier) / period,
    fluidConsumptionPerSecond:
      (endTotals.fluidConsumptionHundredths - startTotals.fluidConsumptionHundredths) /
      period /
      INPUT_RATE_SCALE,
    itemConsumptionPerSecond:
      (endTotals.itemConsumptionHundredths - startTotals.itemConsumptionHundredths) /
      period /
      INPUT_RATE_SCALE,
  };
}

function simulateSandSteadyState(
  fluid: Booster,
  fluidInputHundredths: number,
  item: ItemBooster,
  itemInputHundredths: number,
): SteadyStateMetrics {
  const fluidCapacity = getRequiredHundredths(fluid.inputQuantity);
  const itemCapacity = getRequiredHundredths(item.inputQuantity);
  const itemPeriod = getActivationPeriod(itemInputHundredths, itemCapacity);
  const itemSchedule = Array.from({ length: itemPeriod }, (_, index) =>
    isBoosterActive(index + 1, itemInputHundredths, itemCapacity),
  );
  const fluidRequirements = itemSchedule.map((itemActive) =>
    itemActive ? Math.round(fluidCapacity * item.fluidRequirementMultiplier) : fluidCapacity,
  );
  const fluidDemandPerPeriod = fluidRequirements.reduce((total, required) => total + required, 0);
  const fluidSurplusPerPeriod = fluidInputHundredths * itemPeriod - fluidDemandPerPeriod;
  let requiredStartingInventory = 0;
  let cumulativeFluidRequirement = 0;
  for (let index = 0; index < itemPeriod; index++) {
    cumulativeFluidRequirement += fluidRequirements[index];
    requiredStartingInventory = Math.max(
      requiredStartingInventory,
      cumulativeFluidRequirement - (index + 1) * fluidInputHundredths,
    );
  }
  requiredStartingInventory = Math.max(0, requiredStartingInventory);

  const seenStates = new Map<string, number>();
  const totals: CycleTotals[] = [
    {
      outputMultiplier: 0,
      powerMultiplier: 0,
      fluidConsumptionHundredths: 0,
      itemConsumptionHundredths: 0,
    },
  ];
  let fluidInventory = 0;
  let itemInventory = 0;

  while (true) {
    if (
      itemInventory === 0 &&
      fluidSurplusPerPeriod >= 0 &&
      fluidInventory >= requiredStartingInventory
    ) {
      let outputMultiplier = 0;
      let powerMultiplier = 0;
      let itemConsumptionHundredths = 0;
      for (let index = 0; index < itemPeriod; index++) {
        const itemActive = itemSchedule[index];
        outputMultiplier += fluid.outputMultiplier * (itemActive ? item.outputMultiplier : 1);
        powerMultiplier += fluid.powerMultiplier * (itemActive ? item.powerMultiplier : 1);
        if (itemActive) itemConsumptionHundredths += itemCapacity;
      }

      return {
        outputMultiplier: outputMultiplier / itemPeriod,
        powerMultiplier: powerMultiplier / itemPeriod,
        fluidConsumptionPerSecond: fluidDemandPerPeriod / itemPeriod / INPUT_RATE_SCALE,
        itemConsumptionPerSecond: itemConsumptionHundredths / itemPeriod / INPUT_RATE_SCALE,
      };
    }

    const state = `${fluidInventory}:${itemInventory}`;
    const cycleStart = seenStates.get(state);
    if (cycleStart !== undefined) {
      return averageCycleTotals(totals, cycleStart, totals.length - 1);
    }
    seenStates.set(state, totals.length - 1);

    fluidInventory += fluidInputHundredths;
    itemInventory += itemInputHundredths;

    const itemActive = itemInventory >= itemCapacity;
    if (itemActive) itemInventory -= itemCapacity;

    const fluidRequirement = itemActive
      ? Math.round(fluidCapacity * item.fluidRequirementMultiplier)
      : fluidCapacity;
    const fluidActive = fluidInventory >= fluidRequirement;
    if (fluidActive) fluidInventory -= fluidRequirement;

    const previousTotals = totals[totals.length - 1];
    totals.push({
      outputMultiplier:
        previousTotals.outputMultiplier +
        (fluidActive ? fluid.outputMultiplier : 1) * (itemActive ? item.outputMultiplier : 1),
      powerMultiplier:
        previousTotals.powerMultiplier +
        (fluidActive ? fluid.powerMultiplier : 1) * (itemActive ? item.powerMultiplier : 1),
      fluidConsumptionHundredths:
        previousTotals.fluidConsumptionHundredths + (fluidActive ? fluidRequirement : 0),
      itemConsumptionHundredths:
        previousTotals.itemConsumptionHundredths + (itemActive ? itemCapacity : 0),
    });
  }
}

function getFluidSelectDefinition(defaultValue: string): SelectSettingDefinition {
  return {
    type: 'select',
    label: 'Fluid Booster',
    default: defaultValue,
    options: [
      { label: 'None', value: '' },
      { label: 'Nitrogen', value: 'p_nitrogen' },
      { label: 'Pressurized Nitrogen', value: 'p_pressurized_nitrogen' },
      { label: 'Machine Oil', value: 'p_machine_oil' },
    ],
  };
}

function getItemSelectDefinition(defaultValue: string): SelectSettingDefinition {
  return {
    type: 'select',
    label: 'Item Booster',
    default: defaultValue,
    options: [
      { label: 'None', value: '' },
      { label: 'Sand', value: 'p_sand' },
      { label: 'Aggregate', value: 'p_aggregate' },
    ],
  };
}

function getNaturalGasWellSettings(
  defaultFluid: FluidBoosterId | '',
  defaultItem: ItemBoosterId | '',
) {
  return {
    fluid_booster: getFluidSelectDefinition(defaultFluid),
    fluid_input_per_second: {
      type: 'number' as const,
      label: 'Fluid Booster Flow Rate (/s; may differ from displayed consumption)',
      default: defaultFluid ? FLUID_BOOSTERS[defaultFluid].inputQuantity : 0,
      min: 0,
      step: 0.01,
      getMax: (settings: Record<string, unknown>) =>
        getFluidBooster(settings.fluid_booster)?.inputQuantity ?? 0,
    },
    item_booster: getItemSelectDefinition(defaultItem),
    item_input_per_second: {
      type: 'number' as const,
      label: 'Item Booster Flow Rate (/s; may differ from displayed consumption)',
      default: defaultItem ? ITEM_BOOSTERS[defaultItem].inputQuantity : 0,
      min: 0,
      step: 0.01,
      getMax: (settings: Record<string, unknown>) =>
        getItemBooster(settings.item_booster)?.inputQuantity ?? 0,
    },
  };
}

const LEGACY_RECIPE_DEFAULTS = LEGACY_RECIPES.map((definition) => ({
  ...definition,
  defaultSettings: {
    fluid_booster: definition.fluidBooster ?? '',
    fluid_input_per_second: definition.fluidBooster
      ? FLUID_BOOSTERS[definition.fluidBooster].inputQuantity
      : 0,
    item_booster: definition.itemBooster ?? '',
    item_input_per_second: definition.itemBooster
      ? ITEM_BOOSTERS[definition.itemBooster].inputQuantity
      : 0,
  },
}));

const INPUT_RATE_SCALE = 100;

const naturalGasWell: SpecialRecipe = {
  id: 'r_natural_gas_well_01',
  name: 'Raw Gas',
  machine_id: 'm_natural_gas_well',
  description:
    'Booster inputs carry over until a full dose is available; the base well runs while boosters wait. When both are active, their output and power multipliers multiply. Sand halves the fluid requirement while active.',
  compatibilityAliases: LEGACY_RECIPE_DEFAULTS.map(({ id, name, defaultSettings }) => ({
    id,
    name,
    defaultSettings,
  })),
  potentialInputs: [...Object.keys(FLUID_BOOSTERS), ...Object.keys(ITEM_BOOSTERS)],
  potentialOutputs: ['p_raw_gas'],
  settings: getNaturalGasWellSettings('', ''),
  compute: (settings): Recipe => {
    const options: NaturalGasWellOptions = {
      fluidBooster: isFluidBoosterId(settings.fluid_booster) ? settings.fluid_booster : '',
      fluidInputPerSecond: getInputRate(settings.fluid_input_per_second),
      itemBooster: isItemBoosterId(settings.item_booster) ? settings.item_booster : '',
      itemInputPerSecond: getInputRate(settings.item_input_per_second),
    };
    const fluid = getFluidBooster(options.fluidBooster);
    const item = getItemBooster(options.itemBooster);
    const fluidInputHundredths = getInputRateHundredths(
      options.fluidInputPerSecond,
      fluid?.inputQuantity ?? 0,
    );
    const itemInputHundredths = getInputRateHundredths(
      options.itemInputPerSecond,
      item?.inputQuantity ?? 0,
    );
    const metrics =
      fluid && item
        ? item.fluidRequirementMultiplier < 1
          ? simulateSandSteadyState(fluid, fluidInputHundredths, item, itemInputHundredths)
          : getCycleMetrics(fluid, fluidInputHundredths, item, itemInputHundredths)
        : getSingleBoosterMetrics(fluid, fluidInputHundredths, item, itemInputHundredths);

    const inputs = [
      ...(fluid
        ? [
            {
              product_id: fluid.productId,
              quantity: metrics.fluidConsumptionPerSecond,
              port_ids: ['m_natural_gas_well_port_1'],
            },
          ]
        : []),
      ...(item
        ? [
            {
              product_id: item.productId,
              quantity: metrics.itemConsumptionPerSecond,
              port_ids: ['m_natural_gas_well_port_2'],
            },
          ]
        : []),
    ];
    const boosterName = [fluid?.productId, item?.productId]
      .filter((productId): productId is string => !!productId)
      .map((productId) => {
        if (productId === 'p_nitrogen') return 'Nitrogen';
        if (productId === 'p_pressurized_nitrogen') return 'Pressurized N2';
        if (productId === 'p_machine_oil') return 'Machine Oil';
        if (productId === 'p_sand') return 'Sand';
        return 'Aggregate';
      })
      .join(' + ');

    return {
      id: 'r_natural_gas_well_01',
      name: boosterName ? `Raw Gas /w ${boosterName}` : 'Raw Gas',
      machine_id: 'm_natural_gas_well',
      cycle_time: 1,
      power_use: 45000 * metrics.powerMultiplier,
      power_type: 'MV',
      pollution: 0.432,
      inputs,
      outputs: [
        {
          product_id: 'p_raw_gas',
          quantity: 30 * metrics.outputMultiplier,
          temperature: 18,
          port_ids: ['m_natural_gas_well_port_4', 'm_natural_gas_well_port_3'],
        },
      ],
    };
  },
};

export const natural_gas_well = naturalGasWell;
