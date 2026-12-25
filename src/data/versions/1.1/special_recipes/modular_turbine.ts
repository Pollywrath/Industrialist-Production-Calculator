import type { SpecialRecipe } from '../../../../types/specialRecipes';
import { getMachine } from '../../../lookup';

const description =
  'Game updates have changed turbine behavior; measure your turbine in-game and enter its steam flow rate, temperatures, HPT/LPT counts, and HV power production.';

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
      default: 0,
      min: 0,
    },
    input_steam_temperature: {
      type: 'number',
      label: 'Input Steam Temperature (°C)',
      default: 0,
      min: -273.15,
    },
    output_steam_temperature: {
      type: 'number',
      label: 'Output Steam Temperature (°C)',
      default: 0,
      min: -273.15,
    },
    hpt_count: {
      type: 'number',
      label: 'HPT Count',
      default: 0,
      min: 0,
      step: 1,
    },
    lpt_count: {
      type: 'number',
      label: 'LPT Count',
      default: 0,
      min: 0,
      step: 1,
    },
    hv_power_production_mmf: {
      type: 'number',
      label: 'HV Power Production (MMF/s)',
      default: 0,
      min: 0,
    },
  },
  compute: (context) => {
    const settings = context.settings;
    const steamFlow = (settings.steam_flow as number) ?? 0;
    const outputSteamTemperature = (settings.output_steam_temperature as number) ?? 0;
    const powerProduction = ((settings.hv_power_production_mmf as number) ?? 0) * 1_000_000;
    const powerOutput = powerProduction === 0 ? 0 : -powerProduction;
    const recipe = {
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

    return recipe;
  },
  computeMachineCost: (settings) => {
    const hptCount = (settings.hpt_count as number) ?? 0;
    const lptCount = (settings.lpt_count as number) ?? 0;
    const getCost = (id: string) => getMachine(id)?.cost ?? 0;

    return (
      getCost('m_turbine_input') +
      getCost('m_intermediate_pressure_turbine') +
      getCost('m_low_pressure_turbine') * Math.max(1, lptCount) +
      getCost('m_turbine_generator') +
      getCost('m_turbine_output') +
      getCost('m_high_pressure_turbine') * hptCount
    );
  },
  computeModelCount: (settings) => {
    const hptCount = (settings.hpt_count as number) ?? 0;
    const lptCount = (settings.lpt_count as number) ?? 0;
    const inputFlow = (settings.steam_flow as number) ?? 0;
    const inputOutputCount = inputFlow > 12000 ? 6 : 4;

    return hptCount + lptCount + 1 + inputOutputCount + 2;
  },
  computeMachineSpace: (settings) => {
    const hptCount = (settings.hpt_count as number) ?? 0;
    const lptCount = (settings.lpt_count as number) ?? 0;
    const area = (id: string) => {
      const machine = getMachine(id);
      return machine ? machine.size.x * machine.size.y : 0;
    };

    return (
      area('m_turbine_input') +
      area('m_intermediate_pressure_turbine') +
      area('m_low_pressure_turbine') * Math.max(1, lptCount) +
      area('m_turbine_generator') +
      area('m_turbine_output') +
      area('m_high_pressure_turbine') * hptCount
    );
  },
};

export { r_modular_turbine_01 };
