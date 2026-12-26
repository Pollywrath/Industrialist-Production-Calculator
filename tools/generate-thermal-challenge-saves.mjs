import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const directory = 'test-saves';
const load = async (file) => JSON.parse(await readFile(path.join(directory, file), 'utf8'));
const nitrogen = await load('nitrogen_save.json');
const plant = await load('Actual_Propagation_Test_save.json');
const heating = await load('constantly_heating_save.json');

async function writeSave(file, name, base, nodes, edges) {
  const save = { ...base, id: `challenge-${file}`, name, data: { ...base.data, nodes, edges } };
  await writeFile(path.join(directory, file), `${JSON.stringify(save, null, 2)}\n`);
  console.log(`${file}: ${nodes.length} nodes, ${edges.length} edges`);
}

function copies(base, count, targetCopy) {
  const nodes = [];
  const edges = [];
  const id = (copy, original) => `part${copy + 1}-${original}`;
  const xs = base.data.nodes.map((node) => node.position.x);
  const spacing = Math.max(...xs) - Math.min(...xs) + 600;
  for (let copy = 0; copy < count; copy += 1) {
    for (const node of base.data.nodes) {
      nodes.push({
        ...node,
        id: id(copy, node.id),
        position: {
          ...node.position,
          x: node.position.x + copy * spacing,
        },
      });
    }
    for (const edge of base.data.edges) {
      const destination = targetCopy(copy, edge, count);
      edges.push({
        ...edge,
        id: id(copy, edge.id),
        source: id(copy, edge.source),
        target: id(destination, edge.target),
        controlPoints: undefined,
        orthogonalTurns: undefined,
      });
    }
  }
  return { nodes, edges };
}

const exchangers = copies(nitrogen, 4, (copy, edge, count) => {
  if (edge.id === 'e-mxplkwzm-e') return (copy + 1) % count;
  if (edge.id === 'e-mxpllmxw-g') return (copy + count - 1) % count;
  return copy;
});
await writeSave(
  'challenge-interconnected-exchangers.json',
  'Challenge - interconnected exchangers',
  nitrogen,
  exchangers.nodes,
  exchangers.edges,
);

const shared = copies(plant, 4, (copy) => copy);
for (const edge of shared.edges) {
  if (/^part\d+-e-h2-to-c[123]$/.test(edge.id)) edge.source = 'part1-h2-coolant-expander';
}
await writeSave(
  'challenge-shared-coolant.json',
  'Challenge - shared coolant across four plants',
  plant,
  shared.nodes,
  shared.edges,
);

const large = copies(plant, 5, (copy, edge, count) => {
  if (edge.id === 'e-n2s2-exp-hx') return (copy + 1) % count;
  if (edge.id === 'e-n2s3-exp-h2hx') return (copy + count - 1) % count;
  return copy;
});
await writeSave(
  'challenge-large-branching.json',
  'Challenge - five interconnected cryogenic plants',
  plant,
  large.nodes,
  large.edges,
);

const heatingPair = {
  ...heating,
  data: {
    ...heating.data,
    nodes: heating.data.nodes.filter((node) => ['n-my3sveyh-1', 'n-my3svgya-2'].includes(node.id)),
    edges: heating.data.edges.filter((edge) => ['e-my3svgya-1', 'e-my3svoea-3'].includes(edge.id)),
  },
};
const runaway = copies(heatingPair, 12, (copy, edge, count) =>
  edge.id === 'e-my3svoea-3' ? (copy + 1) % count : copy,
);
await writeSave(
  'challenge-runaway-heating.json',
  'Challenge - twelve heating stages in a loop',
  heating,
  runaway.nodes,
  runaway.edges,
);

const exchanger = nitrogen.data.nodes.find((node) => node.id === 'n-mxpl1kos-0');
const expander = heating.data.nodes.find((node) => node.id === 'n-my3sveyh-1');
if (!exchanger || !expander) throw new Error('Missing threshold template nodes');
const threshold = (-195 + 273.15) / (1 - 0.85 * (1 - Math.pow(0.1, 2 / 7))) - 273.15;
const thresholdNodes = [];
const thresholdEdges = [];
for (const [index, offset] of [-0.01, 0, 0.01].entries()) {
  const temperature = threshold + offset;
  const a = `threshold-exchanger-${index}`;
  const b = `threshold-expander-${index}`;
  thresholdNodes.push({
    ...exchanger,
    id: a,
    position: { x: index * 900, y: 0 },
    settings: {
      stream_a_product: 'p_pressurized_nitrogen',
      stream_a_flow: 12,
      stream_b_product: 'p_nitrogen',
      stream_b_flow: 120,
      temperature_a: temperature,
      temperature_b: temperature,
    },
  });
  thresholdNodes.push({ ...expander, id: b, position: { x: index * 900 + 350, y: 0 } });
  thresholdEdges.push({
    id: `threshold-edge-${index}`,
    source: a,
    sourceIndex: 0,
    target: b,
    targetIndex: 0,
  });
}
await writeSave(
  'challenge-temperature-threshold.json',
  'Challenge - outlet limit boundary',
  nitrogen,
  thresholdNodes,
  thresholdEdges,
);
