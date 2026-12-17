import { roundTo } from './precision';

const GAS_CONSTANT = 8.314462618;
const MIN_TEMPERATURE_K = 1e-6;
const MAX_TEMPERATURE_K = 6000;

export const GAS_MINIMUM_TEMPERATURE_C = -273.15;
// Shared high-temperature inlet ceiling; helium compression uses a lower per-gas cap.
export const GAS_MAXIMUM_TEMPERATURE_C = 5726.85;

export interface ShomateRange {
  minTemperatureK: number;
  maxTemperatureK: number;
  A: number;
  B: number;
  C: number;
  D: number;
  E: number;
  F: number;
  G: number;
  H: number;
}

interface GasProperties {
  cp: number;
  enthalpy: number;
  entropy: number;
}

export interface GasThermodynamicProperties {
  shomateRanges: ShomateRange[];
}

export interface GasProcessCalibration {
  referenceInputTemperatureC: number;
  inputQuantity: number;
  outputQuantity: number;
  baselinePower: number;
  referenceShc: number;
  baselineOutputTemperature: number;
  minimumOutputTemperature?: number;
}

export const gasThermodynamicProperties: Record<
  'nitrogen' | 'hydrogen' | 'helium',
  GasThermodynamicProperties
> = {
  nitrogen: {
    shomateRanges: [
      {
        minTemperatureK: 100,
        maxTemperatureK: 500,
        A: 28.98641,
        B: 1.853978,
        C: -9.647459,
        D: 16.63537,
        E: 0.000117,
        F: -8.671914,
        G: 226.4168,
        H: 0,
      },
      {
        minTemperatureK: 500,
        maxTemperatureK: 2000,
        A: 19.50583,
        B: 19.88705,
        C: -8.598535,
        D: 1.369784,
        E: 0.527601,
        F: -4.935202,
        G: 212.39,
        H: 0,
      },
      {
        minTemperatureK: 2000,
        maxTemperatureK: 6000,
        A: 35.51872,
        B: 1.128728,
        C: -0.196103,
        D: 0.014662,
        E: -4.55376,
        F: -18.97091,
        G: 224.981,
        H: 0,
      },
    ],
  },
  hydrogen: {
    shomateRanges: [
      {
        minTemperatureK: 298,
        maxTemperatureK: 1000,
        A: 33.066178,
        B: -11.363417,
        C: 11.432816,
        D: -2.772874,
        E: -0.158558,
        F: -9.980797,
        G: 172.707974,
        H: 0,
      },
      {
        minTemperatureK: 1000,
        maxTemperatureK: 2500,
        A: 18.563083,
        B: 12.257357,
        C: -2.859786,
        D: 0.268238,
        E: 1.97799,
        F: -1.147438,
        G: 156.288133,
        H: 0,
      },
      {
        minTemperatureK: 2500,
        maxTemperatureK: 6000,
        A: 43.41356,
        B: -4.293079,
        C: 1.272428,
        D: -0.096876,
        E: -20.533862,
        F: -38.515158,
        G: 162.081354,
        H: 0,
      },
    ],
  },
  helium: {
    shomateRanges: [
      {
        minTemperatureK: 298,
        maxTemperatureK: 6000,
        A: 20.78603,
        B: 4.850638e-10,
        C: -1.582916e-10,
        D: 1.525102e-11,
        E: 3.196347e-11,
        F: -6.197341,
        G: 151.3064,
        H: 0,
      },
    ],
  },
};

// Shomate data/equations: NIST Chemistry WebBook SRD 69, NIST-JANAF (Chase, 1998).
// https://webbook.nist.gov/cgi/cbook.cgi?ID=C7727379&Mask=1#Thermo-Gas
// https://webbook.nist.gov/cgi/cbook.cgi?ID=C1333740&Mask=1#Thermo-Gas
// https://webbook.nist.gov/cgi/cbook.cgi?ID=C7440597&Mask=1#Thermo-Gas
// Isentropic work/efficiency relations follow NASA Glenn's compressor and turbine treatments.
// https://www.grc.nasa.gov/www/k-12/airplane/compth.html
// https://www.grc.nasa.gov/www/k-12/airplane/powtrbth.html
// Models ideal-gas behavior and extends Cp below the first Shomate range using its boundary value.

function evaluateShomate(temperatureK: number, coefficients: ShomateRange): GasProperties {
  const t = temperatureK / 1000;

  return {
    cp:
      coefficients.A +
      coefficients.B * t +
      coefficients.C * t ** 2 +
      coefficients.D * t ** 3 +
      coefficients.E / t ** 2,
    enthalpy:
      coefficients.A * t +
      (coefficients.B * t ** 2) / 2 +
      (coefficients.C * t ** 3) / 3 +
      (coefficients.D * t ** 4) / 4 -
      coefficients.E / t +
      coefficients.F -
      coefficients.H,
    entropy:
      coefficients.A * Math.log(t) +
      coefficients.B * t +
      (coefficients.C * t ** 2) / 2 +
      (coefficients.D * t ** 3) / 3 -
      coefficients.E / (2 * t ** 2) +
      coefficients.G,
  };
}

function getGasProperties(
  properties: GasThermodynamicProperties,
  temperatureK: number,
): GasProperties {
  const temperature = Math.max(MIN_TEMPERATURE_K, temperatureK);
  const firstRange = properties.shomateRanges[0];

  if (temperature < firstRange.minTemperatureK) {
    const boundary = evaluateShomate(firstRange.minTemperatureK, firstRange);
    return {
      cp: boundary.cp,
      enthalpy:
        boundary.enthalpy + (boundary.cp * (temperature - firstRange.minTemperatureK)) / 1000,
      entropy: boundary.entropy + boundary.cp * Math.log(temperature / firstRange.minTemperatureK),
    };
  }

  const range =
    properties.shomateRanges.find((candidate) => temperature <= candidate.maxTemperatureK) ??
    properties.shomateRanges[properties.shomateRanges.length - 1];
  return evaluateShomate(temperature, range);
}

function kelvinFromCelsius(temperatureC: number): number {
  return Math.max(MIN_TEMPERATURE_K, temperatureC + 273.15);
}

function solveMonotonic(
  evaluate: (temperatureK: number) => number,
  target: number,
  minimumK: number,
  maximumK: number,
): number {
  let low = minimumK;
  let high = maximumK;

  for (let iteration = 0; iteration < 80; iteration += 1) {
    const middle = (low + high) / 2;
    if (evaluate(middle) < target) low = middle;
    else high = middle;
  }

  return (low + high) / 2;
}

function solveIsentropicTemperature(
  properties: GasThermodynamicProperties,
  inputTemperatureK: number,
  pressureRatio: number,
  compression: boolean,
): number {
  const inputEntropy = getGasProperties(properties, inputTemperatureK).entropy;
  const targetEntropy =
    inputEntropy + (compression ? 1 : -1) * GAS_CONSTANT * Math.log(pressureRatio);

  if (compression) {
    let high = Math.max(inputTemperatureK * 2, inputTemperatureK + 100);
    while (high < MAX_TEMPERATURE_K && getGasProperties(properties, high).entropy < targetEntropy) {
      high = Math.min(MAX_TEMPERATURE_K, high * 2);
    }

    if (getGasProperties(properties, high).entropy < targetEntropy) {
      throw new RangeError('The isentropic compression temperature exceeds the supported range.');
    }

    return solveMonotonic(
      (temperature) => getGasProperties(properties, temperature).entropy,
      targetEntropy,
      inputTemperatureK,
      high,
    );
  }

  return solveMonotonic(
    (temperature) => getGasProperties(properties, temperature).entropy,
    targetEntropy,
    MIN_TEMPERATURE_K,
    inputTemperatureK,
  );
}

function solveEnthalpyTemperature(
  properties: GasThermodynamicProperties,
  targetEnthalpy: number,
  minimumK: number,
  maximumK: number,
): number {
  const lowEnthalpy = getGasProperties(properties, minimumK).enthalpy;
  const highEnthalpy = getGasProperties(properties, maximumK).enthalpy;
  if (targetEnthalpy <= lowEnthalpy) return minimumK;
  if (targetEnthalpy >= highEnthalpy) return maximumK;

  return solveMonotonic(
    (temperature) => getGasProperties(properties, temperature).enthalpy,
    targetEnthalpy,
    minimumK,
    maximumK,
  );
}

function getCalibratedEfficiency(
  properties: GasThermodynamicProperties,
  calibration: GasProcessCalibration,
  pressureRatio: number,
  compression: boolean,
): number {
  const referenceInputK = kelvinFromCelsius(calibration.referenceInputTemperatureC);
  const baselineOutputK = kelvinFromCelsius(calibration.baselineOutputTemperature);
  const referenceEnthalpy = getGasProperties(properties, referenceInputK).enthalpy;
  const baselineEnthalpy = getGasProperties(properties, baselineOutputK).enthalpy;
  const isentropicOutputK = solveIsentropicTemperature(
    properties,
    referenceInputK,
    pressureRatio,
    compression,
  );
  const isentropicEnthalpy = getGasProperties(properties, isentropicOutputK).enthalpy;
  const baselineChange = Math.abs(baselineEnthalpy - referenceEnthalpy);
  const isentropicChange = Math.abs(isentropicEnthalpy - referenceEnthalpy);
  const efficiency = compression
    ? isentropicChange / baselineChange
    : baselineChange / isentropicChange;

  if (!Number.isFinite(efficiency) || efficiency <= 0 || efficiency > 1) {
    throw new RangeError('The calibrated turbomachine efficiency is outside (0, 1].');
  }

  return efficiency;
}

function calculateOutputTemperature(
  properties: GasThermodynamicProperties,
  calibration: GasProcessCalibration,
  inputTemperatureC: number,
  pressureRatio: number,
  compression: boolean,
): number {
  const inputTemperatureK = kelvinFromCelsius(inputTemperatureC);
  const inputEnthalpy = getGasProperties(properties, inputTemperatureK).enthalpy;
  const isentropicOutputK = solveIsentropicTemperature(
    properties,
    inputTemperatureK,
    pressureRatio,
    compression,
  );
  const isentropicEnthalpy = getGasProperties(properties, isentropicOutputK).enthalpy;
  const isentropicChange = Math.abs(isentropicEnthalpy - inputEnthalpy);
  const efficiency = getCalibratedEfficiency(properties, calibration, pressureRatio, compression);
  const actualEnthalpy = compression
    ? inputEnthalpy + isentropicChange / efficiency
    : inputEnthalpy - isentropicChange * efficiency;
  const outputTemperatureK = solveEnthalpyTemperature(
    properties,
    actualEnthalpy,
    compression ? inputTemperatureK : MIN_TEMPERATURE_K,
    compression ? MAX_TEMPERATURE_K : inputTemperatureK,
  );
  const uncappedOutputC = outputTemperatureK - 273.15;

  return compression
    ? uncappedOutputC
    : Math.max(calibration.minimumOutputTemperature ?? -Infinity, uncappedOutputC);
}

function calculatePower(
  properties: GasThermodynamicProperties,
  calibration: GasProcessCalibration,
  inputTemperatureC: number,
  outputTemperatureC: number,
  inputShc: number,
  inputQuantity: number,
  compression: boolean,
): number {
  const referenceInputK = kelvinFromCelsius(calibration.referenceInputTemperatureC);
  const outputTemperatureK = kelvinFromCelsius(outputTemperatureC);
  const referenceInputEnthalpy = getGasProperties(properties, referenceInputK).enthalpy;
  const referenceOutputEnthalpy = getGasProperties(
    properties,
    kelvinFromCelsius(calibration.baselineOutputTemperature),
  ).enthalpy;
  const currentInputEnthalpy = getGasProperties(
    properties,
    kelvinFromCelsius(inputTemperatureC),
  ).enthalpy;
  const currentOutputEnthalpy = getGasProperties(properties, outputTemperatureK).enthalpy;
  const referenceEnthalpyChange = compression
    ? referenceOutputEnthalpy - referenceInputEnthalpy
    : referenceInputEnthalpy - referenceOutputEnthalpy;
  const currentEnthalpyChange = compression
    ? currentOutputEnthalpy - currentInputEnthalpy
    : currentInputEnthalpy - currentOutputEnthalpy;
  const power =
    calibration.baselinePower *
    (inputQuantity / calibration.inputQuantity) *
    (inputShc / calibration.referenceShc) *
    (Math.max(0, currentEnthalpyChange) / referenceEnthalpyChange);

  return roundTo(power, 0);
}

export function calculateGasCompression(
  properties: GasThermodynamicProperties,
  calibration: GasProcessCalibration,
  inputTemperatureC: number,
  inputShc: number,
  inputQuantity = calibration.inputQuantity,
): { outputTemperature: number; powerUse: number } {
  const pressureRatio = calibration.inputQuantity / calibration.outputQuantity;
  const outputTemperature = calculateOutputTemperature(
    properties,
    calibration,
    inputTemperatureC,
    pressureRatio,
    true,
  );
  const powerUse = calculatePower(
    properties,
    calibration,
    inputTemperatureC,
    outputTemperature,
    inputShc,
    inputQuantity,
    true,
  );

  return { outputTemperature, powerUse };
}

export function calculateGasExpansion(
  properties: GasThermodynamicProperties,
  calibration: GasProcessCalibration,
  inputTemperatureC: number,
  inputShc: number,
  inputQuantity = calibration.inputQuantity,
): { outputTemperature: number; powerUse: number } {
  const pressureRatio = calibration.outputQuantity / calibration.inputQuantity;
  const outputTemperature = calculateOutputTemperature(
    properties,
    calibration,
    inputTemperatureC,
    pressureRatio,
    false,
  );
  const powerUse = calculatePower(
    properties,
    calibration,
    inputTemperatureC,
    outputTemperature,
    inputShc,
    inputQuantity,
    false,
  );

  return { outputTemperature, powerUse: -powerUse };
}
