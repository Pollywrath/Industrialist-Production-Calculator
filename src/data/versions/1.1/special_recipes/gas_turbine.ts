import type {
  ListSettingDefinition,
  SpecialRecipe,
  SpecialRecipeOverrides,
} from '../../../../types/specialRecipes';
import { getMachine } from '../../../lookup';

const AMBIENT_TEMPERATURE_C = 18.1;
const KELVIN_OFFSET = 273.15;
const AMBIENT_PRESSURE_MPA = 0.1;
const MACHINE_OIL_POWER_MULTIPLIER = 1.4;
const MACHINE_OIL_USE_DIVISOR = 70;
const MAX_FUEL_FLOW = 120;
const MAX_HEAT_EXCHANGER_FLOW = 240;
const MAX_HEAT_EXCHANGERS = 4;
const HEAT_EXCHANGER_UA = 2;
const HEAT_EXCHANGER_MAX_TEMPERATURE_C = 420;
const TRIP_POWER_FLOOR = 3.6;

type FuelCode =
  | 'M'
  | 'H'
  | 'PH'
  | 'NGL'
  | 'WFG'
  | 'TG'
  | 'RG'
  | 'ETH'
  | 'E10'
  | 'GAS'
  | 'LG'
  | 'RD'
  | 'D'
  | 'PQD'
  | 'CD'
  | 'LO'
  | 'FO'
  | 'CO'
  | 'HO';

type FuelParameters = readonly [
  minimumPressure: number,
  ignitionTemperatureK: number,
  blowTemperatureK: number,
  minimumTemperatureK: number,
  optimalTemperatureK: number,
  maximumTemperatureK: number,
  ceilingTemperatureK: number,
  fuelHeatCapacityFactor: number,
  unusedExhaustMassFactor: number,
  oxygenDemandFactor: number,
  chamberOxygenCapacity: number,
  pollutionFactor: number,
  fuelEnergyFactor: number,
  bellCurveExponent: number,
  mixingFactor: number,
];

interface FuelStage {
  side: 1 | 2;
  fuelProduct: string;
  flow: number;
}

interface HeatExchangerSetting {
  flow: number;
  inletTemperature: number;
}

interface TurbineCalculation {
  powerWithoutOil: number;
  powerWithOil: number;
  netPower: number;
  machineOilUse: number;
  pollution: number;
  tripped: boolean;
  exhaustTemperature: number;
  streamHeatCapacity: number;
}

const FUEL_CODE_BY_PRODUCT: Readonly<Record<string, FuelCode>> = {
  p_methane: 'M',
  p_hydrogen: 'H',
  p_pressurized_hydrogen: 'PH',
  p_ngl: 'NGL',
  'p_water-free_gas': 'WFG',
  p_tail_gas: 'TG',
  p_raw_gas: 'RG',
  p_ethanol: 'ETH',
  p_gasolinee10: 'E10',
  p_gasoline: 'GAS',
  p_leaded_gasoline: 'LG',
  p_refined_diesel: 'RD',
  p_diesel: 'D',
  p_poor_quality_diesel: 'PQD',
  p_crude_diesel: 'CD',
  p_light_oil: 'LO',
  p_fracking_oil: 'FO',
  p_crude_oil: 'CO',
  p_heavy_oil: 'HO',
};

const FUEL_PRODUCT_IDS = Object.keys(FUEL_CODE_BY_PRODUCT);
const GAS_FUELS = new Set<FuelCode>(['M', 'H', 'PH', 'NGL', 'WFG', 'TG', 'RG']);

const MODEL_PARAMETERS = {
  airHeatCapacity: 0.13104,
  compressorOxygen: [2.68, 4.02, 5.361, 6.701, 8.041, 9.381, 10.721, 12.061],
  compressorLoss: [
    27.50214027745211, 58.662912127328916, 108.59848777571275, 173.99734650513972,
    271.5010044934402, 406.61140318360697, 591.1393056051242, 839.7619048349698,
  ],
  compressorEfficiency: 0.690421053906248,
  compressorPressureExponent: 2.0201081083374,
  combustionTemperatureRelaxation: 0.5138085200523117,
  bladeDrag: 6.570629604864159,
  bladePressureRetention: 0.25042457036799476,
  bladePolytropicBase: 0.24256957078394006,
  bladeTemperatureLinear: -0.0040765135221834965,
  bladeTemperatureQuadratic: -0.020039999974941686,
  bladePowerScale: 0.48033094571158247,
  intakeAirExponent: 0.99614851953118,
  intakeOxygenExponent: 1.001192518470959,
  oxygenCapacityExponent: 1.8021076696054903,
  gasOxygenCapacityExponent: 1.816078083343599,
  compressorLoadFloor: 0.019568112418362114,
  bladeLoadFloor: 1.0000399999959588,
  excessIntakePenalty: 0.038476,
} as const;

const FUEL_PARAMETERS: Readonly<Record<FuelCode, FuelParameters>> = {
  M: [
    0.4, 440, 359.999999036084, 500, 909.1582858317279, 1323.15, 1438.8558781936108,
    0.012374209609052429, 0.0143, 1.3731668559941765, 105.87420788950772, 0.2995158827450141,
    177.97403994761947, 3.9347200901861386, 1.0301380077508737,
  ],
  H: [
    0.4, 900, 1042.7985007458415, 1125.15, 1402.5816963416457, 1673.15, 1758.7748994758003,
    0.00322799999999991, 0.003224, 0.3372726835526562, 6.6, 0, 44.51822371438102, 4.094314867812784,
    1.0214543022792242,
  ],
  PH: [
    1.7, 900, 1042.7985007458415, 1073.15, 1402.5816963416457, 1673.15, 1758.7748994758003,
    0.0322799999999991, 0.03224, 3.372726835526562, 9.350329667293746, -0.000018422110505276287,
    445.1822371438102, 4.094314867812784, 1.0214543022792242,
  ],
  NGL: [
    0.4, 580, 499.9999789587744, 773.15, 549.9999789587744, 1223.15, 1290.0667538688278,
    0.02618994503198036, 0.0262, 2.9730899637084724, 4.097454912149202, 1.0058503997847643,
    211.6030656499526, 10.600190543095252, 3.0665777594295753,
  ],
  WFG: [
    1.7, 485, 450.5170161922189, 650, 896.6715552928555, 1373.15, 1474.5700686983828,
    0.01276052993635644, 0.011, 1.7304040654363022, 6.05993370752646, 0.7970239626478272,
    77.8657293077735, 4.9160731960981074, 1.6839072353748226,
  ],
  TG: [
    0.4, 485, 497.1120974757237, 500, 550.6711217113528, 1133.15, 1196.7338773952993,
    0.011789429080200278, 0.013, 1.748829993831002, 12.36533129005409, 1.5014192907291855,
    118.66537139883648, 8.288494435511325, 1.4034846828295682,
  ],
  RG: [
    1,
    488,
    522.8963743862413,
    650,
    912.8508427242685,
    1323.15,
    Number('1414.2972833294335'),
    0.015445880414295433,
    0.013,
    2.0944986636412097,
    4.030482513617791,
    1.1926501604954869,
    36.05822335794088,
    4.2513999938176,
    2.555210767754259,
  ],
  ETH: [
    1.7, 1055, 1150.2155050004017, 1225, 1479.806825708175, 1683.15, 1710.1936787077848,
    0.06553000000000007, 0.08, 8.161040093218087, 4.295554162582955, 0.19732072322638425,
    141.38579490406613, 2.16195274366584, 1.7065059405331118,
  ],
  E10: [
    1.7, 1065, 1165.8711495367777, 1223.15, 1557.3851524112636, 1850, 1938.11286400605,
    0.06538036021119088, 0.075, 6.689837258972295, 9.325830403599126, 6.509959806414228,
    783.8123198697594, 4.030514739063294, 1.0073775299097856,
  ],
  GAS: [
    1.7, 1040, 1242.808020677903, 1323.15, 1592.8509642469805, 1873.15, 1966.5370314618629,
    0.06546000000002786, 0.0655, 8.849809363818425, 7.37562292212277, 8.496049759455477,
    775.2905832200303, 3.7028683938923663, 1.1455108982117261,
  ],
  LG: [
    1.7, 1360, 1553.7404538897317, 1623.15, 1857.2216117654748, 2090, 2149.1834596767344,
    0.06547271983656815, 0.0655, 6.822924448991805, 6.20695016598503, 25.00801992055266,
    963.2111449623236, 4.031569433291563, 1.0247254923497604,
  ],
  RD: [
    5, 1450, 1584.7033776499125, 1673.15, 2009.809792553951, 2328.15, 2416.4398841234934,
    0.09160999999190302, 0.0864, 10.741907943753443, 7.651930850360522, 8.504481801510144,
    1366.5231174943174, 4.013293004978266, 1.0101333219356532,
  ],
  D: [
    5,
    1480,
    Number('1647.0626954313073'),
    1723.15,
    2012.5833021683175,
    2283.15,
    Number('2356.305338418534'),
    0.08907003259304737,
    0.0891,
    12.899924297879197,
    39.832111845221036,
    8.996599632955055,
    1099.9498855410018,
    4.090957965847983,
    1.2145532021179817,
  ],
  PQD: [
    5, 1480, 1641.6808540539473, 1723.15, 1975.0273408719981, 2283.15, 2367.836563793836,
    0.0852000000000581, 0.0852, 10.183548786681405, 3.698616789903021, 9.506654079517974,
    1034.6480069232096, 3.5018869068444243, 1.290481121693062,
  ],
  CD: [
    1.7, 1490, 1644.3496162023923, 1723.15, 1930.6737283656337, 2283.15, 2408.7532310180645,
    0.0916599999999951, 0.11, 10.133045319067032, 3.659936765827436, 10.000794764712138,
    945.0022563924684, 2.9421143138538683, 1.277493699015249,
  ],
  LO: [
    2.8, 1480, 1592.1217662806405, 1673.15, 1938.8846943350388, 2231.15, 2322.5099408877063,
    0.07214033606012309, 0.095, 20.591351581206233, 16.070586839434807, 14.000362921639438,
    829.6384990496135, 3.6261823342634614, 1.4150858632343128,
  ],
  FO: [
    5, 1720, 1842.7076261610246, 1923.15, 2163.8285840714525, 2473.15, 2804.5172404203445,
    0.10634005983442268, 0.13, 17.80898342372214, 16.052281603435716, 17.000408805659273,
    891.6427493905001, 3.604863953873753, 0.6498440190607891,
  ],
  CO: [
    5,
    1760,
    1910.1948830431838,
    1973.15,
    2144.1497602392074,
    2339.55,
    Number('2391.7649003422394'),
    0.10498000000000007,
    0.125,
    12.49404303524726,
    2.4099071381372252,
    15.000410534690944,
    889.8863343600816,
    3.807978268432509,
    0.9411618490737914,
  ],
  HO: [
    5, 1980, 2150.625831516179, 2220, 2614.4855655405822, 2573.15, 3085.2162091060154,
    0.11830000000000007, 0.145, 22.01963529747173, 29.779821540596053, 15.000274452795685,
    952.4545317425357, 5.7819265768856365, 1.536680922438865,
  ],
};

const INLET_PRESSURE_BY_MEDIUM: Readonly<Record<number, number>> = {
  1: 0.6,
  2: 1.1,
  3: 2,
  4: 3.7,
  5: 7,
  6: 13.5,
  7: 26.4,
  8: 52.1,
};

const INLET_TEMPERATURE_BY_MEDIUM: Readonly<Record<number, number>> = {
  1: 214.9,
  2: 308.1,
  3: 417.5,
  4: 551.2,
  5: 716.6,
  6: 921.1,
  7: 1172.7,
  8: 1480.9,
};

function finiteNumber(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  return Math.max(min, Math.min(max, finiteNumber(value, fallback)));
}

function clampInteger(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
}

function getList(
  value: unknown,
  fallback: Record<string, unknown>[] = [],
): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> =>
          item !== null && typeof item === 'object' && !Array.isArray(item),
      )
    : fallback;
}

function getChamberSide(entry: Record<string, unknown>): 1 | 2 {
  return Number(entry.side) === 2 ? 2 : 1;
}

function getFuelStages(settings: Record<string, unknown>): FuelStage[] {
  return getList(settings.chambers).map((entry) => ({
    side: getChamberSide(entry),
    fuelProduct: typeof entry.fuel_product === 'string' ? entry.fuel_product : '',
    flow: clampNumber(entry.fuel_flow, 0, MAX_FUEL_FLOW, 0),
  }));
}

function getFuelCode(productId: string): FuelCode | null {
  return FUEL_CODE_BY_PRODUCT[productId] ?? null;
}

function getHeatExchangers(settings: Record<string, unknown>): HeatExchangerSetting[] {
  return getList(settings.heat_exchangers)
    .slice(0, MAX_HEAT_EXCHANGERS)
    .map((entry) => ({
      flow: clampNumber(entry.flow_rate, 0, MAX_HEAT_EXCHANGER_FLOW, 240),
      inletTemperature: clampNumber(
        entry.inlet_temperature,
        -273.15,
        HEAT_EXCHANGER_MAX_TEMPERATURE_C,
        18,
      ),
    }));
}

function calculateHeatExchangerOutputs(
  gasInTemperature: number,
  gasHeatCapacity: number,
  heatExchangers: HeatExchangerSetting[],
  inletTemperatures: Record<number, number>,
): number[] {
  let currentGasTemperature = gasInTemperature;

  return heatExchangers.map((heatExchanger, index) => {
    const waterInTemperature = finiteNumber(
      inletTemperatures[index],
      heatExchanger.inletTemperature,
    );
    const waterCapacityRate = heatExchanger.flow / MAX_HEAT_EXCHANGER_FLOW;
    if (waterCapacityRate <= 0) return waterInTemperature;

    const gasCapacityRate = Math.max(0.05, gasHeatCapacity);
    const minimumCapacityRate = Math.min(gasCapacityRate, waterCapacityRate);
    const maximumCapacityRate = Math.max(gasCapacityRate, waterCapacityRate);
    const capacityRatio = minimumCapacityRate / Math.max(1e-9, maximumCapacityRate);
    const numberOfTransferUnits = HEAT_EXCHANGER_UA / Math.max(1e-9, minimumCapacityRate);
    const effectiveness =
      Math.abs(1 - capacityRatio) < 0.00001
        ? numberOfTransferUnits / (1 + numberOfTransferUnits)
        : (1 - Math.exp(-numberOfTransferUnits * (1 - capacityRatio))) /
          Math.max(
            1e-9,
            1 - capacityRatio * Math.exp(-numberOfTransferUnits * (1 - capacityRatio)),
          );
    const exchangerGasInTemperature = Math.max(waterInTemperature, currentGasTemperature);
    const transferredHeat =
      effectiveness *
      minimumCapacityRate *
      Math.max(0, exchangerGasInTemperature - waterInTemperature);
    const waterOutTemperature = Math.min(
      HEAT_EXCHANGER_MAX_TEMPERATURE_C,
      waterInTemperature + transferredHeat / waterCapacityRate,
    );
    currentGasTemperature = Math.max(
      waterInTemperature,
      exchangerGasInTemperature - transferredHeat / gasCapacityRate,
    );
    return waterOutTemperature;
  });
}

function simulateGasTurbine(
  bladeCount: number,
  mediumCount: number,
  sideIntakeCount: number,
  stages: FuelStage[],
  useMachineOil: boolean,
): TurbineCalculation {
  const optimalSideIntakes = 2 * (1 + mediumCount) - 1;
  const sideIntakeFactor = Math.min(1, Math.max(1, sideIntakeCount + 1) / (optimalSideIntakes + 1));
  const intakeAirFactor = Math.pow(sideIntakeFactor, MODEL_PARAMETERS.intakeAirExponent);
  const oxygenFactor = Math.pow(sideIntakeFactor, MODEL_PARAMETERS.intakeOxygenExponent);
  const inletPressure = INLET_PRESSURE_BY_MEDIUM[mediumCount];
  const inletTemperature = INLET_TEMPERATURE_BY_MEDIUM[mediumCount];
  let currentTemperature = inletTemperature;
  let streamHeatCapacity = MODEL_PARAMETERS.airHeatCapacity * (1 + mediumCount) * intakeAirFactor;
  let currentOxygen = MODEL_PARAMETERS.compressorOxygen[mediumCount - 1] * oxygenFactor;
  const gasOxygenCapacityFactor = Math.pow(
    (1 + mediumCount) / 7,
    MODEL_PARAMETERS.gasOxygenCapacityExponent,
  );
  const oxygenCapacityFactor = Math.pow(
    (1 + mediumCount) / 7,
    MODEL_PARAMETERS.oxygenCapacityExponent,
  );
  let totalPollution = 0;
  let ignitedStageCount = 0;

  for (
    let stageOrderIndex = 0, stageIndex = stages.length - 1;
    stageIndex >= 0;
    stageOrderIndex++, stageIndex--
  ) {
    const stage = stages[stageIndex];
    const fuelCode = getFuelCode(stage.fuelProduct);
    const fuelParameters = fuelCode ? FUEL_PARAMETERS[fuelCode] : undefined;
    const stageFlow = clampNumber(stage.flow, 0, MAX_FUEL_FLOW, 0);
    if (!fuelCode || !fuelParameters || stageFlow <= 0) continue;

    const [
      minimumPressure,
      ignitionTemperatureK,
      blowTemperatureK,
      ,
      optimalTemperatureK,
      ,
      ceilingTemperatureK,
      fuelHeatCapacityFactor,
      ,
      oxygenDemandFactor,
      chamberOxygenCapacity,
      pollutionFactor,
      fuelEnergyFactor,
      bellCurveExponent,
      mixingFactor,
    ] = fuelParameters;
    const fuelRatio = stageFlow / MAX_FUEL_FLOW;
    const fuelHeatCapacity = fuelRatio * fuelHeatCapacityFactor;
    const stagePressureIn =
      AMBIENT_PRESSURE_MPA +
      (inletPressure - AMBIENT_PRESSURE_MPA) * Math.pow(0.95, stageOrderIndex);
    const stageTemperatureIn = currentTemperature;
    const stageTemperatureInK = stageTemperatureIn + KELVIN_OFFSET;
    let compressorEfficiency = 1;
    if (stagePressureIn < minimumPressure - 0.000001) {
      compressorEfficiency =
        MODEL_PARAMETERS.compressorEfficiency *
        Math.pow(
          Math.max(0, stagePressureIn) / Math.max(0.000001, minimumPressure),
          MODEL_PARAMETERS.compressorPressureExponent,
        );
    }

    const fuelOxygenCapacityFactor = GAS_FUELS.has(fuelCode)
      ? gasOxygenCapacityFactor
      : oxygenCapacityFactor;
    const oxygenAvailable = Math.min(
      currentOxygen,
      chamberOxygenCapacity * fuelOxygenCapacityFactor * oxygenFactor,
    );
    const unlitOutletTemperature =
      stageTemperatureIn -
      (fuelHeatCapacity * (stageTemperatureIn - AMBIENT_TEMPERATURE_C)) /
        (streamHeatCapacity + fuelHeatCapacity);
    let outletTemperature = unlitOutletTemperature;
    let chamberEfficiency = 0;
    let oxygenConsumed = 0;

    if (
      stageTemperatureInK > ignitionTemperatureK &&
      (fuelCode === 'H' || oxygenAvailable > 0.00001)
    ) {
      for (let iteration = 0; iteration < 25; iteration++) {
        const blendedCombustionTemperature =
          (1 - MODEL_PARAMETERS.combustionTemperatureRelaxation) * unlitOutletTemperature +
          MODEL_PARAMETERS.combustionTemperatureRelaxation * outletTemperature;
        const combustionTemperatureK = blendedCombustionTemperature + KELVIN_OFFSET;
        const normalizedTemperatureDelta =
          combustionTemperatureK < optimalTemperatureK
            ? (optimalTemperatureK - combustionTemperatureK) /
              Math.max(20, optimalTemperatureK - blowTemperatureK)
            : (combustionTemperatureK - optimalTemperatureK) /
              Math.max(20, ceilingTemperatureK - optimalTemperatureK);
        const turbineEfficiency = Math.exp(
          -Math.min(50, Math.pow(Math.max(0, normalizedTemperatureDelta), bellCurveExponent)),
        );
        const mixtureEfficiency =
          fuelCode === 'H'
            ? 1
            : 1 -
              Math.exp(
                -Math.min(
                  50,
                  (mixingFactor * oxygenAvailable) / Math.max(1e-7, oxygenDemandFactor * fuelRatio),
                ),
              );
        chamberEfficiency = turbineEfficiency * mixtureEfficiency * compressorEfficiency;
        const candidateOutletTemperature =
          unlitOutletTemperature +
          (fuelRatio * fuelEnergyFactor * chamberEfficiency) /
            (streamHeatCapacity + fuelHeatCapacity);
        outletTemperature = 0.65 * candidateOutletTemperature + 0.35 * outletTemperature;
      }
      oxygenConsumed = Math.min(currentOxygen, oxygenDemandFactor * fuelRatio * chamberEfficiency);
    }

    if (chamberEfficiency > 0.02) ignitedStageCount += 1;
    currentOxygen = Math.max(0, currentOxygen - oxygenConsumed);
    streamHeatCapacity += fuelHeatCapacity;
    totalPollution += fuelRatio * (pollutionFactor * 8.64) * (2 - Math.min(1, chamberEfficiency));
    currentTemperature = outletTemperature;
  }

  const bladePressure =
    AMBIENT_PRESSURE_MPA + (inletPressure - AMBIENT_PRESSURE_MPA) * Math.pow(0.95, stages.length);
  const bladeTemperatureK = currentTemperature + KELVIN_OFFSET;
  let currentBladePressure = bladePressure;
  let currentBladeTemperatureK = bladeTemperatureK;
  for (let bladeStageIndex = 0; bladeStageIndex < bladeCount; bladeStageIndex++) {
    const nextBladePressure =
      AMBIENT_PRESSURE_MPA +
      (currentBladePressure - AMBIENT_PRESSURE_MPA) * MODEL_PARAMETERS.bladePressureRetention;
    const bladePressureRatio =
      nextBladePressure / Math.max(AMBIENT_PRESSURE_MPA, currentBladePressure);
    const normalizedBladeTemperature = (currentBladeTemperatureK - 1000) / 1000;
    const polytropicExponent =
      MODEL_PARAMETERS.bladePolytropicBase +
      MODEL_PARAMETERS.bladeTemperatureLinear * normalizedBladeTemperature +
      MODEL_PARAMETERS.bladeTemperatureQuadratic *
        normalizedBladeTemperature *
        normalizedBladeTemperature;
    currentBladeTemperatureK *= Math.pow(bladePressureRatio, polytropicExponent);
    currentBladePressure = nextBladePressure;
  }

  const bladeTemperatureDrop = bladeTemperatureK - currentBladeTemperatureK;
  const exhaustTemperature = currentBladeTemperatureK - KELVIN_OFFSET;
  const grossPower = MODEL_PARAMETERS.bladePowerScale * streamHeatCapacity * bladeTemperatureDrop;
  const bladeLoad =
    MODEL_PARAMETERS.bladeDrag *
    bladeCount *
    (MODEL_PARAMETERS.bladeLoadFloor + (1 - MODEL_PARAMETERS.bladeLoadFloor) * intakeAirFactor);
  const compressorLoad =
    MODEL_PARAMETERS.compressorLoss[mediumCount - 1] *
    (MODEL_PARAMETERS.compressorLoadFloor +
      (1 - MODEL_PARAMETERS.compressorLoadFloor) * intakeAirFactor);
  const rawPowerBeforeOil = grossPower - bladeLoad - compressorLoad;
  const extraIntakePenalty =
    MODEL_PARAMETERS.excessIntakePenalty * Math.max(0, sideIntakeCount - optimalSideIntakes);
  const tripped = ignitedStageCount === 0 || rawPowerBeforeOil < TRIP_POWER_FLOOR;
  const powerWithoutOil = tripped
    ? 0
    : Math.max(0, rawPowerBeforeOil - extraIntakePenalty / MACHINE_OIL_POWER_MULTIPLIER);
  const powerWithOil = tripped
    ? 0
    : Math.max(0, rawPowerBeforeOil * MACHINE_OIL_POWER_MULTIPLIER - extraIntakePenalty);

  return {
    powerWithoutOil,
    powerWithOil,
    netPower: useMachineOil ? powerWithOil : powerWithoutOil,
    machineOilUse: useMachineOil && !tripped ? powerWithOil / MACHINE_OIL_USE_DIVISOR : 0,
    pollution: totalPollution,
    tripped,
    exhaustTemperature,
    streamHeatCapacity,
  };
}

const chamberFields: ListSettingDefinition['itemFields'] = {
  side: {
    type: 'select',
    label: 'Side',
    default: 1,
    options: [
      { label: 'Right', value: 1 },
      { label: 'Left', value: 2 },
    ],
  },
  fuel_product: {
    type: 'product',
    label: 'Fuel Product',
    productType: 'Fluid',
    productIds: FUEL_PRODUCT_IDS,
    allowNone: true,
    default: 'p_methane',
  },
  fuel_flow: {
    type: 'number',
    label: 'Fuel Flow (L/s)',
    default: 120,
    min: 0,
    max: MAX_FUEL_FLOW,
    step: 0.01,
  },
};

const settings: SpecialRecipe['settings'] = {
  blade_count: {
    type: 'number',
    label: 'Turbine Blade Count',
    default: 5,
    min: 1,
    max: 10,
    step: 1,
  },
  chambers: {
    type: 'list',
    label: 'Combustion Chambers',
    itemLabel: 'Chamber',
    itemLayout: 'row',
    itemFields: chamberFields,
    default: [
      { side: 1, fuel_product: 'p_refined_diesel', fuel_flow: 34 },
      { side: 1, fuel_product: 'p_pressurized_hydrogen', fuel_flow: 120 },
      { side: 1, fuel_product: 'p_methane', fuel_flow: 120 },
    ],
  },
  medium_compressor_count: {
    type: 'number',
    label: 'Medium Compressor Count',
    default: 5,
    min: 1,
    max: 8,
    step: 1,
  },
  air_intake_2_count: {
    type: 'number',
    label: 'Air Intake2 Count',
    default: 11,
    min: 0,
    max: 40,
    step: 1,
  },
  use_machine_oil: {
    type: 'select',
    label: 'Use Machine Oil',
    default: true,
    options: [
      { label: 'Yes', value: true },
      { label: 'No', value: false },
    ],
  },
  heat_exchangers: {
    type: 'list',
    label: 'Gas Turbine Heat Exchangers',
    itemLabel: 'Heat Exchanger',
    maxItems: MAX_HEAT_EXCHANGERS,
    itemFields: {
      inlet_temperature: {
        type: 'number',
        label: 'Inlet Temp (°C)',
        default: 18,
        min: -273.15,
        max: HEAT_EXCHANGER_MAX_TEMPERATURE_C,
        step: 0.01,
      },
      flow_rate: {
        type: 'number',
        label: 'Flow (L/s)',
        default: MAX_HEAT_EXCHANGER_FLOW,
        min: 0,
        max: MAX_HEAT_EXCHANGER_FLOW,
        step: 0.01,
      },
    },
    default: [],
  },
};

const r_gas_turbine_01Base: SpecialRecipe['base'] = {
  id: 'r_gas_turbine_01',
  name: 'Gas Turbine',
  machine_id: 'm_gas_turbine',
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
  inputs: [],
  outputs: [],
};

const linkedHeatExchangerStreams = Array.from({ length: MAX_HEAT_EXCHANGERS }, (_, index) => ({
  id: `gas_turbine_heat_exchanger_${index + 1}`,
  inputIndex: index,
  outputIndex: index,
  getMaximumFlowPerMachine: () => MAX_HEAT_EXCHANGER_FLOW,
}));

function getComponentCounts(settingsValues: Record<string, unknown>) {
  const chamberEntries = getList(settingsValues.chambers);
  const chamber1Count = chamberEntries.filter((entry) => getChamberSide(entry) === 1).length;
  const chamber2Count = chamberEntries.filter((entry) => getChamberSide(entry) === 2).length;
  const heatExchangerCount = getHeatExchangers(settingsValues).length;
  return {
    bladeCount: clampInteger(settingsValues.blade_count, 1, 10, 5),
    mediumCompressorCount: clampInteger(settingsValues.medium_compressor_count, 1, 8, 5),
    airIntake2Count: clampInteger(settingsValues.air_intake_2_count, 0, 40, 11),
    chamber1Count,
    chamber2Count,
    heatExchangerCount,
  };
}

function computeGasTurbine(
  settingsValues: Record<string, unknown>,
  temperatures: Record<number, number>,
): SpecialRecipeOverrides {
  const counts = getComponentCounts(settingsValues);
  const stages = getFuelStages(settingsValues);
  const useMachineOil = settingsValues.use_machine_oil !== false;
  const turbine = simulateGasTurbine(
    counts.bladeCount,
    counts.mediumCompressorCount,
    counts.airIntake2Count,
    stages,
    useMachineOil,
  );
  const heatExchangers = getHeatExchangers(settingsValues);
  const configurationName = [
    counts.bladeCount,
    counts.chamber1Count + counts.chamber2Count,
    counts.mediumCompressorCount,
    counts.airIntake2Count,
  ].join(':');
  const heatExchangerTemperatures = calculateHeatExchangerOutputs(
    turbine.exhaustTemperature,
    turbine.streamHeatCapacity,
    heatExchangers,
    temperatures,
  );

  const heatExchangerInputs = heatExchangers.map((heatExchanger, index) => ({
    product_id: 'p_distilled_water',
    quantity: heatExchanger.flow,
    port_ids: ['m_gas_turbine_heat_exchanger_port_1', 'm_gas_turbine_heat_exchanger_port_2'],
    allowZeroQuantity: true,
    product_link_id: `gas_turbine_heat_exchanger_${index + 1}`,
  }));
  const machineOilInput = useMachineOil
    ? [
        {
          product_id: 'p_machine_oil',
          quantity: turbine.machineOilUse,
          port_ids: ['m_gas_turbine_generator_port_1'],
          allowZeroQuantity: true,
        },
      ]
    : [];
  const fuelInputs = stages.flatMap((stage) => {
    if (!getFuelCode(stage.fuelProduct)) return [];
    return [
      {
        product_id: stage.fuelProduct,
        quantity: stage.flow,
        port_ids: [`m_gas_turbine_combustion_chamber_${stage.side}_port_1`],
        allowZeroQuantity: true,
      },
    ];
  });
  const powerOutput = turbine.netPower * 1_000_000;

  return {
    name: `${configurationName} Gas Turbine${turbine.tripped ? ' (Tripped)' : ''}`,
    power_use: -powerOutput,
    powerEffects: [
      {
        power_type: 'HV',
        power_use: -powerOutput,
        label: 'HV Power Production',
      },
    ],
    pollution: turbine.pollution,
    runtime: { turbineTemp: turbine.exhaustTemperature },
    inputs: [...heatExchangerInputs, ...machineOilInput, ...fuelInputs],
    outputs: heatExchangers.map((heatExchanger, index) => ({
      product_id: 'p_distilled_water',
      quantity: heatExchanger.flow,
      port_ids: ['m_gas_turbine_heat_exchanger_port_3', 'm_gas_turbine_heat_exchanger_port_4'],
      temperature: heatExchangerTemperatures[index] ?? heatExchanger.inletTemperature,
      allowZeroQuantity: true,
      product_link_id: `gas_turbine_heat_exchanger_${index + 1}`,
    })),
  };
}

function getMachineCost(machineId: string): number {
  return getMachine(machineId, '1.1')?.cost ?? 0;
}

function getMachineArea(machineId: string): number {
  const size = getMachine(machineId, '1.1')?.size;
  return size ? size.x * size.y : 0;
}

function getMachineCount(settingsValues: Record<string, unknown>): number {
  const counts = getComponentCounts(settingsValues);
  const chamberCount = counts.chamber1Count + counts.chamber2Count;
  const machineOilHandleCount = settingsValues.use_machine_oil === false ? 0 : 2;
  return (
    4 +
    counts.bladeCount +
    counts.mediumCompressorCount +
    counts.airIntake2Count +
    chamberCount * 3 +
    counts.heatExchangerCount * 5 +
    machineOilHandleCount
  );
}

const COMPONENTS: {
  machineId: string;
  count: (settingsValues: Record<string, unknown>) => number;
}[] = [
  { machineId: 'm_gas_turbine_generator', count: () => 1 },
  { machineId: 'm_gas_turbine_exhaust', count: () => 1 },
  { machineId: 'm_gas_turbine_large_compressor', count: () => 1 },
  { machineId: 'm_gas_turbine_air_intake_1', count: () => 1 },
  {
    machineId: 'm_gas_turbine_blades',
    count: (values: Record<string, unknown>) => clampInteger(values.blade_count, 1, 10, 5),
  },
  {
    machineId: 'm_gas_turbine_medium_compressor',
    count: (values: Record<string, unknown>) =>
      clampInteger(values.medium_compressor_count, 1, 8, 5),
  },
  {
    machineId: 'm_gas_turbine_air_intake_2',
    count: (values: Record<string, unknown>) => clampInteger(values.air_intake_2_count, 0, 40, 11),
  },
  {
    machineId: 'm_gas_turbine_combustion_chamber_1',
    count: (values: Record<string, unknown>) => getComponentCounts(values).chamber1Count,
  },
  {
    machineId: 'm_gas_turbine_combustion_chamber_2',
    count: (values: Record<string, unknown>) => getComponentCounts(values).chamber2Count,
  },
  {
    machineId: 'm_gas_turbine_heat_exchanger',
    count: (values: Record<string, unknown>) => getHeatExchangers(values).length,
  },
];

const description = {
  before: 'Based on ',
  linkText: "Milza's Turbine Calc",
  href: 'https://milza1000.github.io/Gas-Turbine-Calculator/',
  after: '.',
};

const r_gas_turbine_01: SpecialRecipe = {
  base: r_gas_turbine_01Base,
  description,
  excludeFromAutocomplete: true,
  potentialInputs: [...FUEL_PRODUCT_IDS, 'p_machine_oil', 'p_distilled_water'],
  potentialOutputs: ['p_distilled_water'],
  settings,
  thermal: {
    inlets: {
      0: { settingKey: 'heat_exchangers', itemFieldKey: 'inlet_temperature' },
      1: { settingKey: 'heat_exchangers', itemFieldKey: 'inlet_temperature' },
      2: { settingKey: 'heat_exchangers', itemFieldKey: 'inlet_temperature' },
      3: { settingKey: 'heat_exchangers', itemFieldKey: 'inlet_temperature' },
    },
  },
  autocompleteOutputTemperatureDependsOnInputs: true,
  linkedFlowStreams: linkedHeatExchangerStreams,
  compute: ({ settings: settingsValues, temperatures }) =>
    computeGasTurbine(settingsValues, temperatures),
  computeMachineCost: (settingsValues) =>
    COMPONENTS.reduce(
      (cost, component) =>
        cost + getMachineCost(component.machineId) * component.count(settingsValues),
      0,
    ),
  computeModelCount: getMachineCount,
  computeMachineSpace: (settingsValues) =>
    COMPONENTS.reduce(
      (area, component) =>
        area + getMachineArea(component.machineId) * component.count(settingsValues),
      0,
    ),
};

export { r_gas_turbine_01 };
