import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import 'fake-indexeddb/auto';
import { createServer } from 'vite';
import {
  fixtureIds,
  fixtureOverrides,
  makeRecipeData,
  makeSpecialRecipe,
} from './synthetic-recipes.mjs';

const viteServer = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
const lookup = await viteServer.ssrLoadModule('/src/data/lookup.ts');
await lookup.initializeDatabase();
const registry = await viteServer.ssrLoadModule('/src/data/registry.ts');
const solverPipeline = await viteServer.ssrLoadModule('/src/solver/solverPipeline.ts');
const idGenerator = await viteServer.ssrLoadModule('/src/utils/idGenerator.ts');
const gameVersions = await viteServer.ssrLoadModule('/src/data/gameVersions.ts');
lookup.rebuildActiveDatabase(fixtureOverrides(gameVersions.makeDataOverrideId));

after(async () => {
  lookup.rebuildActiveDatabase([]);
  await viteServer.close();
});

const syntheticRecipeId = fixtureIds.thermal;
const baseRecipe = makeRecipeData();
const originalSpecialRecipe = makeSpecialRecipe(syntheticRecipeId);
assert.ok(baseRecipe);
assert.ok(originalSpecialRecipe);

function installSyntheticFlowRecipes() {
  registry.setSpecialRecipeOverrides([
    {
      id: gameVersions.makeDataOverrideId(
        'special_recipe',
        syntheticRecipeId,
        gameVersions.DEFAULT_GAME_VERSION,
      ),
      data: {
        ...originalSpecialRecipe,
        settings: {
          role: {
            type: 'select',
            label: 'Role',
            default: 'consumer',
            options: [
              { label: 'Source', value: 'source' },
              { label: 'Consumer', value: 'consumer' },
            ],
          },
          rate: { type: 'number', label: 'Rate', default: 1, min: 0, max: 100 },
        },
        compute: ({ settings }) => {
          if (settings.role === 'source') {
            return {
              ...baseRecipe,
              inputs: [],
              outputs: [
                { product_id: fixtureIds.fluid, quantity: Number(settings.rate), temperature: 18 },
              ],
            };
          }
          return {
            ...baseRecipe,
            inputs: [{ product_id: fixtureIds.fluid, quantity: Number(settings.rate) }],
            outputs: [],
          };
        },
      },
    },
  ]);
}

function recipeNode(id, role, rate) {
  return {
    id,
    type: 'recipe',
    position: { x: 0, y: 0 },
    data: {
      recipeId: syntheticRecipeId,
      gameVersion: gameVersions.DEFAULT_GAME_VERSION,
      machineCount: 1,
      settings: { role, rate },
    },
  };
}

function edge(id, sourceId, targetId) {
  return {
    id,
    source: sourceId,
    sourceHandle: idGenerator.buildHandleId(sourceId, 'output', 0),
    target: targetId,
    targetHandle: idGenerator.buildHandleId(targetId, 'input', 0),
  };
}

function solve(nodes, edges) {
  return solverPipeline.solveFlowPipeline(nodes, edges, {
    gameVersion: gameVersions.DEFAULT_GAME_VERSION,
  });
}

function totalFlow(snapshot, edges) {
  return edges.reduce((sum, connection) => sum + snapshot.edgeFlows[connection.id], 0);
}

test('synthetic shared consumers split a limited source without exceeding its capacity', () => {
  installSyntheticFlowRecipes();
  const nodes = [
    recipeNode('source', 'source', 1.5),
    recipeNode('consumer-a', 'consumer', 1),
    recipeNode('consumer-b', 'consumer', 1),
  ];
  const edges = [
    edge('source-to-a', 'source', 'consumer-a'),
    edge('source-to-b', 'source', 'consumer-b'),
  ];
  const result = solve(nodes, edges);

  assert.equal(totalFlow(result, edges), 1.5);
  assert.equal(
    result.results.get('consumer-a').inputFlows[0].deficit +
      result.results.get('consumer-b').inputFlows[0].deficit,
    0.5,
  );
  assert.equal(result.results.get('source').outputFlows[0].rate, 1.5);
});

test('synthetic constrained networks retain maximum flow when graph order changes', () => {
  installSyntheticFlowRecipes();
  const nodes = [
    recipeNode('flexible-source', 'source', 1),
    recipeNode('constrained-source', 'source', 1),
    recipeNode('first-consumer', 'consumer', 1),
    recipeNode('second-consumer', 'consumer', 1),
  ];
  const edges = [
    edge('flexible-to-first', 'flexible-source', 'first-consumer'),
    edge('flexible-to-second', 'flexible-source', 'second-consumer'),
    edge('constrained-to-first', 'constrained-source', 'first-consumer'),
  ];
  const forward = solve(nodes, edges);
  const reversedEdges = [...edges].reverse();
  const reversed = solve([...nodes].reverse(), reversedEdges);

  assert.equal(totalFlow(forward, edges), 2);
  assert.equal(totalFlow(reversed, reversedEdges), 2);
});
