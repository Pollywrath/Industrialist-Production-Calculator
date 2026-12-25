import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
const precision = await server.ssrLoadModule('/src/utils/precision.ts');
const { distributeFlowAcrossMachines } = await server.ssrLoadModule('/src/utils/linkedFlow.ts');

after(() => server.close());

test('whole-machine rounding respects integer boundaries and positive counts', () => {
  const { ceilMachineCount, getMachineIntegerTolerance } = precision;
  const tolerance = getMachineIntegerTolerance(4);
  assert.equal(ceilMachineCount(4 - tolerance / 2), 4);
  assert.equal(ceilMachineCount(4), 4);
  assert.equal(ceilMachineCount(4 + tolerance / 2), 4);
  assert.equal(ceilMachineCount(4 + tolerance * 2), 5);
  assert.equal(ceilMachineCount(1e-13), 1);
  assert.equal(ceilMachineCount(0), 0);
  assert.equal(ceilMachineCount(Infinity), 0);
});

test('linked flow uses whole-machine rounding and keeps at least one machine', () => {
  assert.deepEqual(distributeFlowAcrossMachines(0, 10), {
    machineCount: 1,
    flowRatePerMachine: 0,
  });
  assert.equal(distributeFlowAcrossMachines(1e-13, 10).machineCount, 1);
  assert.equal(distributeFlowAcrossMachines(40, 10).machineCount, 4);
  assert.equal(distributeFlowAcrossMachines(40 + 1e-12, 10).machineCount, 5);
  assert.equal(distributeFlowAcrossMachines(40, 0).machineCount, 1);
});

test('temperature comparisons retain distinct tolerances', () => {
  const { areNearlyEqual, TEMPERATURE_NUMERIC_TOLERANCE, RECIPE_TEMPERATURE_TOLERANCE } = precision;
  assert.equal(
    areNearlyEqual(20, 20 + TEMPERATURE_NUMERIC_TOLERANCE / 2, TEMPERATURE_NUMERIC_TOLERANCE, 0),
    true,
  );
  assert.equal(
    areNearlyEqual(20, 20 + TEMPERATURE_NUMERIC_TOLERANCE * 2, TEMPERATURE_NUMERIC_TOLERANCE, 0),
    false,
  );
  assert.equal(
    areNearlyEqual(20, 20 + RECIPE_TEMPERATURE_TOLERANCE / 2, RECIPE_TEMPERATURE_TOLERANCE, 0),
    true,
  );
});
