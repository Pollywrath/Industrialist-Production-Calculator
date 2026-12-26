import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { createSolverMemoryProfiler } from './solver-memory-profile.mjs';

const args = process.argv.slice(2);
function option(name, fallback) {
  const index = args.indexOf(name);
  return index < 0 ? fallback : args[index + 1];
}
function positiveInteger(name, fallback, minimum) {
  const value = Number(option(name, fallback));
  if (!Number.isSafeInteger(value) || value < minimum) throw new Error(`Invalid ${name}`);
  return value;
}
const runs = positiveInteger('--runs', 5, 1);
const warmup = positiveInteger('--warmup', 2, 0);
const cold = args.includes('--cold');
const warmRecipes = args.includes('--warm-recipes');
const strict = args.includes('--strict');
const compare = args.includes('--compare');
const json = args.includes('--json');
const memory = args.includes('--memory');
if (cold && warmRecipes) throw new Error('Choose either --cold or --warm-recipes');
if (warmRecipes && warmup < 1) throw new Error('--warm-recipes requires at least one warmup');
if (memory && typeof global.gc !== 'function') {
  const child = spawnSync(
    process.execPath,
    [...process.execArgv, '--expose-gc', process.argv[1], ...args],
    { stdio: 'inherit' },
  );
  if (child.error) throw child.error;
  process.exit(child.status ?? 1);
}
const rssIntervalMs = positiveInteger('--rss-interval-ms', 5, 1);
const allocationIntervalBytes = positiveInteger('--allocation-interval-bytes', 32768, 1024);
const selected = option('--save', undefined);
const files = selected
  ? [selected]
  : (await readdir('test-saves'))
      .filter((file) => file.endsWith('.json'))
      .sort()
      .map((file) => path.join('test-saves', file));
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

if (cold && !args.includes('--cold-worker')) {
  const invoke = (file, extra = []) => {
    const flags = [
      process.argv[1],
      '--cold-worker',
      '--cold',
      '--runs',
      '1',
      '--warmup',
      '0',
      '--save',
      file,
      '--json',
      '--rss-interval-ms',
      String(rssIntervalMs),
      '--allocation-interval-bytes',
      String(allocationIntervalBytes),
      ...(memory ? ['--memory'] : []),
      ...(strict ? ['--strict'] : []),
      ...extra,
    ];
    const child = spawnSync(process.execPath, [...process.execArgv, ...flags], {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    });
    if (child.status !== 0) throw new Error(child.stderr || String(child.error || child.stdout));
    return JSON.parse(child.stdout)[0];
  };
  const reports = [];
  for (const file of files) {
    const samples = Array.from({ length: runs }, () => invoke(file));
    const report = { ...samples[0], runs, warmup: 0, cache: 'fresh process per run' };
    if (compare) {
      invoke(file, ['--compare']);
      report.equivalent = true;
    }
    if (memory) {
      const measurements = samples.flatMap((sample) => sample.memory.measurements);
      report.memory = {
        rssIntervalMs,
        allocationIntervalBytes,
        peakRssBytes: Math.max(...measurements.map((m) => m.peakRssBytes)),
        maxPeakRssGrowthBytes: Math.max(...measurements.map((m) => m.peakRssGrowthBytes)),
        medianSampledAllocationBytes: median(measurements.map((m) => m.sampledAllocationBytes)),
        medianHeapGrowthBytes: median(measurements.map((m) => m.heapGrowthBytes)),
        medianRetainedHeapGrowthBytes: median(measurements.map((m) => m.retainedHeapGrowthBytes)),
        retainedHeapChangeAcrossRunsBytes: null,
        measurements,
      };
    } else {
      const stageSamples = Array.from({ length: runs }, () => invoke(file, ['--cold-stage']));
      report.medianMs = median(samples.map((sample) => sample.medianMs));
      const names = new Set(stageSamples.flatMap((sample) => Object.keys(sample.stages)));
      report.stages = Object.fromEntries(
        [...names].map((name) => [
          name,
          {
            calls: median(stageSamples.map((s) => s.stages[name]?.calls ?? 0)),
            inclusiveMs: median(stageSamples.map((s) => s.stages[name]?.inclusiveMs ?? 0)),
            exclusiveMs: median(stageSamples.map((s) => s.stages[name]?.exclusiveMs ?? 0)),
          },
        ]),
      );
    }
    reports.push(report);
  }
  const output = json
    ? JSON.stringify(reports, null, 2)
    : reports
        .map((report) =>
          report.memory
            ? report.file +
              ' | fresh process | sampled allocation ' +
              (report.memory.medianSampledAllocationBytes / 1024 ** 2).toFixed(2) +
              ' MiB'
            : report.file + ' | fresh process | median ' + report.medianMs.toFixed(2) + ' ms',
        )
        .join('\n');
  await new Promise((resolve) => process.stdout.write(output + '\n', resolve));
  process.exit(0);
}

function summarize(result) {
  const diagnostic = result.temperatureDiagnostics;
  const finite =
    Object.values(result.edgeTemps).every(Number.isFinite) &&
    Object.values(result.edgeFlows).every(Number.isFinite) &&
    Object.values(result.inputTemps).every((inputs) =>
      Object.values(inputs).every(Number.isFinite),
    );
  return {
    finite,
    converged: diagnostic.converged,
    propagationConverged: diagnostic.propagation.converged,
    couplingConverged: diagnostic.coupling.converged,
    couplingPasses: diagnostic.coupling.passesRun,
    propagationIterations: diagnostic.propagation.totalIterationsRun,
    violations: diagnostic.propagation.temperatureInputLimitViolations.length,
    loops: diagnostic.propagation.loops.map(
      ({ nodeIds, iterationsRun, converged, reason, residual }) => ({
        nodes: nodeIds.length,
        iterationsRun,
        converged,
        reason,
        residual,
      }),
    ),
  };
}

const vite = await createServer({
  configFile: false,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
if (memory) {
  const evaluator = vite.environments.ssr.runner.evaluator;
  const runInlinedModule = evaluator.runInlinedModule.bind(evaluator);
  evaluator.runInlinedModule = (context, code, module) => {
    const file = module.file || module.id;
    const sourceUrl = path.isAbsolute(file) ? pathToFileURL(file).href : undefined;
    const relativeSource = path.relative(path.resolve('src'), file);
    if (sourceUrl && !relativeSource.startsWith('..') && !path.isAbsolute(relativeSource)) {
      const graphModule = vite.environments.ssr.moduleGraph.getModuleById(module.id);
      memoryProfiler?.registerSourceMap(
        file,
        graphModule?.transformResult?.map,
        evaluator.startOffset,
      );
    }
    return runInlinedModule(
      context,
      sourceUrl ? `${code}\n//# sourceURL=${sourceUrl}\n` : code,
      module,
    );
  };
}
const reports = [];
let memoryProfiler;
try {
  if (memory) {
    memoryProfiler = await createSolverMemoryProfiler({ rssIntervalMs, allocationIntervalBytes });
  }
  const loadModule = memory
    ? (id) => vite.environments.ssr.runner.import(id)
    : (id) => vite.ssrLoadModule(id);
  const lookup = await loadModule('/src/data/lookup.ts');
  await lookup.initializeDatabase();
  const { deserializeCanvas } = await loadModule('/src/persistence/transformer.ts');
  const { solveFlowPipeline, solveFlowPipelineUncached } = await loadModule(
    '/src/solver/solverPipeline.ts',
  );
  const { clearFlowCache } = await loadModule('/src/solver/flowSolver.ts');
  const { profileSolve } = await loadModule('/src/utils/solveProfiling.ts');

  for (const file of files) {
    try {
      const save = JSON.parse(await readFile(file, 'utf8'));
      if (save.data?.dataOverrides?.length) {
        throw new Error('Custom data overrides are not supported by this harness');
      }
      const { nodes, edges, globalSettings } = deserializeCanvas(save.data ?? save);
      const solve = () => solveFlowPipeline(nodes, edges, globalSettings);
      const reset = () => {
        if (cold || warmRecipes) clearFlowCache();
      };
      if (compare) {
        clearFlowCache();
        const reference = solveFlowPipelineUncached(nodes, edges, globalSettings);
        clearFlowCache();
        assert.deepEqual(solve(), reference, 'Cached and uncached solver results differ');
        clearFlowCache();
      }
      for (let i = 0; i < warmup; i++) {
        reset();
        solve();
      }

      if (memoryProfiler) {
        const measurements = [];
        let summary;
        for (let i = 0; i < runs; i++) {
          reset();
          const profile = await memoryProfiler.profile(solve, summarize);
          measurements.push(profile.measurement);
          summary = profile.summary;
        }
        const first = measurements[0];
        const last = measurements[measurements.length - 1];
        reports.push({
          file,
          name: save.name,
          nodes: nodes.length,
          edges: edges.length,
          runs,
          warmup,
          cache: cold ? 'fresh process' : warmRecipes ? 'warm recipe cache' : 'warm flow cache',
          ...(compare ? { equivalent: true } : {}),
          memory: {
            rssIntervalMs,
            allocationIntervalBytes,
            peakRssBytes: Math.max(...measurements.map((m) => m.peakRssBytes)),
            maxPeakRssGrowthBytes: Math.max(...measurements.map((m) => m.peakRssGrowthBytes)),
            medianSampledAllocationBytes: median(measurements.map((m) => m.sampledAllocationBytes)),
            medianHeapGrowthBytes: median(measurements.map((m) => m.heapGrowthBytes)),
            medianRetainedHeapGrowthBytes: median(
              measurements.map((m) => m.retainedHeapGrowthBytes),
            ),
            retainedHeapChangeAcrossRunsBytes: last.afterGc.heapUsed - first.before.heapUsed,
            measurements,
          },
          ...summary,
        });
        if (!summary.finite || (strict && !summary.converged)) process.exitCode = 1;
        continue;
      }

      const times = [];
      const profiles = [];
      let result;
      for (let i = 0; i < (args.includes('--cold-stage') ? 0 : runs); i++) {
        reset();
        const start = performance.now();
        result = solve();
        times.push(performance.now() - start);
      }
      for (let i = 0; i < runs; i++) {
        reset();
        const profile = profileSolve(solve);
        profiles.push(profile.stages);
        result = profile.result;
      }
      const stageNames = new Set(profiles.flatMap((profile) => Object.keys(profile)));
      const stages = Object.fromEntries(
        [...stageNames].map((name) => [
          name,
          {
            calls: median(profiles.map((p) => p[name]?.calls ?? 0)),
            inclusiveMs: median(profiles.map((p) => p[name]?.inclusiveMs ?? 0)),
            exclusiveMs: median(profiles.map((p) => p[name]?.exclusiveMs ?? 0)),
          },
        ]),
      );
      const summary = summarize(result);
      reports.push({
        file,
        name: save.name,
        nodes: nodes.length,
        edges: edges.length,
        runs,
        warmup,
        cache: cold ? 'fresh process' : warmRecipes ? 'warm recipe cache' : 'warm flow cache',
        ...(compare ? { equivalent: true } : {}),
        medianMs: times.length ? median(times) : 0,
        stages,
        ...summary,
      });
      if (!summary.finite || (strict && !summary.converged)) process.exitCode = 1;
    } catch (error) {
      reports.push({ file, error: String(error) });
      process.exitCode = 1;
    }
  }
} finally {
  await memoryProfiler?.close();
  await vite.close();
}

if (json) console.log(JSON.stringify(reports, null, 2));
else
  for (const report of reports) {
    console.log(`\n${report.file}`);
    if (report.error) {
      console.log(report.error);
      continue;
    }
    if (report.memory) {
      const mib = (bytes) => +(bytes / 1024 ** 2).toFixed(2);
      console.log(
        `${report.nodes} nodes, ${report.edges} edges | ${report.cache} | sampled peak RSS ${mib(report.memory.peakRssBytes)} MiB`,
      );
      console.log(
        `Estimated allocation per solve ${mib(report.memory.medianSampledAllocationBytes)} MiB | max RSS growth ${mib(report.memory.maxPeakRssGrowthBytes)} MiB | retained heap change ${mib(report.memory.retainedHeapChangeAcrossRunsBytes)} MiB`,
      );
      console.log(`Converged: ${report.converged} | finite: ${report.finite}`);
      console.table(
        report.memory.measurements.map((m, index) => ({
          run: index + 1,
          'heap before MiB': mib(m.before.heapUsed),
          'heap after MiB': mib(m.afterSolve.heapUsed),
          'heap after GC MiB': mib(m.afterGc.heapUsed),
          'retained delta MiB': mib(m.retainedHeapGrowthBytes),
          'sampled allocated MiB': mib(m.sampledAllocationBytes),
          'peak RSS MiB': mib(m.peakRssBytes),
          'RSS samples': m.rssSamples,
        })),
      );
      const representative = report.memory.measurements.reduce((best, current) =>
        Math.abs(current.sampledAllocationBytes - report.memory.medianSampledAllocationBytes) <
        Math.abs(best.sampledAllocationBytes - report.memory.medianSampledAllocationBytes)
          ? current
          : best,
      );
      console.log('Top sampled allocation sites from the median run');
      console.table(
        representative.topAllocationSites.map(({ functionName, url, line, bytes }) => ({
          function: functionName,
          location: line ? `${url}:${line}` : url,
          'allocated MiB': mib(bytes),
        })),
      );
      continue;
    }
    console.log(
      `${report.nodes} nodes, ${report.edges} edges | ${report.cache} | median ${report.medianMs.toFixed(2)} ms`,
    );
    console.log(
      `Converged: ${report.converged} (propagation: ${report.propagationConverged}, coupling: ${report.couplingConverged}) | finite: ${report.finite} | coupling passes: ${report.couplingPasses} | violations: ${report.violations}`,
    );
    console.log(
      `Propagation iterations: ${report.propagationIterations} | loops: ${JSON.stringify(report.loops)}`,
    );
    console.table(
      Object.fromEntries(
        Object.entries(report.stages).map(([name, stage]) => [
          name,
          {
            calls: stage.calls,
            'inclusive ms': +stage.inclusiveMs.toFixed(2),
            'exclusive ms': +stage.exclusiveMs.toFixed(2),
          },
        ]),
      ),
    );
  }
