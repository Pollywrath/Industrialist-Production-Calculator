import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const previousStorage = globalThis.localStorage;
const optimizationStorage = new Map([
  [
    'industrialist_optimization_config_v4',
    JSON.stringify({
      version: 4,
      mode: 'autocomplete',
      modes: {
        ratios: {},
        autocomplete: {
          machineCountBasis: 'continuous',
          roundingBiasStrength: 'high',
          metrics: {
            machineCost: { enabled: true, weight: 2, tier: 2 },
            machineSpace: { enabled: true, weight: 1, tier: 1 },
          },
          metricOrder: ['machineCost', 'machineSpace'],
        },
      },
    }),
  ],
]);
globalThis.localStorage = {
  getItem: (key) => optimizationStorage.get(key) ?? null,
  setItem: (key, value) => optimizationStorage.set(key, String(value)),
  removeItem: (key) => optimizationStorage.delete(key),
};

const viteServer = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
const { useOptimizationConfigStore } = await viteServer.ssrLoadModule(
  '/src/stores/useOptimizationConfigStore.ts',
);

after(async () => {
  if (previousStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = previousStorage;
  optimizationStorage.clear();
  await viteServer.close();
});

test('optimization settings migrate v4 preferences and discard fractional bias', () => {
  const state = useOptimizationConfigStore.getState();
  assert.equal(state.version, 5);
  assert.equal(state.mode, 'autocomplete');
  assert.equal(state.machineCountBasis, 'continuous');
  assert.equal(state.metrics.machineCost.enabled, true);
  assert.equal(state.metrics.machineCost.weight, 2);
  assert.deepEqual(state.metricOrder.slice(0, 2), ['machineCost', 'machineSpace']);
  assert.equal(Object.hasOwn(state, 'roundingBiasStrength'), false);

  state.setMode('autocomplete');
  const persisted = JSON.parse(optimizationStorage.get('industrialist_optimization_config_v5'));
  assert.equal(persisted.version, 5);
  assert.equal(Object.hasOwn(persisted.modes.autocomplete, 'roundingBiasStrength'), false);
  assert.equal(optimizationStorage.has('industrialist_optimization_config_v4'), false);
});
