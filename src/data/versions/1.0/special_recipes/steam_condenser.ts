import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { clamp } from '../../../../utils/precision';
import { formatTemperature } from '../../../../utils/unitFormatting';

const MAX_COOLANT_FLOW = 800;
const MAX_STEAM_FLOW = 24000;
const DEFAULT_COOLANT_FLOW = MAX_COOLANT_FLOW;
const DEFAULT_STEAM_FLOW = MAX_STEAM_FLOW;
const STEAM_PER_CONDENSATE = 30;
const MAX_CONDENSATE_PER_COOLANT = 2;
const HEAT_CAPACITY_COEFFICIENT = 0.233316;
const HEAT_LOAD_OFFSET = 2.98487;

export interface CondenserSteadyStateResult {
  coolantFlow: number;
  steamFlow: number;
  actualSteamFlow: number;
  actualCondensate: number;
  tCoolant: number;
  tCoolantOutput: number;
  tCondensate: number;
  isCondensing: boolean;
  threshold: number;
  hypCondensate: number;
}

function computeSteadyState(
  coolantTemp: number,
  steamTemp: number,
  steamFlow: number,
  coolantFlow: number = DEFAULT_COOLANT_FLOW,
): CondenserSteadyStateResult {
  const f = Number.isFinite(coolantFlow) ? clamp(coolantFlow, 0, MAX_COOLANT_FLOW) : 0;
  const q = Number.isFinite(steamFlow) ? clamp(steamFlow, 0, MAX_STEAM_FLOW) : 0;

  const threshold = steamTemp < 100 ? 100 : Math.min(100, steamTemp - 50);
  const maxCondensate = Math.min(q / STEAM_PER_CONDENSATE, MAX_CONDENSATE_PER_COOLANT * f);
  const heatLoad = HEAT_CAPACITY_COEFFICIENT * steamTemp + HEAT_LOAD_OFFSET;
  const hypCondensate =
    f > 0 && maxCondensate > 0
      ? (heatLoad * maxCondensate + f * coolantTemp) /
        (HEAT_CAPACITY_COEFFICIENT * maxCondensate + f)
      : coolantTemp;

  let actualCondensate = 0;
  if (f > 0 && maxCondensate > 0 && coolantTemp < threshold) {
    const denominator = HEAT_CAPACITY_COEFFICIENT * (steamTemp - threshold) + HEAT_LOAD_OFFSET;
    actualCondensate =
      hypCondensate <= threshold
        ? maxCondensate
        : denominator > 0
          ? clamp((f * (threshold - coolantTemp)) / denominator, 0, maxCondensate)
          : 0;
  }
  const isCondensing = actualCondensate > 0;
  const tCoolantOutput = isCondensing
    ? (heatLoad * actualCondensate + f * coolantTemp) /
      (HEAT_CAPACITY_COEFFICIENT * actualCondensate + f)
    : coolantTemp;

  return {
    coolantFlow: f,
    steamFlow: q,
    actualSteamFlow: actualCondensate * STEAM_PER_CONDENSATE,
    actualCondensate,
    tCoolant: tCoolantOutput,
    tCoolantOutput,
    tCondensate: isCondensing ? tCoolantOutput : steamTemp,
    isCondensing,
    threshold,
    hypCondensate,
  };
}

function getConfiguredSteamFlow(settings: Record<string, unknown>): number {
  return (settings.steam_flow as number) ?? DEFAULT_STEAM_FLOW;
}

function getConfiguredCoolantFlow(settings: Record<string, unknown>): number {
  return (settings.coolant_flow as number) ?? DEFAULT_COOLANT_FLOW;
}

function getMaximumCoolantTemperature(
  settings: Record<string, unknown>,
  steamTemp: number,
): number | null {
  const steamFlow = getConfiguredSteamFlow(settings);
  const coolantFlow = getConfiguredCoolantFlow(settings);
  const f = Number.isFinite(coolantFlow) ? clamp(coolantFlow, 0, MAX_COOLANT_FLOW) : 0;
  const q = Number.isFinite(steamFlow) ? clamp(steamFlow, 0, MAX_STEAM_FLOW) : 0;
  const threshold = steamTemp < 100 ? 100 : Math.min(100, steamTemp - 50);
  const maxCondensate = Math.min(q / STEAM_PER_CONDENSATE, MAX_CONDENSATE_PER_COOLANT * f);
  const heatLoad = HEAT_CAPACITY_COEFFICIENT * steamTemp + HEAT_LOAD_OFFSET;
  const denominator = HEAT_CAPACITY_COEFFICIENT * (steamTemp - threshold) + HEAT_LOAD_OFFSET;
  const canCondense = (coolantTemp: number): boolean => {
    if (!(f > 0 && maxCondensate > 0 && coolantTemp < threshold)) return false;
    const hypCondensate =
      (heatLoad * maxCondensate + f * coolantTemp) /
      (HEAT_CAPACITY_COEFFICIENT * maxCondensate + f);
    const actualCondensate =
      hypCondensate <= threshold
        ? maxCondensate
        : denominator > 0
          ? clamp((f * (threshold - coolantTemp)) / denominator, 0, maxCondensate)
          : 0;
    return actualCondensate > 0;
  };
  let low = -273.15;
  let high = 1_000_000;
  if (!canCondense(low)) return null;

  for (let iteration = 0; iteration < 48; iteration += 1) {
    const midpoint = (low + high) / 2;
    if (canCondense(midpoint)) {
      low = midpoint;
    } else {
      high = midpoint;
    }
  }
  return low - 1e-6;
}

const r_steam_condenser_01Base: SpecialRecipe['base'] = {
  id: 'r_steam_condenser_01',
  name: 'Steam Condensation',
  machine_id: 'm_steam_condenser',
  cycle_time: 1,
  power_use: 500000,
  power_type: 'MV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 800,
      product_link_id: 'coolant',
      port_ids: ['m_steam_condenser_port_2', 'm_steam_condenser_port_1'],
    },
    {
      product_id: 'p_low_pressure_steam',
      quantity: 24000,
      port_ids: ['m_steam_condenser_port_4', 'm_steam_condenser_port_3'],
    },
  ],
  outputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 800,
      temperature: 58.3943661971831,
      product_link_id: 'coolant',
      port_ids: ['m_steam_condenser_port_7', 'm_steam_condenser_port_6'],
    },
    {
      product_id: 'p_condensate',
      quantity: 800,
      temperature: 58.3943661971831,
      port_ids: ['m_steam_condenser_port_5'],
    },
  ],
};

const r_steam_condenser_01: SpecialRecipe = {
  base: r_steam_condenser_01Base,

  description:
    'Condenses low pressure steam using distilled water. Steam consumption adjusts to the cooling capacity and temperature limit.',
  potentialInputs: ['p_distilled_water', 'p_low_pressure_steam'],
  potentialOutputs: ['p_distilled_water', 'p_condensate'],
  thermal: {
    inlets: { 0: 'coolant_temp', 1: 'steam_temp' },
    requirements: {
      0: {
        max: ({ settings, temperatures }) =>
          getMaximumCoolantTemperature(settings, temperatures[1]) ?? undefined,
      },
    },
  },
  getAutocompleteInputTemperatureRange: (settings, inputIndex, _productId, context) => {
    if (inputIndex !== 0) return null;
    const maximum = getMaximumCoolantTemperature(settings, context.temperatures[1]);
    return maximum === null ? null : { max: maximum };
  },
  settings: {
    coolant_temp: {
      type: 'number',
      label: 'Coolant Temp (°C)',
      default: 21,
      min: -273.15,
    },
    steam_temp: {
      type: 'number',
      label: 'Steam Temp (°C)',
      default: 198,
      min: -273.15,
    },
    coolant_flow: {
      type: 'number',
      label: 'Distilled Water Flow',
      default: DEFAULT_COOLANT_FLOW,
      min: 0,
      max: MAX_COOLANT_FLOW,
      step: 1,
    },
    steam_flow: {
      type: 'number',
      label: 'Input Steam Flow',
      default: DEFAULT_STEAM_FLOW,
      min: 0,
      max: 24000,
      step: 100,
      dynamicLabel: (settings, _globalSettings, context) => {
        const coolantTemp = context?.temperatures[0] ?? (settings.coolant_temp as number);
        const steamTemp = context?.temperatures[1] ?? (settings.steam_temp as number);
        const coolantFlow = getConfiguredCoolantFlow(settings);
        const steamFlow = getConfiguredSteamFlow(settings);

        const result = computeSteadyState(coolantTemp, steamTemp, steamFlow, coolantFlow);
        if (result.isCondensing) {
          return `Input Steam Flow - Status: Condensing (Coolant Out: ${formatTemperature(result.tCoolantOutput)}, Condensate: ${formatTemperature(result.tCondensate)})`;
        }
        return `Input Steam Flow - Status: Condensation Shut Off (temperature limit ${formatTemperature(result.threshold)} or insufficient flow)`;
      },
    },
  },
  compute: (context) => {
    const temperatures = context.temperatures;
    const settings = context.settings;
    const coolantTemp = temperatures[0] as number;
    const steamTemp = temperatures[1] as number;
    const coolantFlow = getConfiguredCoolantFlow(settings);
    const steamFlow = getConfiguredSteamFlow(settings);

    const result = computeSteadyState(coolantTemp, steamTemp, steamFlow, coolantFlow);

    const recipe = {
      inputs: [
        {
          product_id: 'p_distilled_water',
          quantity: result.coolantFlow,
          product_link_id: 'coolant',
          port_ids: ['m_steam_condenser_port_2', 'm_steam_condenser_port_1'],
        },
        {
          product_id: 'p_low_pressure_steam',
          quantity: result.actualSteamFlow,
          port_ids: ['m_steam_condenser_port_4', 'm_steam_condenser_port_3'],
        },
      ],
      outputs: [
        {
          product_id: 'p_distilled_water',
          quantity: result.coolantFlow,
          temperature: result.tCoolantOutput,
          product_link_id: 'coolant',
          port_ids: ['m_steam_condenser_port_7', 'm_steam_condenser_port_6'],
        },
        {
          product_id: 'p_condensate',
          quantity: result.actualCondensate,
          temperature: result.tCondensate,
          port_ids: ['m_steam_condenser_port_5'],
        },
      ],
    };

    return recipe;
  },
  linkedFlowStreams: [
    {
      id: 'coolant',
      inputIndex: 0,
      outputIndex: 0,
      getMaximumFlowPerMachine: () => MAX_COOLANT_FLOW,
    },
  ],
};

export { r_steam_condenser_01 };

export { computeSteadyState };
