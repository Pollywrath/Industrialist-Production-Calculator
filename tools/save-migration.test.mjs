import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { after, test } from 'node:test';
import { createServer } from 'vite';
import { fixtureIds, fixtureOverrides } from './synthetic-recipes.mjs';

const viteServer = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
const { migrateSaveData, SaveMigrationError } = await viteServer.ssrLoadModule(
  '/src/persistence/saveMigrations.ts',
);
const lookup = await viteServer.ssrLoadModule('/src/data/lookup.ts');
await lookup.initializeDatabase();
const { makeDataOverrideId } = await viteServer.ssrLoadModule('/src/data/gameVersions.ts');
lookup.rebuildActiveDatabase(fixtureOverrides(makeDataOverrideId));
const transformer = await viteServer.ssrLoadModule('/src/persistence/transformer.ts');
const globalSettingsStore = await viteServer.ssrLoadModule('/src/stores/useGlobalSettingsStore.ts');

after(async () => {
  lookup.rebuildActiveDatabase([]);
  await viteServer.close();
});

const recipePorts = new Map([
  ['recipe:source', { inputs: 1, outputs: 2 }],
  ['recipe:target', { inputs: 2, outputs: 1 }],
]);

function resolveRecipePorts(node) {
  return recipePorts.get(node.recipeId);
}

function recipeNode(id, recipeId, extra = {}) {
  return {
    id,
    type: 'recipe',
    recipeId,
    machineCount: 1,
    position: { x: 10, y: 20 },
    settings: {},
    ...extra,
  };
}

function version2Save() {
  return {
    version: 2,
    nodes: [recipeNode('source-node', 'recipe:source'), recipeNode('target-node', 'recipe:target')],
    edges: [
      {
        id: 'edge-1',
        source: 'source-node',
        sourceIndex: 1,
        target: 'target-node',
        targetIndex: 0,
        controlPoints: [{ x: 14, y: 15 }],
      },
    ],
    globalSettings: {
      global_pollution: 12,
      difficulty: 'sandbox',
      unlockedResearchIds: ['research-a'],
      oreNodesEnabled: false,
      showVariantLimited: true,
    },
  };
}

function version3Save() {
  return {
    version: 3,
    nodes: [
      recipeNode('source-node', 'recipe:source', {
        machineCountConstraint: { kind: 'capped', value: 3 },
        inputOrder: [0],
        outputOrder: [1, 0],
        settings: { customSetting: 'retained' },
        groupId: 'group-node',
      }),
      recipeNode('target-node', 'recipe:target'),
      {
        id: 'group-node',
        type: 'group',
        label: 'Group A',
        collapsed: false,
        inputProxyHandleIds: ['source-node-input-0'],
        outputProxyHandleIds: ['source-node-output-1'],
        position: { x: 0, y: 0 },
      },
    ],
    edges: [
      {
        id: 'edge-1',
        source: 'source-node',
        sourceIndex: 1,
        target: 'target-node',
        targetIndex: 0,
        orthogonalTurns: [{ x: 21, y: 22 }],
        hidden: true,
      },
    ],
    globalSettings: {
      global_pollution: 12,
      difficulty: 'sandbox',
      unlockedResearchIds: ['research-a'],
      oreNodesEnabled: false,
      showVariantLimited: true,
    },
    dataOverrides: [{ id: 'product:custom', data: { id: 'custom', name: 'Custom product' } }],
  };
}

function version4Save() {
  const save = version3Save();
  save.version = 4;
  save.globalSettings.current_month = 'October';
  return save;
}

function emptySaveWithSettings(settings) {
  const save = version3Save();
  save.nodes = [];
  save.edges = [];
  save.globalSettings = { ...save.globalSettings, ...settings };
  return save;
}

function researchPrerequisiteClosure(researchId) {
  const researchesById = new Map(
    lookup.getAllResearches().map((research) => [research.id, research]),
  );
  const unlocked = new Set();
  const visit = (id) => {
    if (unlocked.has(id)) return;
    const research = researchesById.get(id);
    assert.ok(research, `expected research ${id} to exist`);
    unlocked.add(id);
    for (const prerequisite of research.prerequisites) {
      if (prerequisite.startsWith('s_')) visit(prerequisite);
    }
  };
  visit(researchId);
  return [...unlocked];
}

test('migrates the supported v2 format through v3 and v4 to v5 with its documented month default', () => {
  const migrated = migrateSaveData(version2Save(), 5, resolveRecipePorts);

  assert.equal(migrated.version, 5);
  assert.equal(migrated.globalSettings?.current_month, 'January');
  assert.deepEqual(migrated.edges[0].controlPoints, [{ x: 14, y: 15 }]);
  assert.equal(migrated.nodes.length, 2);
});

test('migrates v3 saves without a month to v5 with a January default', () => {
  const source = version3Save();
  const original = JSON.stringify(source);
  const migrated = migrateSaveData(source, 5, resolveRecipePorts);

  assert.equal(migrated.version, 5);
  assert.equal(migrated.globalSettings?.current_month, 'January');
  assert.equal(JSON.stringify(source), original);
});

test('preserves a valid month on v3 saves written by the previous app format', () => {
  const save = version3Save();
  save.globalSettings.current_month = 'October';

  const migrated = migrateSaveData(save, 5, resolveRecipePorts);

  assert.equal(migrated.globalSettings?.current_month, 'October');
});

test('migrates historical v4 saves into the current v5 format without losing graph or settings data', () => {
  const migrated = migrateSaveData(version4Save(), 5, resolveRecipePorts);
  const reloaded = migrateSaveData(JSON.parse(JSON.stringify(migrated)), 5, resolveRecipePorts);

  assert.deepEqual(reloaded, migrated);
  assert.equal(reloaded.nodes[0].settings?.customSetting, 'retained');
  assert.deepEqual(reloaded.nodes[0].outputOrder, [1, 0]);
  assert.equal(reloaded.edges[0].hidden, true);
  assert.equal(reloaded.globalSettings?.current_month, 'October');
  assert.equal(reloaded.dataOverrides?.[0].data.name, 'Custom product');
});

test('requires the game month in v4 saves', () => {
  const save = version4Save();
  delete save.globalSettings.current_month;

  assert.throws(
    () => migrateSaveData(save, 5, resolveRecipePorts),
    /globalSettings\.current_month must be a valid game month/,
  );

  const missingSettings = version4Save();
  delete missingSettings.globalSettings;
  assert.throws(
    () => migrateSaveData(missingSettings, 5, resolveRecipePorts),
    /globalSettings must include a valid game month/,
  );
});

test('rejects future versions before invoking recipe normalization and leaves the saved record unchanged', () => {
  const record = { id: 'future-save', name: 'Future', data: { ...version4Save(), version: 6 } };
  const original = JSON.stringify(record);
  let resolverCalled = false;

  assert.throws(
    () =>
      migrateSaveData(record.data, 5, () => {
        resolverCalled = true;
        return undefined;
      }),
    (error) =>
      error instanceof SaveMigrationError && /newer than this app supports/.test(error.message),
  );
  assert.equal(resolverCalled, false);
  assert.equal(JSON.stringify(record), original);
});

test('rejects unversioned and unsupported historical formats instead of assuming they are current', () => {
  assert.throws(
    () => migrateSaveData({ ...version2Save(), version: undefined }, 5, resolveRecipePorts),
    SaveMigrationError,
  );
  assert.throws(
    () => migrateSaveData({ ...version2Save(), version: 1 }, 5, resolveRecipePorts),
    /no explicit migration exists/,
  );
});

test('rejects unknown recipes without replacing their IDs', () => {
  const save = version2Save();
  save.nodes[0].recipeId = 'recipe:missing';
  const original = JSON.stringify(save);

  assert.throws(
    () => migrateSaveData(save, 5, resolveRecipePorts),
    /unknown recipe "recipe:missing"/,
  );
  assert.equal(save.nodes[0].recipeId, 'recipe:missing');
  assert.equal(JSON.stringify(save), original);
});

test('validates custom recipe ports from overrides only when those overrides are selected for loading', () => {
  const save = version2Save();
  save.nodes[0].recipeId = 'r_custom_recipe';
  const overrides = [
    {
      id: 'recipe:1.0:r_custom_recipe',
      data: { id: 'r_custom_recipe', inputs: [{}], outputs: [{}, {}] },
    },
  ];
  save.dataOverrides = overrides;
  const resolveWithOverrides = (node, _globalSettings, selectedOverrides) => {
    if (node.recipeId === 'r_custom_recipe') {
      const override = selectedOverrides?.find(
        (entry) => entry.id === 'recipe:1.0:r_custom_recipe',
      );
      if (!override) return undefined;
      return {
        inputs: override.data.inputs.length,
        outputs: override.data.outputs.length,
      };
    }
    return resolveRecipePorts(node);
  };

  assert.throws(() => migrateSaveData(save, 5, resolveWithOverrides), /unknown recipe/);
  const migrated = migrateSaveData(save, 5, resolveWithOverrides, overrides);
  assert.equal(migrated.nodes[0].recipeId, 'r_custom_recipe');
});

test('rejects edges with missing nodes or ports instead of dropping them', () => {
  const missingNode = version2Save();
  missingNode.edges[0].target = 'deleted-node';
  assert.throws(
    () => migrateSaveData(missingNode, 5, resolveRecipePorts),
    /references missing recipe node/,
  );

  const missingPort = version2Save();
  missingPort.edges[0].sourceIndex = 2;
  assert.throws(() => migrateSaveData(missingPort, 5, resolveRecipePorts), /missing output port/);
});

test('rejects malformed nodes, settings, group references, and proxy handles instead of fabricating defaults', () => {
  const missingPosition = version2Save();
  delete missingPosition.nodes[0].position;
  assert.throws(() => migrateSaveData(missingPosition, 5, resolveRecipePorts), /must be an object/);

  const malformedSettings = version2Save();
  malformedSettings.nodes[0].settings = [];
  assert.throws(
    () => migrateSaveData(malformedSettings, 5, resolveRecipePorts),
    /must be an object/,
  );

  const missingGroup = version3Save();
  missingGroup.nodes[0].groupId = 'deleted-group';
  assert.throws(
    () => migrateSaveData(missingGroup, 5, resolveRecipePorts),
    /references missing group/,
  );

  const malformedProxy = version3Save();
  malformedProxy.nodes[2].inputProxyHandleIds = ['missing-node-input-0'];
  assert.throws(
    () => migrateSaveData(malformedProxy, 5, resolveRecipePorts),
    /references missing recipe port/,
  );
});

test('rejects malformed override entries rather than dropping them', () => {
  const save = version4Save();
  save.dataOverrides.push({ id: 'broken:entry', data: null });

  assert.throws(() => migrateSaveData(save, 5, resolveRecipePorts), /must be an object/);
});

test('serializes and deserializes a real canvas without losing nodes, edges, or settings', () => {
  const sourceRecipe = lookup.getRecipe(fixtureIds.source);
  const targetRecipe = lookup.getRecipe(fixtureIds.process);
  assert.ok(sourceRecipe);
  assert.ok(targetRecipe);

  const nodes = [
    {
      id: 'roundtrip-source',
      type: 'recipe',
      position: { x: 10, y: 20 },
      data: { recipeId: sourceRecipe.id, machineCount: 2, settings: { custom: 'kept' } },
    },
    {
      id: 'roundtrip-target',
      type: 'recipe',
      position: { x: 40, y: 50 },
      data: { recipeId: targetRecipe.id, machineCount: 1, settings: {} },
    },
  ];
  const edges = [
    {
      id: 'roundtrip-edge',
      source: 'roundtrip-source',
      sourceHandle: 'roundtrip-source-output-0',
      target: 'roundtrip-target',
      targetHandle: 'roundtrip-target-input-0',
      data: { controlPoints: [{ x: 15, y: 25 }] },
      hidden: true,
    },
  ];

  const serialized = transformer.serializeCanvas(nodes, edges);
  const restored = transformer.deserializeCanvas(serialized);
  const serializedAgain = transformer.serializeCanvas(restored.nodes, restored.edges);

  assert.equal(restored.nodes.length, 2);
  assert.equal(restored.edges.length, 1);
  assert.equal(restored.nodes[0].data.settings.custom, 'kept');
  assert.deepEqual(serializedAgain, serialized);
});

test('sandbox saves omit research IDs and restore every active research as unlocked', () => {
  const store = globalSettingsStore.useGlobalSettingsStore;
  const settingsBefore = structuredClone(store.getState().settings);
  const activeResearchIds = lookup.getAllResearches().map((research) => research.id);

  try {
    for (const difficulty of ['sandbox', 'sandbox_plus']) {
      store.setState({
        settings: { ...settingsBefore, difficulty, unlockedResearchIds: ['edited-research-id'] },
      });
      const saved = transformer.serializeCanvas([], []);

      assert.equal(Object.hasOwn(saved.globalSettings ?? {}, 'unlockedResearchIds'), false);
      transformer.applySaveSettings({
        ...saved.globalSettings,
        unlockedResearchIds: ['edited-research-id'],
      });
      assert.deepEqual(store.getState().settings.unlockedResearchIds, activeResearchIds);
    }

    const progressionResearch = lookup
      .getAllResearches()
      .find((research) => research.prerequisites.length > 0);
    assert.ok(progressionResearch);
    const progressionIds = researchPrerequisiteClosure(progressionResearch.id);
    store.setState({
      settings: { ...settingsBefore, difficulty: 'normal', unlockedResearchIds: progressionIds },
    });
    const progressionSave = transformer.serializeCanvas([], []);
    assert.deepEqual(progressionSave.globalSettings?.unlockedResearchIds, progressionIds);
    transformer.applySaveSettings(progressionSave.globalSettings);
    assert.deepEqual(store.getState().settings.unlockedResearchIds, progressionIds);
  } finally {
    store.setState({ settings: settingsBefore });
  }
});

test('rejects unsupported game modes before the save can reach application state', () => {
  assert.throws(
    () =>
      transformer.deserializeCanvas(
        emptySaveWithSettings({ difficulty: 'Sandbox', unlockedResearchIds: [] }),
      ),
    /globalSettings\.difficulty must be a supported game mode/,
  );
});

test('validates progression unlock IDs and requires their complete prerequisite chain', () => {
  const research = lookup.getAllResearches().find((entry) => entry.prerequisites.length > 0);
  assert.ok(research);

  assert.throws(
    () =>
      transformer.deserializeCanvas(
        emptySaveWithSettings({
          difficulty: 'normal',
          unlockedResearchIds: ['edited-research-id'],
        }),
      ),
    /references unknown research "edited-research-id"/,
  );

  assert.throws(
    () =>
      transformer.deserializeCanvas(
        emptySaveWithSettings({
          difficulty: 'normal',
          unlockedResearchIds: [research.id],
        }),
      ),
    /is unlocked while prerequisite .* is locked/,
  );

  const validSave = emptySaveWithSettings({
    difficulty: 'normal',
    unlockedResearchIds: researchPrerequisiteClosure(research.id),
  });
  assert.deepEqual(transformer.deserializeCanvas(validSave).globalSettings, {
    ...validSave.globalSettings,
    gameVersion: '1.0',
    current_month: 'January',
  });
});

test('does not treat in-game action requirements as research IDs', () => {
  const researchWithActionRequirement = lookup
    .getAllResearches()
    .find((entry) => entry.prerequisites.some((prerequisite) => !prerequisite.startsWith('s_')));
  assert.ok(researchWithActionRequirement);

  const save = emptySaveWithSettings({
    difficulty: 'normal',
    unlockedResearchIds: researchPrerequisiteClosure(researchWithActionRequirement.id),
  });
  assert.doesNotThrow(() => transformer.deserializeCanvas(save));
});

test('rejects research that is unavailable in the saved game mode', () => {
  for (const [difficulty, researchId] of [
    ['hard', 's_energy_hand_crank'],
    ['impossible', 's_production_advanced_copper_extraction'],
    ['impossible2', 's_production_advanced_coal_extraction'],
  ]) {
    const save = emptySaveWithSettings({
      difficulty,
      unlockedResearchIds: [researchId],
    });
    assert.throws(
      () => transformer.deserializeCanvas(save),
      new RegExp(`research "${researchId}" that is unavailable in ${difficulty} mode`),
    );
  }
});

test('sandbox imports ignore redundant research IDs', () => {
  const save = emptySaveWithSettings({
    difficulty: 'sandbox',
    unlockedResearchIds: ['edited-research-id'],
  });
  assert.deepEqual(transformer.deserializeCanvas(save).globalSettings?.unlockedResearchIds, [
    'edited-research-id',
  ]);
});

test('failed deserialization leaves the named record, autosave payload, and global settings untouched', () => {
  const futureData = { ...version4Save(), version: 6 };
  const namedRecord = { id: 'named-save', data: futureData };
  const autosaveRecord = { id: 'tab:autosave', data: futureData };
  const namedBefore = JSON.stringify(namedRecord);
  const autosaveBefore = JSON.stringify(autosaveRecord);
  const settingsBefore = structuredClone(
    globalSettingsStore.useGlobalSettingsStore.getState().settings,
  );

  assert.throws(
    () => transformer.deserializeCanvas(namedRecord.data),
    /newer than this app supports/,
  );
  assert.throws(
    () => transformer.deserializeCanvas(autosaveRecord.data),
    /newer than this app supports/,
  );
  assert.equal(JSON.stringify(namedRecord), namedBefore);
  assert.equal(JSON.stringify(autosaveRecord), autosaveBefore);
  assert.deepEqual(globalSettingsStore.useGlobalSettingsStore.getState().settings, settingsBefore);

  const sourceRecipe = lookup.getRecipe(fixtureIds.source);
  const targetRecipe = lookup.getRecipe(fixtureIds.process);
  assert.ok(sourceRecipe);
  assert.ok(targetRecipe);
  const currentSave = transformer.serializeCanvas(
    [
      {
        id: 'source-node',
        type: 'recipe',
        position: { x: 0, y: 0 },
        data: { recipeId: sourceRecipe.id, machineCount: 1, settings: {} },
      },
      {
        id: 'target-node',
        type: 'recipe',
        position: { x: 0, y: 0 },
        data: { recipeId: targetRecipe.id, machineCount: 1, settings: {} },
      },
    ],
    [
      {
        id: 'edge',
        source: 'source-node',
        sourceHandle: 'source-node-output-0',
        target: 'target-node',
        targetHandle: 'target-node-input-0',
      },
    ],
  );
  const invalidCurrentSave = structuredClone(currentSave);
  invalidCurrentSave.globalSettings.global_pollution = 999;
  invalidCurrentSave.edges[0].sourceIndex = sourceRecipe.outputs.length;

  const restored = transformer.deserializeCanvas(invalidCurrentSave);
  assert.equal(restored.nodes.length, 2);
  assert.deepEqual(restored.edges, []);
  assert.deepEqual(globalSettingsStore.useGlobalSettingsStore.getState().settings, settingsBefore);
});

test('canvas-only loading drops missing handles while retaining unknown recipe nodes', () => {
  const recipe = lookup.getRecipe(fixtureIds.process, '1.0');
  assert.ok(recipe?.inputs.length && recipe.outputs.length);
  const save = transformer.serializeCanvas(
    ['source', 'target'].map((id) => ({
      id,
      type: 'recipe',
      position: { x: 0, y: 0 },
      data: { recipeId: recipe.id, gameVersion: '1.0', machineCount: 1, settings: {} },
    })),
    [],
  );
  const override = {
    id: `recipe:1.0:${recipe.id}`,
    data: { ...recipe, outputs: [...recipe.outputs, { ...recipe.outputs[0] }] },
  };
  save.dataOverrides = [override];
  save.nodes[0].outputOrder = Array.from({ length: recipe.outputs.length + 1 }, (_, i) => i);
  save.edges = [
    { id: 'valid', source: 'source', sourceIndex: 0, target: 'target', targetIndex: 0 },
    {
      id: 'missing',
      source: 'source',
      sourceIndex: recipe.outputs.length,
      target: 'target',
      targetIndex: 0,
    },
  ];

  const canvasOnly = transformer.deserializeCanvas(save);
  assert.deepEqual(
    canvasOnly.edges.map((edge) => edge.id),
    ['valid'],
  );
  assert.equal(canvasOnly.nodes[0].data.outputOrder.length, recipe.outputs.length);
  assert.equal(transformer.deserializeCanvas(save, [override]).edges.length, 2);

  save.nodes[0].recipeId = 'r_unloaded_custom_01';
  const unknown = transformer.deserializeCanvas(save);
  assert.equal(unknown.nodes[0].data.recipeId, 'r_unloaded_custom_01');
  assert.deepEqual(unknown.edges, []);
  assert.deepEqual(unknown.nodes[0].data.outputOrder, []);
});

test('validates incoming special recipe ports before the custom database is loaded', () => {
  const source = lookup.getRecipe(fixtureIds.source, '1.0');
  const target = lookup.getRecipe(fixtureIds.process, '1.0');
  const save = transformer.serializeCanvas(
    [
      {
        id: 'source',
        type: 'recipe',
        position: { x: 0, y: 0 },
        data: { recipeId: source.id, gameVersion: '1.0', machineCount: 1, settings: {} },
      },
      {
        id: 'target',
        type: 'recipe',
        position: { x: 0, y: 0 },
        data: { recipeId: target.id, gameVersion: '1.0', machineCount: 1, settings: {} },
      },
    ],
    [
      {
        id: 'edge',
        source: 'source',
        sourceHandle: 'source-output-0',
        target: 'target',
        targetHandle: 'target-input-0',
      },
    ],
  );
  const id = 'r_test_incoming_special';
  save.nodes[1].recipeId = id;
  const override = {
    id: makeDataOverrideId('special_recipe', id, '1.0'),
    data: { base: { ...target, id }, settings: {} },
  };
  assert.equal(lookup.getRecipe(id, '1.0'), undefined);
  assert.equal(transformer.deserializeCanvas(save).edges.length, 0);
  assert.equal(transformer.deserializeCanvas(save, [override]).edges[0]?.id, 'edge');
  assert.equal(
    transformer.deserializeCanvas(save, [{ ...override, data: { ...target, id, settings: {} } }])
      .edges[0]?.id,
    'edge',
  );
  assert.equal(lookup.getRecipe(id, '1.0'), undefined);
  assert.equal(
    transformer.deserializeCanvas(save, [{ ...override, data: { _tombstone: true } }]).edges.length,
    0,
  );
});
