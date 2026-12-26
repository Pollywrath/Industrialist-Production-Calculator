import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const directory = 'test-saves';
const cases = [
  {
    source: 'nitrogen_save.json',
    output: 'generated-nitrogen-ring.json',
    name: 'Stress - four nitrogen loops in series',
    copies: 4,
    edge: ['n-mxpl3sva-4', 0, 'n-mxpl3036-2', 1],
    mode: 'ring',
  },
  {
    source: 'nitrogen_save.json',
    output: 'generated-nitrogen-shared-branches.json',
    name: 'Stress - shared nitrogen branches',
    copies: 3,
    edge: ['n-mxpl3sva-4', 0, 'n-mxpl3036-2', 1],
    mode: 'shared',
  },
  {
    source: 'Actual_Propagation_Test_save.json',
    output: 'generated-cryogenic-ring.json',
    name: 'Stress - three coupled cryogenic plants',
    copies: 3,
    edge: ['n2-stage2-expander', 0, 'n2-stage3-interstage-hx', 1],
    mode: 'ring',
  },
];

for (const spec of cases) {
  const source = JSON.parse(await readFile(path.join(directory, spec.source), 'utf8'));
  const template = source.data.edges.find(
    (edge) =>
      edge.source === spec.edge[0] &&
      edge.sourceIndex === spec.edge[1] &&
      edge.target === spec.edge[2] &&
      edge.targetIndex === spec.edge[3],
  );
  if (!template) throw new Error(`Missing connection in ${spec.source}`);
  const xs = source.data.nodes.map((node) => node.position.x);
  const spacing = Math.max(...xs) - Math.min(...xs) + 600;
  const nodes = [];
  const edges = [];
  const id = (copy, original) => `copy${copy + 1}-${original}`;
  for (let copy = 0; copy < spec.copies; copy += 1) {
    for (const node of source.data.nodes) {
      nodes.push({
        ...node,
        id: id(copy, node.id),
        position: {
          ...node.position,
          x: node.position.x + copy * spacing,
        },
      });
    }
    for (const edge of source.data.edges) {
      const targetCopy =
        edge === template && spec.mode === 'ring' ? (copy + 1) % spec.copies : copy;
      edges.push({
        ...edge,
        id: id(copy, edge.id),
        source: id(copy, edge.source),
        target: id(targetCopy, edge.target),
        ...(edge.controlPoints ? { controlPoints: undefined } : {}),
        ...(edge.orthogonalTurns ? { orthogonalTurns: undefined } : {}),
      });
    }
    if (spec.mode === 'shared') {
      edges.push({
        id: id(copy, 'cross-branch'),
        source: id(copy, template.source),
        sourceIndex: template.sourceIndex,
        target: id((copy + 1) % spec.copies, template.target),
        targetIndex: template.targetIndex,
      });
    }
  }
  const save = {
    ...source,
    id: `stress-${spec.mode}-${spec.output}`,
    name: spec.name,
    data: { ...source.data, nodes, edges },
  };
  await writeFile(path.join(directory, spec.output), `${JSON.stringify(save, null, 2)}\n`);
  console.log(`${spec.output}: ${nodes.length} nodes, ${edges.length} edges`);
}
