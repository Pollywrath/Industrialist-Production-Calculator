import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const directory = 'test-saves';
const template = JSON.parse(await readFile(path.join(directory, 'nitrogen_save.json'), 'utf8'));

function node(id, recipeId, gameVersion, x, y, settings = {}) {
  return {
    id,
    type: 'recipe',
    recipeId,
    gameVersion,
    machineCount: 1,
    inputOrder: [0, 1],
    outputOrder: [0, 1],
    position: { x, y },
    settings,
  };
}

function edge(id, source, sourceIndex, target, targetIndex) {
  return { id, source, sourceIndex, target, targetIndex };
}

async function save(file, name, version, nodes, edges) {
  const data = {
    ...template.data,
    globalSettings: { ...template.data.globalSettings, gameVersion: version },
    nodes,
    edges,
  };
  await writeFile(
    path.join(directory, file),
    JSON.stringify({ id: file, name, data }, null, 2) + '\n',
  );
}

const coalNodes = [];
const coalEdges = [];
for (const [i, recipe] of [
  'r_coal_power_plant_01',
  'r_festive_coal_power_plant_01',
  'r_coal_power_plant_01',
  'r_festive_coal_power_plant_01',
].entries()) {
  const id = 'coal-' + i;
  coalNodes.push(
    node(id, recipe, '1.0', (i % 2) * 500, Math.floor(i / 2) * 400, {
      coal_feed: [60, 75, 35, 90][i],
      air: 92.5,
      exhaust: 20,
      distilled_water_temp: [18, 35, 80, 120][i],
      silo_water: 200000,
    }),
  );
  coalEdges.push(edge('return-' + i, id, 0, id, 1));
}
await save(
  'benchmark-coal-plants.json',
  'Benchmark - coal plant recirculation',
  '1.0',
  coalNodes,
  coalEdges,
);

for (const version of ['1.0', '1.1']) {
  const nodes = [
    node('boiler-a', 'r_boiler_01', version, 0, 0, {
      enable_coolant: 'yes',
      coolant_temp: 400,
      water_temp: 18,
    }),
    node('boiler-b', 'r_boiler_01', version, 500, 0, {
      enable_coolant: 'yes',
      coolant_temp: 160,
      water_temp: 90,
    }),
    node('boiler-self', 'r_boiler_01', version, 0, 400, {
      enable_coolant: 'no',
      water_temp: 180,
    }),
  ];
  const edges = [
    edge('coolant-loop', 'boiler-a', 0, 'boiler-b', 1),
    edge('coolant-return', 'boiler-b', 0, 'boiler-a', 1),
  ];
  if (version === '1.0') {
    for (let i = 0; i < 2; i += 1) {
      nodes.push(
        node('condenser-' + i, 'r_steam_condenser_01', version, 1000, i * 400, {
          coolant_temp: i ? 95 : 21,
          steam_temp: i ? 110 : 198,
          coolant_flow: i ? 200 : 800,
          steam_flow: i ? 3000 : 24000,
        }),
      );
      edges.push(edge('condenser-loop-' + i, 'condenser-' + i, 0, 'condenser-' + i, 0));
    }
  }
  await save(
    'benchmark-boilers-' + version + '.json',
    'Benchmark - boilers ' + version,
    version,
    nodes,
    edges,
  );
}

const condensers = Array.from({ length: 24 }, (_, i) =>
  node('condenser-' + i, 'r_steam_condenser_01', '1.1', (i % 6) * 500, Math.floor(i / 6) * 400, {
    coolant_temp: i % 2 ? 95 : 21,
    steam_temp: i % 2 ? 110 : 198,
    coolant_flow: i % 8 === 6 ? 0 : i % 2 ? 200 : 800,
    steam_flow: i % 8 === 7 ? 0 : i % 2 ? 3000 : 24000,
  }),
);
await save(
  'benchmark-condensers-1.1.json',
  'Benchmark - condensers 1.1',
  '1.1',
  condensers,
  condensers.map((entry, i) =>
    edge('condenser-loop-' + i, entry.id, 0, condensers[i % 4 < 2 ? i ^ 1 : i].id, 0),
  ),
);
