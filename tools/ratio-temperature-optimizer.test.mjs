import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import 'fake-indexeddb/auto';
import { createServer } from 'vite';

const registeredWindowListeners = new Map();
globalThis.window = {
  location: { origin: 'http://localhost' },
  addEventListener(type, listener) {
    registeredWindowListeners.set(type, listener);
  },
};

const localStorageValues = new Map();
globalThis.localStorage = {
  getItem: (key) => localStorageValues.get(key) ?? null,
  setItem: (key, value) => localStorageValues.set(key, String(value)),
  removeItem: (key) => localStorageValues.delete(key),
};

const workerSolveRequests = [];
globalThis.Worker = class RatioOptimizerTestWorker {
  onmessage = null;
  onerror = null;

  postMessage(message) {
    if (message.type === 'warmup') {
      queueMicrotask(() => this.onmessage?.({ data: { type: 'warmup-result', feasible: true } }));
      return;
    }

    workerSolveRequests.push(message);
    queueMicrotask(() =>
      this.onmessage?.({
        data: {
          type: 'solve-result',
          requestId: message.requestId,
          feasible: true,
          machineCounts: {
            'thermal-source': 2,
            'thermal-target': 1,
          },
          connectionFlows: { 'thermal-source-target': 1 },
        },
      }),
    );
  }

  terminate() {}
};

const viteServer = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
const lookup = await viteServer.ssrLoadModule('/src/data/lookup.ts');
await lookup.initializeDatabase();
const registry = await viteServer.ssrLoadModule('/src/data/registry.ts');
const gameVersions = await viteServer.ssrLoadModule('/src/data/gameVersions.ts');
const idGenerator = await viteServer.ssrLoadModule('/src/utils/idGenerator.ts');
const ratioOptimizer = await viteServer.ssrLoadModule('/src/solver/ratioOptimizer.ts');

after(async () => {
  registry.setSpecialRecipeOverrides([]);
  registeredWindowListeners.get('beforeunload')?.();
  await viteServer.close();
});

test('ratio optimization reruns against recipes resolved from optimized counts and flows', async () => {
  const recipeId = 'r_steam_turbine_01';
  const baseRecipe = lookup.getRecipe(recipeId);
  const originalSpecialRecipe = registry.getSpecialRecipe(recipeId);
  assert.ok(baseRecipe);
  assert.ok(originalSpecialRecipe);

  registry.setSpecialRecipeOverrides([
    {
      id: gameVersions.makeDataOverrideId(
        'special_recipe',
        recipeId,
        gameVersions.DEFAULT_GAME_VERSION,
      ),
      data: {
        ...originalSpecialRecipe,
        settings: {
          ...originalSpecialRecipe.settings,
          role: {
            type: 'select',
            label: 'Role',
            default: 'source',
            options: [
              { label: 'Source', value: 'source' },
              { label: 'Target', value: 'target' },
            ],
          },
          input_temperature: {
            type: 'number',
            label: 'Input temperature',
            default: 18,
          },
        },
        inputTemperatureSettings: { 0: 'input_temperature' },
        compute: (settings, _globalSettings, _nodeId, helpers) => {
          const isSource = settings.role === 'source';
          const machineCount = helpers?.machineCount ?? 1;
          return {
            ...baseRecipe,
            inputs: isSource ? [] : [{ product_id: 'p_steam', quantity: 1 }],
            outputs: [
              {
                ...baseRecipe.outputs[0],
                product_id: 'p_steam',
                quantity: isSource ? 1 : 1 + Number(settings.input_temperature) / 1000,
                temperature: isSource
                  ? 200 + machineCount * 2
                  : Number(settings.input_temperature) * 0.5 + 50 + machineCount * 2,
              },
            ],
          };
        },
      },
    },
  ]);

  const nodes = [
    {
      id: 'thermal-source',
      type: 'recipe',
      position: { x: 0, y: 0 },
      data: {
        recipeId,
        gameVersion: gameVersions.DEFAULT_GAME_VERSION,
        machineCount: 1,
        settings: { role: 'source' },
      },
    },
    {
      id: 'thermal-target',
      type: 'recipe',
      position: { x: 100, y: 0 },
      data: {
        recipeId,
        gameVersion: gameVersions.DEFAULT_GAME_VERSION,
        machineCount: 1,
        isTarget: true,
        settings: { role: 'target' },
      },
    },
  ];
  const edges = [
    {
      id: 'thermal-source-target',
      source: 'thermal-source',
      sourceHandle: idGenerator.buildHandleId('thermal-source', 'output', 0),
      target: 'thermal-target',
      targetHandle: idGenerator.buildHandleId('thermal-target', 'input', 0),
    },
  ];

  const result = await ratioOptimizer.solveRatiosWithTemperatureResolution(nodes, edges).promise;

  assert.equal(result.feasible, true, result.error);
  assert.equal(workerSolveRequests.length, 2);
  const firstTarget = workerSolveRequests[0].nodes.find((node) => node.id === 'thermal-target');
  const secondTarget = workerSolveRequests[1].nodes.find((node) => node.id === 'thermal-target');
  assert.ok(firstTarget);
  assert.ok(secondTarget);
  assert.notEqual(firstTarget.outputs[0].quantity, secondTarget.outputs[0].quantity);
  assert.equal(result.temperatureDiagnostics.converged, true);
});
