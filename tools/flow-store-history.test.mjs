import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import 'fake-indexeddb/auto';
import { createServer } from 'vite';
import { fixtureIds, fixtureOverrides } from './synthetic-recipes.mjs';

const viteServer = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
const lookup = await viteServer.ssrLoadModule('/src/data/lookup.ts');
await lookup.initializeDatabase();
const { makeDataOverrideId } = await viteServer.ssrLoadModule('/src/data/gameVersions.ts');
lookup.rebuildActiveDatabase(fixtureOverrides(makeDataOverrideId));
const { useFlowStore } = await viteServer.ssrLoadModule('/src/stores/useFlowStore.ts');
const { useGlobalSettingsStore } = await viteServer.ssrLoadModule(
  '/src/stores/useGlobalSettingsStore.ts',
);
const versionManifest = await viteServer.ssrLoadModule('/src/data/versionManifest.ts');
const idGenerator = await viteServer.ssrLoadModule('/src/utils/idGenerator.ts');
const initialGlobalSettings = structuredClone(useGlobalSettingsStore.getState().settings);

after(async () => {
  lookup.rebuildActiveDatabase([]);
  await viteServer.close();
});

beforeEach(() => {
  useGlobalSettingsStore.setState({ settings: structuredClone(initialGlobalSettings) });
  useFlowStore.getState().setNodesAndEdges([], [], {
    recordHistory: false,
    resetHistory: true,
  });
});

test('world settings are undoable and redoable without a graph change', () => {
  const beforeSettings = structuredClone(useGlobalSettingsStore.getState().settings);
  useFlowStore.getState().runTransaction(() => {
    useGlobalSettingsStore.getState().setGlobalPollution(beforeSettings.global_pollution + 5);
  });

  const entry = useFlowStore.getState().historyPast.at(-1);
  assert.equal(entry.kind, 'transaction');
  assert.equal(entry.graph, null);
  assert.equal(
    useGlobalSettingsStore.getState().settings.global_pollution,
    beforeSettings.global_pollution + 5,
  );

  useFlowStore.getState().undo();
  assert.deepEqual(useGlobalSettingsStore.getState().settings, beforeSettings);
  useFlowStore.getState().redo();
  assert.equal(
    useGlobalSettingsStore.getState().settings.global_pollution,
    beforeSettings.global_pollution + 5,
  );
});

test('versioned difficulty rules force ore nodes and Sandbox+ machine visibility', () => {
  const settingsStore = useGlobalSettingsStore.getState();
  settingsStore.setDifficulty('impossible2');
  assert.equal(useGlobalSettingsStore.getState().settings.oreNodesEnabled, true);
  useGlobalSettingsStore.getState().setOreNodesEnabled(false);
  assert.equal(useGlobalSettingsStore.getState().settings.oreNodesEnabled, true);

  useGlobalSettingsStore.getState().setDifficulty('sandbox_plus');
  const sandboxPlus = useGlobalSettingsStore.getState().settings;
  assert.equal(sandboxPlus.oreNodesEnabled, false);
  assert.equal(sandboxPlus.showVariantLimited, false);
  const sandboxPlusRules = versionManifest.getDifficultyRulesForVersion(
    sandboxPlus.gameVersion,
    sandboxPlus.difficulty,
  );
  assert.equal(sandboxPlusRules.research.unlockAllResearch, true);
  assert.equal(sandboxPlusRules.machineAccess.allMachinesAvailable, true);
  assert.equal(sandboxPlusRules.machineAccess.forceVariantsAndLimited, true);
});

test('save load graph and settings undo and redo as one history entry', () => {
  useFlowStore
    .getState()
    .setNodesAndEdges([recipeNode('loaded-node', fixtureIds.source, undefined, 40)], [], {
      recordHistory: false,
      resetHistory: true,
    });
  const beforeFlow = useFlowStore.getState();
  const beforeNodes = structuredClone(beforeFlow.nodes);
  const beforeEdges = structuredClone(beforeFlow.edges);
  const beforeSettings = structuredClone(useGlobalSettingsStore.getState().settings);
  const loadedNodes = beforeNodes.map((node) =>
    node.id === 'source' ? { ...node, position: { x: 900, y: 40 } } : node,
  );
  const loadedEdges = [];
  const loadedSettings = {
    ...beforeSettings,
    difficulty: 'hard',
    global_pollution: beforeSettings.global_pollution + 12,
  };

  useFlowStore.getState().runTransaction(() => {
    useGlobalSettingsStore.getState().importSettings(loadedSettings);
    useFlowStore.getState().setNodesAndEdges(loadedNodes, loadedEdges);
  });

  assert.equal(useFlowStore.getState().historyPast.length, 1);
  const entry = useFlowStore.getState().historyPast[0];
  assert.equal(entry.kind, 'transaction');
  assert.ok(entry.graph);
  assert.deepEqual(useFlowStore.getState().nodes, loadedNodes);
  assert.deepEqual(useFlowStore.getState().edges, loadedEdges);
  assert.equal(useGlobalSettingsStore.getState().settings.difficulty, 'hard');

  useFlowStore.getState().undo();
  assert.deepEqual(useFlowStore.getState().nodes, beforeNodes);
  assert.deepEqual(useFlowStore.getState().edges, beforeEdges);
  assert.deepEqual(useGlobalSettingsStore.getState().settings, beforeSettings);

  useFlowStore.getState().redo();
  assert.deepEqual(useFlowStore.getState().nodes, loadedNodes);
  assert.deepEqual(useFlowStore.getState().edges, loadedEdges);
  assert.deepEqual(useGlobalSettingsStore.getState().settings, loadedSettings);
});

test('research unlock changes batch until a settings transaction ends', () => {
  const beforeSettings = structuredClone(useGlobalSettingsStore.getState().settings);
  const firstResearchId = 's_production_production';
  const secondResearchId = 's_energy_energy';
  const flowStore = useFlowStore.getState();

  flowStore.beginTransaction();
  useGlobalSettingsStore.getState().setUnlockedResearchIds([firstResearchId]);
  useGlobalSettingsStore.getState().setUnlockedResearchIds([firstResearchId, secondResearchId]);
  useFlowStore.getState().endTransaction();

  assert.equal(useFlowStore.getState().historyPast.length, 1);
  assert.equal(useFlowStore.getState().historyPast[0].kind, 'transaction');
  assert.deepEqual(useGlobalSettingsStore.getState().settings.unlockedResearchIds, [
    firstResearchId,
    secondResearchId,
  ]);

  useFlowStore.getState().undo();
  assert.deepEqual(useGlobalSettingsStore.getState().settings, beforeSettings);
  useFlowStore.getState().redo();
  assert.deepEqual(useGlobalSettingsStore.getState().settings.unlockedResearchIds, [
    firstResearchId,
    secondResearchId,
  ]);
});

function groupNode(collapsed = false) {
  return {
    id: 'group-1',
    type: 'group',
    position: { x: 0, y: 0 },
    data: {
      label: 'Group',
      collapsed,
      handlesReady: false,
      inputProxyHandleIds: [],
      outputProxyHandleIds: [],
    },
  };
}

function recipeNode(id, recipeId, groupId, x) {
  return {
    id,
    type: 'recipe',
    position: { x, y: 40 },
    data: { recipeId, machineCount: 1, settings: {}, ...(groupId ? { groupId } : {}) },
  };
}

function edge(id, source, target, data = {}) {
  return {
    id,
    source,
    sourceHandle: idGenerator.buildHandleId(source, 'output', 0),
    target,
    targetHandle: idGenerator.buildHandleId(target, 'input', 0),
    data,
  };
}

function graph({ collapsed = false } = {}) {
  const nodes = [
    groupNode(),
    recipeNode('source', fixtureIds.source, 'group-1', 40),
    recipeNode('internal-target', fixtureIds.process, 'group-1', 280),
    recipeNode('outside-target', fixtureIds.process, undefined, 620),
  ];
  const routes = {
    controlPoints: [{ x: 100, y: 120 }],
    orthogonalTurns: [{ x: 140, y: 180 }],
    routeLabel: 'preserve this metadata',
    custom: { owner: 'user' },
  };
  const edges = [
    edge('internal-edge', 'source', 'internal-target', structuredClone(routes)),
    edge('boundary-edge', 'source', 'outside-target', structuredClone(routes)),
    edge('self-loop', 'source', 'source', structuredClone(routes)),
  ];
  useFlowStore.getState().setNodesAndEdges(nodes, edges, {
    recordHistory: false,
    resetHistory: true,
  });
  if (collapsed) {
    useFlowStore.getState().collapseGroup('group-1');
    useFlowStore
      .getState()
      .updateGroupNodeData('group-1', { handlesReady: true }, { recordHistory: false });
    useFlowStore.getState().clearHistory();
  }
}

function edgeById(id) {
  const edge = useFlowStore.getState().edges.find((candidate) => candidate.id === id);
  assert.ok(edge, `expected edge ${id}`);
  return edge;
}

test('connection actions reject invalid endpoints before graph, version, or history changes', () => {
  graph();
  const before = useFlowStore.getState();
  const edgeCount = before.edges.length;
  const historyCount = before.historyPast.length;
  const graphVersion = before.graphVersion;
  const sourceHandle = idGenerator.buildHandleId('source', 'output', 999);
  const targetHandle = idGenerator.buildHandleId('outside-target', 'input', 0);

  before.onConnect({
    source: 'source',
    sourceHandle,
    target: 'outside-target',
    targetHandle,
  });

  const after = useFlowStore.getState();
  assert.equal(after.edges.length, edgeCount);
  assert.equal(after.historyPast.length, historyCount);
  assert.equal(after.graphVersion, graphVersion);
});

test('app connection actions accept a compatible boundary proxy and preserve real identities', () => {
  graph({ collapsed: true });
  const store = useFlowStore.getState();
  const group = store.nodesMap.get('group-1');
  assert.ok(group?.type === 'group');
  const sourcePort = group.data.outputProxyHandleIds[0];
  assert.ok(sourcePort);
  const targetPort = idGenerator.buildHandleId('outside-target', 'input', 0);
  store.setEdges(
    store.edges.filter((candidate) => candidate.id !== 'boundary-edge'),
    {
      recordHistory: false,
      resetHistory: true,
    },
  );
  useFlowStore.getState().onConnect({
    source: group.id,
    sourceHandle: sourcePort,
    target: 'outside-target',
    targetHandle: targetPort,
  });

  const after = useFlowStore.getState();
  const created = after.edges.find(
    (candidate) =>
      !candidate.id.startsWith('proxy-') &&
      candidate.source === 'source' &&
      candidate.sourceHandle === idGenerator.buildHandleId('source', 'output', 0) &&
      candidate.target === 'outside-target' &&
      candidate.targetHandle === targetPort,
  );
  assert.ok(created);
  assert.ok(after.edges.some((candidate) => candidate.id === `proxy-${created.id}`));
  assert.equal(after.historyPast.length, 1);
});

test('reconnect rejection leaves the real edge, proxy, route, and history unchanged', () => {
  graph({ collapsed: true });
  const before = useFlowStore.getState();
  const edgeBefore = structuredClone(edgeById('boundary-edge'));
  const historyBefore = before.historyPast;
  const graphVersion = before.graphVersion;
  const result = before.reconnectEdgeEndpoint(
    'boundary-edge',
    'target',
    'outside-target',
    idGenerator.buildHandleId('outside-target', 'input', 999),
  );

  assert.equal(result.status, 'invalid');
  assert.deepEqual(edgeById('boundary-edge'), edgeBefore);
  assert.equal(useFlowStore.getState().historyPast, historyBefore);
  assert.equal(useFlowStore.getState().graphVersion, graphVersion);
});

test('valid reconnect preserves edge data and commits one app history entry', () => {
  graph({ collapsed: true });
  const store = useFlowStore.getState();
  store.setEdges(
    store.edges.filter((candidate) => candidate.id !== 'boundary-edge'),
    {
      recordHistory: false,
      resetHistory: true,
    },
  );
  const before = structuredClone(edgeById('internal-edge'));
  const beforeVersion = useFlowStore.getState().graphVersion;

  const result = useFlowStore
    .getState()
    .reconnectEdgeEndpoint(
      'internal-edge',
      'target',
      'outside-target',
      idGenerator.buildHandleId('outside-target', 'input', 0),
    );

  assert.equal(result.status, 'reconnected');
  const after = edgeById('internal-edge');
  assert.equal(after.source, before.source);
  assert.equal(after.sourceHandle, before.sourceHandle);
  assert.equal(after.target, 'outside-target');
  assert.equal(after.targetHandle, idGenerator.buildHandleId('outside-target', 'input', 0));
  assert.deepEqual(after.data, before.data);
  assert.ok(
    useFlowStore.getState().edges.some((candidate) => candidate.id === 'proxy-internal-edge'),
  );
  assert.equal(useFlowStore.getState().graphVersion, beforeVersion + 1);
  assert.equal(useFlowStore.getState().historyPast.length, 1);
});

test('route edits preserve edge metadata without changing calculation versions', () => {
  graph({ collapsed: true });
  const before = useFlowStore.getState();
  const edgeBefore = structuredClone(edgeById('boundary-edge'));
  const proxyBefore = structuredClone(edgeById('proxy-boundary-edge'));
  const historyCountBefore = before.historyPast.length;
  const versionBefore = before.graphVersion;
  const solutionVersionBefore = before.solutionVersion;
  const routePoints = [
    { x: 125, y: 140 },
    { x: 180, y: 160 },
  ];

  assert.equal(before.setEdgeRoutePoints('boundary-edge', 'controlPoints', routePoints), true);
  const after = useFlowStore.getState();
  const edgeAfter = edgeById('boundary-edge');
  assert.deepEqual(edgeAfter.data.controlPoints, routePoints);
  assert.equal(edgeAfter.data.routeLabel, edgeBefore.data.routeLabel);
  assert.deepEqual(edgeById('proxy-boundary-edge').data.controlPoints, routePoints);
  assert.deepEqual(
    edgeById('proxy-boundary-edge').data.orthogonalTurns,
    proxyBefore.data.orthogonalTurns,
  );
  assert.equal(after.historyPast.length, historyCountBefore + 1);
  assert.equal(after.graphVersion, versionBefore);
  assert.equal(after.solutionVersion, solutionVersionBefore);
  assert.notEqual(after.edges, before.edges);

  const unchangedEdges = after.edges;
  const historyCountAfterEdit = after.historyPast.length;
  assert.equal(after.setEdgeRoutePoints('boundary-edge', 'controlPoints', routePoints), false);
  assert.equal(useFlowStore.getState().edges, unchangedEdges);
  assert.equal(useFlowStore.getState().historyPast.length, historyCountAfterEdit);

  const stateBeforeInvalid = useFlowStore.getState();
  assert.equal(
    stateBeforeInvalid.setEdgeRoutePoints('boundary-edge', 'orthogonalTurns', [
      { x: Number.NaN, y: 0 },
    ]),
    false,
  );
  assert.equal(useFlowStore.getState().edges, stateBeforeInvalid.edges);

  useFlowStore.getState().undo();
  assert.deepEqual(edgeById('boundary-edge').data.controlPoints, edgeBefore.data.controlPoints);
  assert.deepEqual(
    edgeById('proxy-boundary-edge').data.controlPoints,
    proxyBefore.data.controlPoints,
  );
  useFlowStore.getState().redo();
  assert.deepEqual(edgeById('boundary-edge').data.controlPoints, routePoints);
  assert.deepEqual(edgeById('proxy-boundary-edge').data.controlPoints, routePoints);
});
