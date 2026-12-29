import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { getMachine } from '../../../lookup';

type LowTemperatureFit = {
  hptAmplitude: number;
  hptExponent: number;
  hptOffset: number;
  hptPeak: number;
  hptPeakWidth: number;
  hptFlowCapacity: number;
  hptFlowExponent: number;
  hptCapacitySharpness: number;
  midTempDrop: number;
  pressureCorrection: number;
  lptAmplitude: number;
  lptExponent: number;
  lptPeakPressure: number;
  lptPressureSlope: number;
  lptSigmaLow: number;
  lptSigmaHigh: number;
  lptSigmaSlope: number;
  lptTemperatureProductCenter: number;
  lptTemperatureProductWidth: number;
  lptTemperatureCurvature: number;
  iptLinearCorrection: number;
  iptReferenceTemperature: number;
  iptQuadraticCorrection: number;
  iptFlowCorrection: number;
  hptFlowLinear: number;
};

const LOW_TEMPERATURE_FITS: readonly LowTemperatureFit[] = [
  {
    hptAmplitude: 0.1467873,
    hptExponent: 0.6392998,
    hptOffset: 193.5416964,
    hptPeak: 149.7311054,
    hptPeakWidth: 215.3672335,
    hptFlowCapacity: 6.3448174,
    hptFlowExponent: 1.1935242,
    hptCapacitySharpness: 49.5913027,
    midTempDrop: 2.5862655,
    pressureCorrection: -0.0521928,
    lptAmplitude: 0.0100002,
    lptExponent: 1.4639366,
    lptPeakPressure: 4.1702408,
    lptPressureSlope: 0.000581,
    lptSigmaLow: 0.5652779,
    lptSigmaHigh: 0.3348333,
    lptSigmaSlope: -0.0002776,
    lptTemperatureProductCenter: 414.4238417,
    lptTemperatureProductWidth: 1267.6859727,
    lptTemperatureCurvature: 0.032646,
    iptLinearCorrection: -0.0000642,
    iptReferenceTemperature: 334.8555688,
    iptQuadraticCorrection: 0.0000041,
    iptFlowCorrection: -0.006585,
    hptFlowLinear: 0.0274597,
  },
  {
    hptAmplitude: 0.0101957,
    hptExponent: 1.6136158,
    hptOffset: 245.27414,
    hptPeak: 141.33757,
    hptPeakWidth: 239.0935671,
    hptFlowCapacity: 5.9592058,
    hptFlowExponent: 1.3319385,
    hptCapacitySharpness: 80,
    midTempDrop: 2.7535922,
    pressureCorrection: 0.004234,
    lptAmplitude: 0.1093618,
    lptExponent: 0.9648264,
    lptPeakPressure: 3.8627028,
    lptPressureSlope: -0.0004396,
    lptSigmaLow: 0.5196652,
    lptSigmaHigh: 0.3354143,
    lptSigmaSlope: -0.0001349,
    lptTemperatureProductCenter: 463.5602292,
    lptTemperatureProductWidth: 2033.0323501,
    lptTemperatureCurvature: -0.1481201,
    iptLinearCorrection: 0.0000613,
    iptReferenceTemperature: 328.1627141,
    iptQuadraticCorrection: 0.0000039,
    iptFlowCorrection: -0.0085599,
    hptFlowLinear: 0.0506783,
  },
  {
    hptAmplitude: 0.000225,
    hptExponent: 2.2692436,
    hptOffset: 195.008542,
    hptPeak: 148.8434258,
    hptPeakWidth: 213.3661734,
    hptFlowCapacity: 6.1967923,
    hptFlowExponent: 0.9411315,
    hptCapacitySharpness: 73.4368106,
    midTempDrop: 3.9999012,
    pressureCorrection: -0.2999684,
    lptAmplitude: 0.2540083,
    lptExponent: 0.8066232,
    lptPeakPressure: 4.5444877,
    lptPressureSlope: 0.0002459,
    lptSigmaLow: 0.4635715,
    lptSigmaHigh: 0.2731156,
    lptSigmaSlope: 0.00022,
    lptTemperatureProductCenter: 442.8804629,
    lptTemperatureProductWidth: 1252.7865371,
    lptTemperatureCurvature: -0.1515982,
    iptLinearCorrection: 0.0003656,
    iptReferenceTemperature: 334.5283391,
    iptQuadraticCorrection: 0.0000009,
    iptFlowCorrection: -0.0058192,
    hptFlowLinear: 0.0626737,
  },
];

// Recalibrated against the over-500°C rows in the modular turbine test sheet.
const HIGH_TEMPERATURE_HPT_CORRECTION = 1.08;
const HIGH_TEMPERATURE_LPT_CORRECTION = 0.89;

const finiteNumber = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

function getLowTemperatureFit(temperature: number): LowTemperatureFit {
  if (temperature <= 250) return LOW_TEMPERATURE_FITS[0];
  if (temperature <= 375) return LOW_TEMPERATURE_FITS[1];
  return LOW_TEMPERATURE_FITS[2];
}

function calculateLowTemperatureTorque(
  temperature: number,
  effectiveFlow: number,
  hptCount: number,
  lptCount: number,
): number {
  const fit = getLowTemperatureFit(temperature);
  const temperatureAboveBoiling = temperature - 100;
  const hptCapacityPerStage =
    fit.hptFlowCapacity * Math.pow(300 / temperatureAboveBoiling, fit.hptFlowExponent);
  const cappedHptFlow = Math.min(effectiveFlow, hptCount * hptCapacityPerStage);
  const totalHptCapacity = Math.max(effectiveFlow, hptCount * hptCapacityPerStage);
  const hptFlow =
    hptCount > 0
      ? cappedHptFlow /
        Math.pow(
          1 + Math.pow(cappedHptFlow / Math.max(1e-9, totalHptCapacity), fit.hptCapacitySharpness),
          1 / fit.hptCapacitySharpness,
        )
      : 0;
  const hptFlowFraction = hptFlow / effectiveFlow;
  const hptTemperatureEffect =
    temperature <= fit.hptPeak
      ? 1
      : Math.exp(-0.5 * Math.pow((temperature - fit.hptPeak) / fit.hptPeakWidth, 2));
  const hptTorque =
    hptFlow *
    (fit.hptFlowLinear * temperatureAboveBoiling +
      fit.hptAmplitude *
        Math.pow(Math.max(0.001, temperature - fit.hptOffset), fit.hptExponent) *
        hptTemperatureEffect);

  const intermediateTemperature = Math.max(
    100,
    temperature - fit.midTempDrop * (hptTorque / effectiveFlow),
  );
  const intermediatePressure =
    ((1 - fit.pressureCorrection * hptFlowFraction) *
      effectiveFlow *
      (intermediateTemperature + 273.15)) /
    600;
  const temperatureAboveLptFloor = Math.max(0, intermediateTemperature - 100);
  const lptPressurePerStage = Math.max(0.1, intermediatePressure / lptCount);
  const lptPeakPressure = Math.max(
    1,
    fit.lptPeakPressure -
      fit.lptPressureSlope * (intermediateTemperature - 250) +
      fit.lptTemperatureCurvature * Math.pow((intermediateTemperature - 250) / 100, 2),
  );
  const lptSigma = Math.max(
    0.1,
    (lptPressurePerStage <= lptPeakPressure ? fit.lptSigmaLow : fit.lptSigmaHigh) -
      fit.lptSigmaSlope * (intermediateTemperature - 250),
  );
  const temperaturePressureProduct = lptPressurePerStage * temperatureAboveLptFloor;
  const lptTemperatureEffect =
    temperaturePressureProduct <= fit.lptTemperatureProductCenter
      ? 1
      : Math.exp(
          -0.5 *
            Math.pow(
              (temperaturePressureProduct - fit.lptTemperatureProductCenter) /
                fit.lptTemperatureProductWidth,
              2,
            ),
        );
  const lptPressureEffect = Math.exp(
    -0.5 * Math.pow(Math.log(lptPressurePerStage / lptPeakPressure) / lptSigma, 2),
  );
  const lptTorque =
    effectiveFlow *
    fit.lptAmplitude *
    Math.pow(temperatureAboveLptFloor, fit.lptExponent) *
    lptTemperatureEffect *
    lptPressureEffect;
  const flowLog = Math.log(Math.max(1, effectiveFlow) / 6);
  const intermediateTurbineCorrection =
    1 +
    (fit.iptFlowCorrection +
      fit.iptLinearCorrection * (temperature - fit.iptReferenceTemperature) +
      fit.iptQuadraticCorrection *
        Math.pow(Math.max(0, temperature - fit.iptReferenceTemperature), 2)) *
      flowLog;

  return (hptTorque + lptTorque) * intermediateTurbineCorrection;
}

function calculateHighTemperatureTorque(
  temperature: number,
  effectiveFlow: number,
  hptCount: number,
  lptCount: number,
): number {
  const temperatureAboveBoiling = temperature - 100;
  const hptCapacityPerStage = 6.443093 * Math.pow(300 / temperatureAboveBoiling, 0.675785);
  const hptFlow = hptCount > 0 ? Math.min(effectiveFlow, hptCount * hptCapacityPerStage) : 0;
  const hptFlowFraction = hptFlow / effectiveFlow;
  const hptTemperatureEffect =
    temperature <= 200 ? 1 : Math.exp(-0.5 * Math.pow((temperature - 200) / 350.375487, 2));
  const hptIgnitionEffect = 1 / (1 + Math.exp(-(temperature - 315.112583) / 69.313267));
  const hptTorque =
    hptFlow *
    0.434967 *
    Math.pow(temperatureAboveBoiling, 0.838387) *
    hptTemperatureEffect *
    hptIgnitionEffect;

  const intermediateTemperature =
    temperature - 0.324889 * temperatureAboveBoiling * hptFlowFraction;
  const intermediatePressure = (effectiveFlow * (intermediateTemperature + 273.15)) / 600;
  const temperatureAboveLptFloor = Math.max(0, intermediateTemperature - 100);
  const lptPressurePerStage = lptCount > 0 ? intermediatePressure / lptCount : 0;
  const lptPeakPressure = Math.max(1, 3.640711 + 0.002917 * (intermediateTemperature - 250));
  const lptSigma = Math.max(
    0.4,
    (lptPressurePerStage <= lptPeakPressure ? 1.453707 : 1.777507) +
      0.003999 * (intermediateTemperature - 250),
  );
  const temperaturePressureProduct = lptPressurePerStage * temperatureAboveLptFloor;
  const lptTemperatureEffect =
    temperaturePressureProduct <= 1014.36625
      ? 1
      : Math.exp(-0.5 * Math.pow((temperaturePressureProduct - 1014.36625) / 454.956334, 2));
  const lptPressureEffect = Math.exp(
    -0.5 * Math.pow((lptPressurePerStage - lptPeakPressure) / lptSigma, 2),
  );
  const lptTorque =
    effectiveFlow *
    0.309697 *
    Math.pow(temperatureAboveLptFloor, 0.770734) *
    lptTemperatureEffect *
    lptPressureEffect;

  return hptTorque * HIGH_TEMPERATURE_HPT_CORRECTION + lptTorque * HIGH_TEMPERATURE_LPT_CORRECTION;
}

function calculateTurbineTorque(
  temperature: number,
  effectiveFlow: number,
  hptCount: number,
  lptCount: number,
): number {
  if (temperature <= 100 || temperature >= 3000 || effectiveFlow <= 0) return 0;
  if (temperature > 500) {
    return calculateHighTemperatureTorque(temperature, effectiveFlow, hptCount, lptCount);
  }
  return calculateLowTemperatureTorque(temperature, effectiveFlow, hptCount, lptCount);
}

function calculateRpmDelta(
  torque: number,
  steamFlow: number,
  hptCount: number,
  lptCount: number,
  generatorEngagement: number,
): number {
  if (steamFlow <= 0) return 0;
  const stageMass = 2.8 + 1.572 * hptCount + 3.138 * lptCount;
  return (torque - 0.552 * steamFlow * generatorEngagement) / stageMass - 1.811;
}

function calculatePowerOutputMmf(
  torque: number,
  steamFlow: number,
  hptCount: number,
  lptCount: number,
  generatorEngagement: number,
): number {
  if (torque <= 0 || steamFlow <= 0) return 0;

  const drag = 1.82 + 1.12 * hptCount + 2.17 * lptCount;
  const hardCap = Math.min(550, 126.5 * (steamFlow / 6));
  const rawPower = Math.max(0, Math.min(torque * 0.12 * Math.PI - drag, hardCap));
  const stageMass = 2.8 + 1.572 * hptCount + 3.138 * lptCount;
  const rpmDelta = calculateRpmDelta(torque, steamFlow, hptCount, lptCount, generatorEngagement);
  if (rpmDelta < -5 || rpmDelta > 5) return 0;

  const syncFactor = Math.exp(-24.115 * Math.pow((stageMass * rpmDelta) / torque, 2));
  const generatorCap = hardCap * (generatorEngagement / 100);

  return Math.min(rawPower * syncFactor, generatorCap);
}

function calculateLpsOutletTemperature(
  inputTemperature: number,
  bypassPercent: number,
  hptCount: number,
): number {
  if (inputTemperature <= 100) return inputTemperature;

  const bypassFraction = bypassPercent / 100;
  const lpsBaseTemperature =
    inputTemperature >= 300
      ? 0.00007659 * inputTemperature * inputTemperature + 0.097811 * inputTemperature + 138.3357
      : 100 +
        50.524 * ((inputTemperature - 100) / 100) -
        6.619 * Math.pow((inputTemperature - 100) / 100, 2);
  const lpsTemperature = hptCount > 0 ? lpsBaseTemperature : lpsBaseTemperature + 32.935;

  return (1 - bypassFraction) * lpsTemperature + bypassFraction * (0.7 * inputTemperature);
}

const description =
  'Based on Milza’s Turbine Calc, with a small high-temperature correction from modular turbine tests. Enter steam flow, inlet temperature, turbine counts, bypass, and generator engagement for an estimated output. This is an empirical fit, not the game’s internal turbine code.';

const r_modular_turbine_01Base: SpecialRecipe['base'] = {
  id: 'r_modular_turbine_01',
  name: 'Edit in Settings',
  machine_id: 'm_modular_turbine',
  cycle_time: 1,
  power_use: 0,
  power_type: 'HV',
  powerEffects: [
    {
      power_type: 'HV',
      power_use: 0,
      label: 'HV Power Production',
    },
  ],
  pollution: 0,
  inputs: [
    {
      product_id: 'p_high_pressure_steam',
      quantity: 0,
      allowZeroQuantity: true,
      port_ids: ['m_turbine_input_port_1', 'm_turbine_input_port_2'],
    },
  ],
  outputs: [
    {
      product_id: 'p_low_pressure_steam',
      quantity: 0,
      allowZeroQuantity: true,
      temperature: 0,
      port_ids: ['m_turbine_output_port_1', 'm_turbine_output_port_2'],
    },
  ],
};

const r_modular_turbine_01: SpecialRecipe = {
  base: r_modular_turbine_01Base,

  description,
  excludeFromAutocomplete: true,
  potentialInputs: ['p_high_pressure_steam'],
  potentialOutputs: ['p_low_pressure_steam'],
  thermal: { inlets: { 0: 'input_steam_temperature' } },
  settings: {
    steam_flow: {
      type: 'number',
      label: 'HPS / LPS Steam Flow Rate (L/s)',
      default: 6000,
      min: 0,
    },
    input_steam_temperature: {
      type: 'number',
      label: 'Input Steam Temperature (°C)',
      default: 450,
      min: -273.15,
    },
    hpt_count: {
      type: 'number',
      label: 'HPT Count',
      default: 2,
      min: 0,
      step: 1,
    },
    lpt_count: {
      type: 'number',
      label: 'LPT Count',
      default: 2,
      min: 1,
      step: 1,
    },
    steam_bypass: {
      type: 'number',
      label: 'Steam Bypass (%)',
      default: 0,
      min: 0,
      max: 97.5,
      step: 2.5,
    },
    generator_engagement: {
      type: 'number',
      label: 'Generator Engagement (%)',
      default: 100,
      min: 0,
      max: 100,
      step: 2.5,
    },
  },
  compute: (context) => {
    const settings = context.settings;
    const steamFlow = Math.max(0, finiteNumber(settings.steam_flow, 6000));
    const settingInputTemperature = finiteNumber(settings.input_steam_temperature, 450);
    const inputSteamTemperature = finiteNumber(context.temperatures[0], settingInputTemperature);
    const hptCount = Math.max(0, Math.round(finiteNumber(settings.hpt_count, 2)));
    const lptCount = Math.max(1, Math.round(finiteNumber(settings.lpt_count, 2)));
    const bypassPercent = Math.min(97.5, Math.max(0, finiteNumber(settings.steam_bypass, 0)));
    const generatorEngagement = Math.min(
      100,
      Math.max(0, finiteNumber(settings.generator_engagement, 100)),
    );

    const steamFlowKlps = steamFlow / 1000;
    const effectiveSteamFlowKlps = steamFlowKlps * (1 - bypassPercent / 100);
    const torque = calculateTurbineTorque(
      inputSteamTemperature,
      effectiveSteamFlowKlps,
      hptCount,
      lptCount,
    );
    const rpmDelta = calculateRpmDelta(
      torque,
      steamFlowKlps,
      hptCount,
      lptCount,
      generatorEngagement,
    );
    const isSynced = torque > 0 && Math.abs(rpmDelta) <= 5;
    const outputSteamTemperature = calculateLpsOutletTemperature(
      inputSteamTemperature,
      bypassPercent,
      hptCount,
    );
    const powerProductionMmf = calculatePowerOutputMmf(
      torque,
      steamFlowKlps,
      hptCount,
      lptCount,
      generatorEngagement,
    );

    const powerOutput = powerProductionMmf === 0 ? 0 : -powerProductionMmf * 1_000_000;

    return {
      name: isSynced ? `${hptCount} HPT - ${lptCount} LPT Turbine` : 'Unsynced',
      power_use: powerOutput,
      powerEffects: [
        {
          power_type: 'HV' as const,
          power_use: powerOutput,
          label: 'HV Power Production',
        },
      ],
      inputs: [
        {
          product_id: 'p_high_pressure_steam',
          quantity: steamFlow,
          allowZeroQuantity: true,
          port_ids: ['m_turbine_input_port_1', 'm_turbine_input_port_2'],
        },
      ],
      outputs: [
        {
          product_id: 'p_low_pressure_steam',
          quantity: steamFlow,
          allowZeroQuantity: true,
          temperature: outputSteamTemperature,
          port_ids: ['m_turbine_output_port_1', 'm_turbine_output_port_2'],
        },
      ],
    };
  },
  computeMachineCost: (settings) => {
    const hptCount = (settings.hpt_count as number) ?? 2;
    const lptCount = (settings.lpt_count as number) ?? 2;
    const getCost = (id: string) => getMachine(id)?.cost ?? 0;

    return (
      getCost('m_turbine_input') +
      getCost('m_intermediate_pressure_turbine') +
      getCost('m_low_pressure_turbine') * Math.max(1, lptCount) +
      getCost('m_turbine_generator') +
      getCost('m_turbine_output') +
      getCost('m_high_pressure_turbine') * Math.max(0, hptCount)
    );
  },
  computeModelCount: (settings) => {
    const hptCount = (settings.hpt_count as number) ?? 2;
    const lptCount = (settings.lpt_count as number) ?? 2;
    const inputFlow = (settings.steam_flow as number) ?? 6000;
    const inputOutputCount = inputFlow > 12000 ? 6 : 4;

    return Math.max(0, hptCount) + Math.max(1, lptCount) + 1 + inputOutputCount + 2;
  },
  computeMachineSpace: (settings) => {
    const hptCount = Math.max(0, (settings.hpt_count as number) ?? 2);
    const lptCount = Math.max(1, (settings.lpt_count as number) ?? 2);
    const area = (id: string) => {
      const machine = getMachine(id);
      return machine ? machine.size.x * machine.size.y : 0;
    };

    return (
      area('m_turbine_input') +
      area('m_intermediate_pressure_turbine') +
      area('m_low_pressure_turbine') * lptCount +
      area('m_turbine_generator') +
      area('m_turbine_output') +
      area('m_high_pressure_turbine') * hptCount
    );
  },
};

export { r_modular_turbine_01 };
