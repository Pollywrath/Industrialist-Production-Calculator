import 'fake-indexeddb/auto';
import { createServer } from 'vite';
import { performance } from 'node:perf_hooks';
const server = await createServer({
  configFile: false,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
try {
  const lookup = await server.ssrLoadModule('/src/data/lookup.ts');
  await lookup.initializeDatabase();
  const registry = await server.ssrLoadModule('/src/data/registry.ts');
  const helpers = { hasConnection: () => false, resolveProduct: () => '' };
  for (const [version, id, index, bound] of [
    ['1.0', 'r_boiler_01', 1, 'min'],
    ['1.1', 'r_boiler_01', 1, 'min'],
    ['1.0', 'r_steam_condenser_01', 0, 'max'],
    ['1.1', 'r_steam_condenser_01', 0, 'max'],
  ]) {
    const fn = registry.getSpecialRecipe(id, version).thermal.requirements[index][bound];
    const context = {
      settings: { enable_coolant: 'yes', steam_flow: 24000, coolant_flow: 800 },
      temperatures: { 0: 18, 1: 198 },
      helpers,
      inputIndex: index,
      productId: 'p_distilled_water',
    };
    const run = (count) => {
      let sum = 0;
      for (let i = 0; i < count; i++) {
        context.temperatures[0] = 18 + (i % 101);
        context.temperatures[1] = 110 + (i % 101);
        sum += fn(context) ?? 0;
      }
      return sum;
    };
    run(3000);
    const times = [];
    let sum;
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      sum = run(20000);
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    console.log(JSON.stringify({ version, id, medianMs: times[2], sum }));
  }
} finally {
  await server.close();
}
