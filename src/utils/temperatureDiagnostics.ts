import type { ThermalLoopDiagnostic, TemperatureInputLimitViolation } from '../types/solver';
import { formatTemperature } from './unitFormatting';

export function formatTemperatureInputLimitViolation(
  input: TemperatureInputLimitViolation,
): string {
  const bound =
    input.max !== undefined && input.temperature > input.max
      ? `above configured maximum ${formatTemperature(input.max)}`
      : input.min !== undefined
        ? `below configured minimum ${formatTemperature(input.min)}`
        : 'outside configured limits';
  return `${input.nodeId} input ${input.inputIndex + 1} is ${formatTemperature(input.temperature)} (${bound})`;
}

export function formatThermalLoopDiagnostic(loop: ThermalLoopDiagnostic): string {
  return `thermal loop [${loop.nodeIds.join(', ')}] ${loop.reason ?? 'did not converge'} (residual ${loop.residual})`;
}
