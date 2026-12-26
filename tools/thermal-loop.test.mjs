import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
const { solveThermalLoop } = await vite.ssrLoadModule('/src/solver/thermalLoopSolver.ts');
after(() => vite.close());

test('a slowly contracting loop converges in a few sweeps', () => {
  let temperature = 0;
  const solution = solveThermalLoop(
    [300],
    ([value]) => [(temperature = 18 + 0.99 * (value - 18))],
    600,
  );
  assert.equal(solution.converged, true);
  assert.ok(solution.iterationsRun <= 5);
  assert.ok(Math.abs(temperature - 18) < 1e-6);
});

test('a runaway loop is reported instead of extrapolated', () => {
  const solution = solveThermalLoop([18], ([value]) => [1.2 * value + 10], 600);
  assert.equal(solution.converged, false);
  assert.equal(solution.reason, 'diverging');
  assert.ok(solution.iterationsRun < 110);
});

test('a very slowly contracting loop is not classified as diverging', () => {
  let temperature = 0;
  const solution = solveThermalLoop(
    [0],
    ([value]) => [(temperature = 0.9999995 * value + 0.05)],
    600,
  );
  assert.equal(solution.converged, true);
  assert.ok(Math.abs(temperature - 100000) < 0.01);
});

test('non-finite sweep values are reported immediately', () => {
  const solution = solveThermalLoop([0], () => [NaN], 600);
  assert.equal(solution.reason, 'non-finite');
  assert.equal(solution.iterationsRun, 1);
});

test('a ramp that saturates at a cap still converges', () => {
  const solution = solveThermalLoop([20], ([value]) => [Math.min(350, value + 50)], 600);
  assert.equal(solution.converged, true);
});
