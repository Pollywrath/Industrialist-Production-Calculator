import 'fake-indexeddb/auto';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';

const [mode, directory = '.tmp/solver-baseline', ...rest] = process.argv.slice(2);
if (mode === '--worker') {
  const [file, output] = [directory, rest[0]];
  const vite = await createServer({
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
  });
  try {
    const lookup = await vite.ssrLoadModule('/src/data/lookup.ts');
    await lookup.initializeDatabase();
    const { deserializeCanvas } = await vite.ssrLoadModule('/src/persistence/transformer.ts');
    const { solveFlowPipeline } = await vite.ssrLoadModule('/src/solver/solverPipeline.ts');
    const save = JSON.parse(await readFile(file, 'utf8'));
    const { nodes, edges, globalSettings } = deserializeCanvas(save.data ?? save);
    const results = [0, 1].map(() => solveFlowPipeline(nodes, edges, globalSettings));
    const serialized = JSON.stringify(results, (_key, value) => {
      if (value instanceof Map) return { $map: [...value] };
      if (value instanceof Set) return { $set: [...value] };
      if (typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0))) {
        return { $number: String(value), negativeZero: Object.is(value, -0) };
      }
      return value;
    });
    await writeFile(output, serialized);
  } finally {
    await vite.close();
  }
} else {
  if (!['--capture', '--compare'].includes(mode)) {
    throw new Error('Use --capture or --compare followed by a baseline directory');
  }
  await mkdir(directory, { recursive: true });
  const files = (await readdir('test-saves')).filter((name) => name.endsWith('.json')).sort();
  for (const name of files) {
    const baseline = path.join(directory, name);
    const output = path.join(directory, name + '.actual');
    let child;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      child = spawnSync(
        process.execPath,
        [process.argv[1], '--worker', path.join('test-saves', name), output],
        { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
      );
      if (child.status === 0) break;
      if (attempt < 2)
        console.warn('Retrying failed worker for', name, child.stderr?.split('\n')[0]);
    }
    if (child.status !== 0) throw new Error(name + ': ' + (child.stderr || child.error));
    const actual = await readFile(output, 'utf8');
    if (mode === '--capture') await writeFile(baseline, actual);
    else if (actual !== (await readFile(baseline, 'utf8'))) {
      console.error('Different:', name);
      process.exitCode = 1;
    } else console.log('Equal:', name);
  }
}
