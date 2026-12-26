import type { ThermalLoopDiagnostic } from '../types/solver';
import { TEMPERATURE_CONVERGENCE_TOLERANCE } from '../utils/precision';

const ANDERSON_DEPTH = 5;
const STALL_LIMIT = 100;
const RUNAWAY_TEMPERATURE = 1e7;

export interface ThermalLoopSolution {
  iterationsRun: number;
  residual: number;
  converged: boolean;
  reason?: ThermalLoopDiagnostic['reason'];
}

function dot(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i];
  return sum;
}

function solveLinear(matrix: number[][], rhs: number[]): number[] | null {
  const size = rhs.length;
  for (let col = 0; col < size; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < size; row += 1) {
      if (Math.abs(matrix[row][col]) > Math.abs(matrix[pivot][col])) pivot = row;
    }
    if (!(Math.abs(matrix[pivot][col]) > 0)) return null;
    [matrix[col], matrix[pivot]] = [matrix[pivot], matrix[col]];
    [rhs[col], rhs[pivot]] = [rhs[pivot], rhs[col]];
    for (let row = col + 1; row < size; row += 1) {
      const factor = matrix[row][col] / matrix[col][col];
      for (let k = col; k < size; k += 1) matrix[row][k] -= factor * matrix[col][k];
      rhs[row] -= factor * rhs[col];
    }
  }
  const result = new Array<number>(size).fill(0);
  for (let row = size - 1; row >= 0; row -= 1) {
    let value = rhs[row];
    for (let k = row + 1; k < size; k += 1) value -= matrix[row][k] * result[k];
    result[row] = value / matrix[row][row];
  }
  return result;
}

function extrapolate(outputs: number[][], residuals: number[][]): number[] | null {
  const last = outputs.length - 1;
  if (last < 1) return null;
  const deltaF: number[][] = [];
  const deltaG: number[][] = [];
  for (let i = 0; i < last; i += 1) {
    deltaF.push(residuals[i + 1].map((value, j) => value - residuals[i][j]));
    deltaG.push(outputs[i + 1].map((value, j) => value - outputs[i][j]));
  }
  const normal = deltaF.map((a) => deltaF.map((b) => dot(a, b)));
  const scale = Math.max(...normal.map((row, i) => row[i]));
  for (let i = 0; i < normal.length; i += 1) normal[i][i] += scale * 1e-12;
  const gamma = solveLinear(
    normal,
    deltaF.map((column) => dot(column, residuals[last])),
  );
  if (!gamma) return null;
  const next = outputs[last].map(
    (value, j) => value - gamma.reduce((sum, weight, i) => sum + weight * deltaG[i][j], 0),
  );
  return next.every((value) => Math.abs(value) < RUNAWAY_TEMPERATURE) ? next : null;
}

export function solveThermalLoop(
  initial: number[],
  sweep: (temperatures: number[]) => number[] | null,
  maxIterations: number,
): ThermalLoopSolution {
  let current = initial;
  let outputs: number[][] = [];
  let residuals: number[][] = [];
  let previousResidual = Number.POSITIVE_INFINITY;
  let bestResidual = Number.POSITIVE_INFINITY;
  let stalled = 0;
  let residual = Number.POSITIVE_INFINITY;

  for (let iteration = 1; iteration <= maxIterations; iteration += 1) {
    const next = sweep(current);
    if (!next || next.some((value) => !Number.isFinite(value))) {
      return {
        iterationsRun: iteration,
        residual: Infinity,
        converged: false,
        reason: 'non-finite',
      };
    }
    if (next.length !== current.length) {
      current = next;
      outputs = [];
      residuals = [];
      continue;
    }

    const delta = next.map((value, i) => value - current[i]);
    residual = delta.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
    if (residual <= TEMPERATURE_CONVERGENCE_TOLERANCE) {
      return { iterationsRun: iteration, residual, converged: true };
    }

    const lastDelta = residuals[residuals.length - 1];
    const alternating = lastDelta !== undefined && dot(delta, lastDelta) < 0;
    const shrinking = residual < previousResidual;
    const runaway = lastDelta !== undefined && !shrinking && !alternating;

    if (residual < bestResidual * 0.99) {
      bestResidual = residual;
      stalled = 0;
    } else {
      stalled += 1;
    }
    if (stalled >= STALL_LIMIT || next.some((value) => Math.abs(value) >= RUNAWAY_TEMPERATURE)) {
      return {
        iterationsRun: iteration,
        residual,
        converged: false,
        reason: runaway ? 'diverging' : 'oscillation',
      };
    }

    outputs.push(next);
    residuals.push(delta);
    if (outputs.length > ANDERSON_DEPTH + 1) {
      outputs.shift();
      residuals.shift();
    }

    const accelerated = shrinking || alternating ? extrapolate(outputs, residuals) : null;
    current = accelerated ?? next;
    previousResidual = residual;
  }

  return { iterationsRun: maxIterations, residual, converged: false, reason: 'iteration-limit' };
}
