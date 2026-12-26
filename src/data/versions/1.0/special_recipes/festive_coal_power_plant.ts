import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { clamp, roundTo } from '../../../../utils/precision';

const AMBIENT_TEMP = 18;
const WATER_FLOW = 400;
const PRESSURIZATION = 4;
const OUTPUT_PRESSURE = PRESSURIZATION * 7;
const SAFE_TEMP_MAX = 500;
const SAFE_PRESSURE_MAX = 12;
const MIN_SILO_WATER = 20000;
const MAX_SILO_WATER = 400000;
const FINITE_LIMIT = 1e100;
const STEADY_STATE_CACHE_LIMIT = 128;
const WARM_STATE_CACHE_LIMIT = 64;
const RELAXED_SOLVE_MAX_ITERATIONS = 1600;
const RELAXED_SOLVE_STAGNATION_WINDOW = 200;
const RELAXED_SOLVE_MIN_IMPROVEMENT = 1e-7;

interface Controls {
  coalPct: number;
  airPct: number;
  exhaustPct: number;
}

interface CppState {
  temp: number;
  air: number;
  exhaust: number;
  fireboxPressure: number;
}

interface CppEval {
  next: CppState;
  coalBurn: number;
  burnCapacity: number;
  exhaustOutput: number;
  cppPowerUse: number;
  outputTemp: number;
  systemPressure: number;
  steamPressureLevel: number;
  finite: boolean;
}

interface CppSteadyStateResult {
  state: CppState;
  eval: CppEval;
  siloTemp: number;
  stable: boolean;
  working: boolean;
}

const steadyStateCache = new Map<string, CppSteadyStateResult>();
const warmStateCache = new Map<string, CppState>();

function sqr(value: number): number {
  return value * value;
}

function isFiniteValue(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value) < FINITE_LIMIT;
}

function isFiniteState(state: CppState): boolean {
  return (
    isFiniteValue(state.temp) &&
    isFiniteValue(state.air) &&
    isFiniteValue(state.exhaust) &&
    isFiniteValue(state.fireboxPressure)
  );
}

function sanitizeValues(
  temp: number,
  air: number,
  exhaust: number,
  fireboxPressure: number,
  target?: CppState,
): CppState {
  const result = target ?? { temp: 0, air: 0, exhaust: 0, fireboxPressure: 0 };
  result.temp = clamp(temp, AMBIENT_TEMP, 2000);
  result.air = clamp(air, 1e-9, 1e8);
  result.exhaust = clamp(exhaust, 1e-9, 1e8);
  result.fireboxPressure = clamp(fireboxPressure, 0, 1000);
  return result;
}

function sanitizeState(state: CppState, target?: CppState): CppState {
  return sanitizeValues(state.temp, state.air, state.exhaust, state.fireboxPressure, target);
}

interface CppWorkspace {
  sanitized: CppState;
  evaluation: CppEval;
  baseResidual: number[];
  steppedResidual: number[];
  normResidual: number[];
  delta: number[];
  values: number[];
  augmented: number[][];
  stepped: CppState;
  candidate: CppState;
  relaxedBest: CppState;
}

function createWorkspace(): CppWorkspace {
  const state = (): CppState => ({ temp: 0, air: 0, exhaust: 0, fireboxPressure: 0 });
  return {
    sanitized: state(),
    evaluation: {
      next: state(),
      coalBurn: 0,
      burnCapacity: 0,
      exhaustOutput: 0,
      cppPowerUse: 0,
      outputTemp: 0,
      systemPressure: 0,
      steamPressureLevel: 0,
      finite: false,
    },
    baseResidual: [0, 0, 0, 0],
    steppedResidual: [0, 0, 0, 0],
    normResidual: [0, 0, 0, 0],
    delta: [0, 0, 0, 0],
    values: [0, 0, 0, 0],
    augmented: Array.from({ length: 4 }, () => [0, 0, 0, 0, 0]),
    stepped: state(),
    candidate: state(),
    relaxedBest: state(),
  };
}

function coalFeed(controls: Controls): number {
  return controls.coalPct / 25;
}

function airControl(controls: Controls): number {
  return controls.airPct / 25;
}

function exhaustControl(controls: Controls): number {
  return controls.exhaustPct / 50;
}

function targetFeedBurn(controls: Controls): number {
  return coalFeed(controls) * 40;
}

function criticalWaterPressure(temp: number): number {
  const safeTemp = Math.max(0, temp);
  return Math.max(0, safeTemp ** 0.75 * 0.4 - 12.6413) + 0.1013;
}

function evaluateCpp(
  rawState: CppState,
  controls: Controls,
  inputWaterTemp: number,
  workspace?: CppWorkspace,
): CppEval {
  const state = sanitizeState(rawState, workspace?.sanitized);
  const feed = coalFeed(controls);
  const air = airControl(controls);
  const exhaust = exhaustControl(controls);

  const combinedPressure = Math.max(
    Math.sqrt(Math.max(0, state.temp)) / 10 + state.fireboxPressure,
    1e-9,
  );
  const exhaustRequest = ((combinedPressure * exhaust) / 2) * 1000;
  const exhaustOut = clamp(clamp(exhaustRequest, -1, state.exhaust + state.air), 0, Infinity);
  const airIn = (((1 / combinedPressure) * air) / 4) * 3500 * 5;
  const totalGas = state.exhaust * 3 + state.air;
  const exhaustFraction = totalGas > 0 ? (state.exhaust * 3) / totalGas : 0;

  const exhaustRemoved = clamp(exhaustOut * exhaustFraction, 0, state.exhaust / 3);
  const airRemoved = clamp(exhaustOut * (1 - exhaustFraction), 0, state.air / 3);
  const exhaustAfterAir = Math.max(0, state.exhaust - exhaustRemoved);
  const airAfterAir = Math.max(0, state.air - airRemoved) + airIn;
  const tempAfterAir =
    (state.temp * combinedPressure * 100000 + AMBIENT_TEMP * airIn) /
    (airIn + combinedPressure * 100000);

  const nextFireboxPressure =
    ((exhaustAfterAir * 2 + airAfterAir) * tempAfterAir * 0.0036) / 100000;
  const steamPressureLevel = Math.max(
    Math.sqrt(Math.max(0, tempAfterAir)) / 10 + nextFireboxPressure,
    1e-9,
  );

  const airExhaustRatio = exhaustAfterAir > 0 ? (airAfterAir * 4) / exhaustAfterAir : 40;
  const nominalBurn = (steamPressureLevel / 2) * clamp(airExhaustRatio, 0.025, 40) * 1.6 * 1.6;
  const airLimitedBurn = Math.min(nominalBurn, airAfterAir / 6.25);
  const burnCapacity = Math.max(0, airLimitedBurn);
  const actualBurn = Math.min(targetFeedBurn(controls), burnCapacity);

  const airAfterBurn = Math.max(0, airAfterAir - actualBurn * 6.25);
  const exhaustAfterBurn = exhaustAfterAir + actualBurn * 25 * 0.625;
  const tempAfterBurn =
    tempAfterAir + (800 / Math.max(tempAfterAir, 1e-9)) * (actualBurn / 350) * 12.5;

  const pressureFactor = clamp(OUTPUT_PRESSURE / 14, 0.5, 2);
  const heatTransfer =
    (tempAfterBurn - inputWaterTemp) * 0.9 * clamp(steamPressureLevel / 16, 0.1, 0.5);
  const pressureAdjustedHeat = heatTransfer * pressureFactor;
  const tempAfterWater =
    (tempAfterBurn * 100000 * steamPressureLevel -
      WATER_FLOW * pressureAdjustedHeat * OUTPUT_PRESSURE) /
    (100000 * steamPressureLevel);
  const outputTemp = inputWaterTemp + pressureAdjustedHeat;
  const nextTemp = clamp(
    tempAfterWater - (0.5 + sqr(tempAfterWater) / 1000000),
    AMBIENT_TEMP,
    Infinity,
  );

  const next = sanitizeValues(
    nextTemp,
    airAfterBurn,
    exhaustAfterBurn,
    nextFireboxPressure,
    workspace?.evaluation.next,
  );

  const pressureDelta = Math.abs(OUTPUT_PRESSURE - criticalWaterPressure(inputWaterTemp));
  const cppPowerUse =
    100000 +
    feed * 100000 +
    combinedPressure * 250000 * air +
    exhaust * 10000 +
    pressureDelta ** 1.1 * WATER_FLOW * 500 +
    WATER_FLOW * 1000;

  const finite =
    isFiniteState(next) &&
    isFiniteValue(actualBurn) &&
    isFiniteValue(exhaustOut) &&
    isFiniteValue(cppPowerUse) &&
    isFiniteValue(outputTemp) &&
    isFiniteValue(combinedPressure) &&
    isFiniteValue(steamPressureLevel);
  if (workspace) {
    const result = workspace.evaluation;
    result.coalBurn = actualBurn;
    result.burnCapacity = burnCapacity;
    result.exhaustOutput = exhaustOut;
    result.cppPowerUse = cppPowerUse;
    result.outputTemp = outputTemp;
    result.systemPressure = combinedPressure;
    result.steamPressureLevel = steamPressureLevel;
    result.finite = finite;
    return result;
  }
  return {
    next,
    coalBurn: actualBurn,
    burnCapacity,
    exhaustOutput: exhaustOut,
    cppPowerUse,
    outputTemp,
    systemPressure: combinedPressure,
    steamPressureLevel,
    finite,
  };
}

function residual(
  state: CppState,
  controls: Controls,
  inputWaterTemp: number,
  workspace: CppWorkspace,
  result: number[],
): number[] {
  const next = evaluateCpp(state, controls, inputWaterTemp, workspace).next;
  result[0] = next.temp - state.temp;
  result[1] = next.air - state.air;
  result[2] = next.exhaust - state.exhaust;
  result[3] = next.fireboxPressure - state.fireboxPressure;
  return result;
}

function residualNorm(
  state: CppState,
  controls: Controls,
  inputWaterTemp: number,
  workspace: CppWorkspace,
): number {
  const r = residual(state, controls, inputWaterTemp, workspace, workspace.normResidual);
  return Math.sqrt(sqr(r[0] / 1) + sqr(r[1] / 50) + sqr(r[2] / 50) + sqr(r[3] / 0.01));
}

function solveLinear4(matrix: number[][], result: number[]): number[] | null {
  for (let col = 0; col < 4; col++) {
    let pivot = col;
    for (let row = col + 1; row < 4; row++) {
      if (Math.abs(matrix[row][col]) > Math.abs(matrix[pivot][col])) {
        pivot = row;
      }
    }
    if (Math.abs(matrix[pivot][col]) < 1e-12) {
      return null;
    }
    if (pivot !== col) {
      [matrix[pivot], matrix[col]] = [matrix[col], matrix[pivot]];
    }

    const divisor = matrix[col][col];
    for (let k = col; k < 5; k++) {
      matrix[col][k] /= divisor;
    }
    for (let row = 0; row < 4; row++) {
      if (row === col) continue;
      const factor = matrix[row][col];
      for (let k = col; k < 5; k++) {
        matrix[row][k] -= factor * matrix[col][k];
      }
    }
  }

  for (let row = 0; row < 4; row++) result[row] = matrix[row][4];
  return result;
}

function addDelta(state: CppState, delta: number[], scale: number, target?: CppState): CppState {
  return sanitizeValues(
    state.temp + delta[0] * scale,
    state.air + delta[1] * scale,
    state.exhaust + delta[2] * scale,
    state.fireboxPressure + delta[3] * scale,
    target,
  );
}

function newtonSolve(
  seed: CppState,
  controls: Controls,
  inputWaterTemp: number,
  workspace: CppWorkspace,
): CppState | null {
  const state = sanitizeState(seed);
  let norm = residualNorm(state, controls, inputWaterTemp, workspace);

  for (let iter = 0; iter < 80; iter++) {
    if (!isFiniteState(state) || !Number.isFinite(norm)) {
      return null;
    }
    if (norm < 1e-7) {
      return state;
    }

    const baseResidual = residual(
      state,
      controls,
      inputWaterTemp,
      workspace,
      workspace.baseResidual,
    );
    const values = workspace.values;
    values[0] = state.temp;
    values[1] = state.air;
    values[2] = state.exhaust;
    values[3] = state.fireboxPressure;
    const augmented = workspace.augmented;

    for (let variable = 0; variable < 4; variable++) {
      const h = Math.max(
        Math.abs(values[variable]) * 1e-5,
        variable === 0 ? 1e-3 : variable === 3 ? 1e-5 : 1e-2,
      );
      let stepped = workspace.stepped;
      sanitizeState(state, stepped);
      if (variable === 0) {
        stepped.temp += h;
      } else if (variable === 1) {
        stepped.air += h;
      } else if (variable === 2) {
        stepped.exhaust += h;
      } else {
        stepped.fireboxPressure += h;
      }
      stepped = sanitizeState(stepped, stepped);
      const steppedResidual = residual(
        stepped,
        controls,
        inputWaterTemp,
        workspace,
        workspace.steppedResidual,
      );
      for (let row = 0; row < 4; row++) {
        augmented[row][variable] = (steppedResidual[row] - baseResidual[row]) / h;
      }
    }
    for (let row = 0; row < 4; row++) {
      augmented[row][4] = -baseResidual[row];
    }

    let delta = solveLinear4(augmented, workspace.delta);
    if (delta === null) {
      delta = baseResidual;
    }

    let accepted = false;
    for (let scale = 1; scale >= 1 / 1024; scale *= 0.5) {
      const candidate = addDelta(state, delta, scale, workspace.candidate);
      const candidateNorm = residualNorm(candidate, controls, inputWaterTemp, workspace);
      if (Number.isFinite(candidateNorm) && candidateNorm < norm) {
        sanitizeState(candidate, state);
        norm = candidateNorm;
        accepted = true;
        break;
      }
    }

    if (!accepted) {
      const evalResult = evaluateCpp(state, controls, inputWaterTemp, workspace);
      const fixedPointDelta = workspace.delta;
      fixedPointDelta[0] = evalResult.next.temp - state.temp;
      fixedPointDelta[1] = evalResult.next.air - state.air;
      fixedPointDelta[2] = evalResult.next.exhaust - state.exhaust;
      fixedPointDelta[3] = evalResult.next.fireboxPressure - state.fireboxPressure;
      addDelta(state, fixedPointDelta, 0.15, state);
      norm = residualNorm(state, controls, inputWaterTemp, workspace);
    }
  }

  return norm < 1e-5 ? state : null;
}

function relaxedSolve(
  seed: CppState,
  controls: Controls,
  inputWaterTemp: number,
  workspace: CppWorkspace,
): CppState | null {
  const state = sanitizeState(seed);
  let alpha = 0.12;
  let bestNorm = residualNorm(state, controls, inputWaterTemp, workspace);
  const best = sanitizeState(state, workspace.relaxedBest);
  let iterationsSinceImprovement = 0;

  for (let iter = 0; iter < RELAXED_SOLVE_MAX_ITERATIONS; iter++) {
    const evalResult = evaluateCpp(state, controls, inputWaterTemp, workspace);
    if (!evalResult.finite) {
      return null;
    }
    const delta = workspace.delta;
    delta[0] = evalResult.next.temp - state.temp;
    delta[1] = evalResult.next.air - state.air;
    delta[2] = evalResult.next.exhaust - state.exhaust;
    delta[3] = evalResult.next.fireboxPressure - state.fireboxPressure;
    addDelta(state, delta, alpha, state);
    const norm = residualNorm(state, controls, inputWaterTemp, workspace);
    if (Number.isFinite(norm) && norm < bestNorm - RELAXED_SOLVE_MIN_IMPROVEMENT) {
      bestNorm = norm;
      sanitizeState(state, best);
      iterationsSinceImprovement = 0;
    } else {
      iterationsSinceImprovement++;
    }
    if (bestNorm < 1e-5) {
      return sanitizeState(best);
    }
    if (iterationsSinceImprovement >= RELAXED_SOLVE_STAGNATION_WINDOW) {
      break;
    }
    if (iter % 400 === 399) {
      alpha = Math.max(0.02, alpha * 0.8);
    }
  }

  return (
    newtonSolve(best, controls, inputWaterTemp, workspace) ??
    (bestNorm < 1e-4 ? sanitizeState(best) : null)
  );
}

function initialSeeds(inputWaterTemp: number, warmStart?: CppState): CppState[] {
  const seeds = [
    { temp: Math.max(180, inputWaterTemp + 180), air: 900, exhaust: 900, fireboxPressure: 1 },
    { temp: 260, air: 1200, exhaust: 1400, fireboxPressure: 3 },
    { temp: 360, air: 1800, exhaust: 2600, fireboxPressure: 6 },
    { temp: 470, air: 2600, exhaust: 4800, fireboxPressure: 9 },
    { temp: 120, air: 700, exhaust: 700, fireboxPressure: 0.8 },
  ];

  return warmStart ? [sanitizeState(warmStart), ...seeds] : seeds;
}

function solveSteadyState(
  controls: Controls,
  inputWaterTemp: number,
  warmStart?: CppState,
): CppState | null {
  const workspace = createWorkspace();
  const seeds = initialSeeds(inputWaterTemp, warmStart);
  let best: CppState | null = null;
  let bestNorm = Infinity;

  for (const seed of seeds) {
    const solved = newtonSolve(seed, controls, inputWaterTemp, workspace);
    if (solved === null) continue;

    const norm = residualNorm(solved, controls, inputWaterTemp, workspace);
    if (Number.isFinite(norm) && norm < 1e-7) {
      return solved;
    }
    if (Number.isFinite(norm) && norm < bestNorm) {
      bestNorm = norm;
      best = solved;
    }
  }

  if (best !== null && bestNorm < 1e-4) {
    return best;
  }

  for (let i = 0; i < Math.min(seeds.length, 2); i++) {
    const solved = relaxedSolve(seeds[i], controls, inputWaterTemp, workspace);
    if (solved === null) continue;

    const norm = residualNorm(solved, controls, inputWaterTemp, workspace);
    if (Number.isFinite(norm) && norm < bestNorm) {
      bestNorm = norm;
      best = solved;
    }
  }

  return best !== null && bestNorm < 1e-4 ? best : null;
}

function calculateSiloSteadyTemp(returnTemp: number, siloWater: number): number {
  const safeReturnTemp = Math.max(0, returnTemp);
  const exchangeRate = WATER_FLOW / Math.max(WATER_FLOW, siloWater);
  const inputDelta = safeReturnTemp - AMBIENT_TEMP;

  if (inputDelta <= 0 || exchangeRate >= 1) {
    return safeReturnTemp;
  }

  const passiveCoolingShare = 1 - exchangeRate;
  const discriminant =
    sqr(1600 * exchangeRate) + 4 * passiveCoolingShare * 1600 * exchangeRate * inputDelta;
  const mixedDelta =
    (-1600 * exchangeRate + Math.sqrt(Math.max(0, discriminant))) / (2 * passiveCoolingShare);
  const steadySiloTemp = AMBIENT_TEMP + mixedDelta - sqr(mixedDelta) / 1600;

  return clamp(
    steadySiloTemp,
    Math.min(AMBIENT_TEMP, safeReturnTemp),
    Math.max(AMBIENT_TEMP, safeReturnTemp),
  );
}

function getCacheKey(controls: Controls, incomingWaterTemp: number, siloWater: number): string {
  return [
    controls.coalPct.toFixed(4),
    controls.airPct.toFixed(4),
    controls.exhaustPct.toFixed(4),
    incomingWaterTemp.toFixed(4),
    siloWater.toFixed(2),
  ].join('|');
}

function getWarmStateKey(controls: Controls, siloWater: number): string {
  return [
    controls.coalPct.toFixed(4),
    controls.airPct.toFixed(4),
    controls.exhaustPct.toFixed(4),
    siloWater.toFixed(2),
  ].join('|');
}

function getCachedSteadyState(key: string): CppSteadyStateResult | null {
  const cached = steadyStateCache.get(key);
  if (!cached) return null;
  steadyStateCache.delete(key);
  steadyStateCache.set(key, cached);
  return cached;
}

function getWarmState(key: string): CppState | undefined {
  const warmState = warmStateCache.get(key);
  if (!warmState) return undefined;
  warmStateCache.delete(key);
  warmStateCache.set(key, warmState);
  return warmState;
}

function setCachedSteadyState(key: string, result: CppSteadyStateResult): void {
  steadyStateCache.set(key, result);
  if (steadyStateCache.size > STEADY_STATE_CACHE_LIMIT) {
    const oldestKey = steadyStateCache.keys().next().value;
    if (oldestKey !== undefined) {
      steadyStateCache.delete(oldestKey);
    }
  }
}

function setWarmState(key: string, state: CppState): void {
  warmStateCache.set(key, state);
  if (warmStateCache.size > WARM_STATE_CACHE_LIMIT) {
    const oldestKey = warmStateCache.keys().next().value;
    if (oldestKey !== undefined) {
      warmStateCache.delete(oldestKey);
    }
  }
}

function isObviouslyNotWorking(controls: Controls): boolean {
  return controls.coalPct <= 0 || controls.airPct <= 0 || controls.exhaustPct <= 0;
}

function createFallbackResult(controls: Controls, siloTemp: number): CppSteadyStateResult {
  const fallbackState = sanitizeState({
    temp: Math.max(AMBIENT_TEMP, siloTemp),
    air: 1,
    exhaust: 1,
    fireboxPressure: 0,
  });
  const evalResult = evaluateCpp(fallbackState, controls, siloTemp);

  return {
    state: fallbackState,
    eval: evalResult,
    siloTemp,
    stable: false,
    working: false,
  };
}

function calculateCoalPowerPlantSteadyState(
  controls: Controls,
  incomingWaterTemp: number,
  siloWater: number,
): CppSteadyStateResult {
  const cacheKey = getCacheKey(controls, incomingWaterTemp, siloWater);
  const warmStateKey = getWarmStateKey(controls, siloWater);
  const cached = getCachedSteadyState(cacheKey);
  if (cached) {
    return cached;
  }

  const siloTemp = calculateSiloSteadyTemp(incomingWaterTemp, siloWater);

  if (isObviouslyNotWorking(controls)) {
    const result = createFallbackResult(controls, siloTemp);
    setCachedSteadyState(cacheKey, result);
    return result;
  }

  const state = solveSteadyState(controls, siloTemp, getWarmState(warmStateKey));

  if (state === null) {
    const result = createFallbackResult(controls, siloTemp);
    setCachedSteadyState(cacheKey, result);
    return result;
  }

  const evalResult = evaluateCpp(state, controls, siloTemp);
  const working =
    evalResult.finite &&
    evalResult.coalBurn > 1e-6 &&
    evalResult.exhaustOutput > 1e-6 &&
    state.temp >= 150 &&
    state.temp <= SAFE_TEMP_MAX &&
    evalResult.systemPressure <= SAFE_PRESSURE_MAX &&
    criticalWaterPressure(evalResult.outputTemp) <= OUTPUT_PRESSURE + 0.05;

  const result = {
    state,
    eval: evalResult,
    siloTemp,
    stable: evalResult.finite,
    working,
  };
  setCachedSteadyState(cacheKey, result);
  setWarmState(warmStateKey, state);
  return result;
}

const r_festive_coal_power_plant_01Base: SpecialRecipe['base'] = {
  id: 'r_festive_coal_power_plant_01',
  name: 'Coal Power Plant',
  machine_id: 'm_festive_coal_power_plant',
  cycle_time: 1,
  power_use: 19186801.038773,
  power_type: 'HV',
  pollution: 0,
  inputs: [
    {
      product_id: 'p_coal',
      quantity: 96,
      port_ids: ['m_festive_coal_power_plant_port_7', 'm_festive_coal_power_plant_port_6'],
    },
    {
      product_id: 'p_distilled_water',
      quantity: 400,
      port_ids: ['m_festive_coal_power_plant_port_5'],
    },
  ],
  outputs: [
    {
      product_id: 'p_distilled_water',
      quantity: 400,
      temperature: 451.9618,
      port_ids: ['m_festive_coal_power_plant_port_4'],
    },
    {
      product_id: 'p_exhaust',
      quantity: 2304.723699,
      temperature: 18,
      port_ids: ['m_festive_coal_power_plant_port_3'],
    },
  ],
  runtime: {
    boilerTemp: 495.2,
  },
};

const r_festive_coal_power_plant_01: SpecialRecipe = {
  base: r_festive_coal_power_plant_01Base,

  description:
    'CPP-only steady state. Central valve and pressurization are fixed at 100%, recirculation is fixed at 0%..',
  potentialInputs: ['p_coal', 'p_distilled_water'],
  potentialOutputs: ['p_distilled_water', 'p_exhaust'],
  thermal: {
    inlets: {
      1: 'distilled_water_temp',
    },
  },
  settings: {
    coal_feed: {
      type: 'number',
      label: 'Coal Feed (%)',
      default: 60,
      min: 0,
      max: 100,
      step: 2.5,
    },
    air: {
      type: 'number',
      label: 'Air (%)',
      default: 92.5,
      min: 0,
      max: 100,
      step: 2.5,
    },
    exhaust: {
      type: 'number',
      label: 'Exhaust (%)',
      default: 20,
      min: 0,
      max: 100,
      step: 5,
    },
    distilled_water_temp: {
      type: 'number',
      label: 'Input Water Temp (C)',
      default: AMBIENT_TEMP,
      min: -273.15,
      step: 0.1,
    },
    silo_water: {
      type: 'number',
      label: 'Silo Water Fill (L)',
      default: 200000,
      min: MIN_SILO_WATER,
      max: MAX_SILO_WATER,
      step: 1000,
    },
  },
  compute: (context) => {
    const temperatures = context.temperatures;
    const settings = context.settings;
    const controls = {
      coalPct: clamp(settings.coal_feed as number, 0, 100),
      airPct: clamp(settings.air as number, 0, 100),
      exhaustPct: clamp(settings.exhaust as number, 0, 100),
    };
    const siloWater = clamp(settings.silo_water as number, MIN_SILO_WATER, MAX_SILO_WATER);
    const incomingWaterTemp = temperatures[1] as number;

    const result = calculateCoalPowerPlantSteadyState(controls, incomingWaterTemp, siloWater);
    const evalResult = result.eval;
    const coalBurn = result.working ? evalResult.coalBurn : 0;
    const exhaustOutput = result.working ? evalResult.exhaustOutput : 0;
    const outputTemp = result.working ? evalResult.outputTemp : result.siloTemp;

    const recipe = {
      name: result.working
        ? `${controls.coalPct}% C, ${controls.airPct}% A, ${controls.exhaustPct}% E`
        : 'Tripped',

      power_use: roundTo(evalResult.cppPowerUse, 6),

      inputs: [
        {
          product_id: 'p_coal',
          quantity: roundTo(coalBurn, 6),
          port_ids: ['m_festive_coal_power_plant_port_7', 'm_festive_coal_power_plant_port_6'],
        },
        {
          product_id: 'p_distilled_water',
          quantity: WATER_FLOW,
          port_ids: ['m_festive_coal_power_plant_port_5'],
        },
      ],
      outputs: [
        {
          product_id: 'p_distilled_water',
          quantity: WATER_FLOW,
          temperature: roundTo(outputTemp, 6),
          port_ids: ['m_festive_coal_power_plant_port_4'],
        },
        {
          product_id: 'p_exhaust',
          quantity: roundTo(exhaustOutput, 6),
          temperature: AMBIENT_TEMP,
          port_ids: ['m_festive_coal_power_plant_port_3'],
        },
      ],
      runtime: {
        boilerTemp: roundTo(result.state.temp, 1),
      },
    };

    return recipe;
  },
};

export { r_festive_coal_power_plant_01 };

export { calculateCoalPowerPlantSteadyState };
