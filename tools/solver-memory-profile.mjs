import { once } from 'node:events';
import { Session } from 'node:inspector';
import { SourceMap } from 'node:module';
import { pathToFileURL } from 'node:url';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';

if (!isMainThread) {
  let timer;
  let peakRssBytes = 0;
  let samples = 0;
  const sample = () => {
    peakRssBytes = Math.max(peakRssBytes, process.memoryUsage.rss());
    samples += 1;
  };
  parentPort.on('message', (message) => {
    if (message.type === 'start') {
      peakRssBytes = message.baselineRssBytes;
      samples = 0;
      sample();
      timer = setInterval(sample, message.intervalMs);
      parentPort.postMessage({ type: 'started' });
    } else if (message.type === 'stop') {
      sample();
      clearInterval(timer);
      parentPort.postMessage({ type: 'stopped', peakRssBytes, samples });
    }
  });
  parentPort.postMessage({ type: 'ready' });
}

function post(session, method, params = {}) {
  return new Promise((resolve, reject) => {
    session.post(method, params, (error, result) => (error ? reject(error) : resolve(result)));
  });
}

function summarizeAllocations(profile, scripts, sourceMaps) {
  let bytes = 0;
  const sites = new Map();
  const allocationBytesByStage = {
    recipeCalculation: 0,
    normalization: 0,
    resultConstruction: 0,
    other: 0,
  };
  const pending = [[profile.head, 'other']];
  while (pending.length) {
    const [node, parentStage] = pending.pop();
    const frame = node.callFrame;
    const frameUrl = frame.url || scripts.get(frame.scriptId) || '';
    let stage = parentStage;
    if (frame.functionName === 'normalizeSettings') stage = 'normalization';
    else if (frame.functionName === 'constructSpecialRecipeResult') stage = 'resultConstruction';
    else if (frameUrl.includes('/special_recipes/') && parentStage !== 'normalization') {
      stage = 'recipeCalculation';
    }
    bytes += node.selfSize;
    allocationBytesByStage[stage] += node.selfSize;
    if (node.selfSize > 0) {
      const { functionName, scriptId, url: frameUrl, lineNumber, columnNumber } = node.callFrame;
      let url = frameUrl || scripts.get(scriptId) || '';
      let line = lineNumber >= 0 ? lineNumber + 1 : null;
      let column = columnNumber >= 0 ? columnNumber + 1 : null;
      const mapping = sourceMaps.get(url);
      if (mapping && lineNumber >= mapping.offset) {
        const entry = mapping.map.findEntry(lineNumber - mapping.offset, columnNumber);
        if (
          entry.generatedLine === lineNumber - mapping.offset &&
          entry.originalLine !== undefined
        ) {
          line = entry.originalLine + 1;
          column = entry.originalColumn + 1;
          if (entry.originalSource) url = new URL(entry.originalSource, url).href;
        }
      }
      const key = JSON.stringify([functionName, url, line, column]);
      const site = sites.get(key) ?? {
        functionName: functionName || '(anonymous)',
        url,
        line,
        column,
        bytes: 0,
      };
      site.bytes += node.selfSize;
      sites.set(key, site);
    }
    for (const child of node.children ?? []) pending.push([child, stage]);
  }
  return {
    sampledAllocationBytes: bytes,
    allocationBytesByStage,
    topAllocationSites: [...sites.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 10),
  };
}

async function stopSampling(session, scripts, sourceMaps) {
  const { profile } = await post(session, 'HeapProfiler.stopSampling');
  return summarizeAllocations(profile, scripts, sourceMaps);
}

export async function createSolverMemoryProfiler({
  rssIntervalMs = 5,
  allocationIntervalBytes = 32768,
} = {}) {
  if (typeof global.gc !== 'function') {
    throw new Error('Memory profiling requires Node to run with --expose-gc');
  }
  const worker = new Worker(new URL(import.meta.url));
  const session = new Session();
  const scripts = new Map();
  const sourceMaps = new Map();
  session.on('Debugger.scriptParsed', ({ params }) => {
    if (params.url) scripts.set(params.scriptId, params.url);
  });
  try {
    await once(worker, 'message');
    session.connect();
    await post(session, 'Debugger.enable');
  } catch (error) {
    await worker.terminate();
    throw error;
  }
  const send = async (message) => {
    const response = once(worker, 'message');
    worker.postMessage(message);
    return (await response)[0];
  };

  return {
    registerSourceMap(file, map, offset) {
      if (!map?.mappings || !Array.isArray(map.sources)) return;
      sourceMaps.set(pathToFileURL(file).href, { map: new SourceMap(map), offset });
    },
    async profile(run, summarize) {
      global.gc();
      await post(session, 'HeapProfiler.startSampling', {
        samplingInterval: allocationIntervalBytes,
        includeObjectsCollectedByMajorGC: true,
        includeObjectsCollectedByMinorGC: true,
      });
      let sampling = true;
      let rssSampling = false;
      try {
        const before = process.memoryUsage();
        await send({ type: 'start', baselineRssBytes: before.rss, intervalMs: rssIntervalMs });
        rssSampling = true;
        let result = run();
        const afterSolve = process.memoryUsage();
        const rss = await send({ type: 'stop' });
        rssSampling = false;
        const allocations = await stopSampling(session, scripts, sourceMaps);
        sampling = false;
        const summary = summarize(result);
        result = undefined;
        global.gc();
        const afterGc = process.memoryUsage();
        const peakRssBytes = Math.max(rss.peakRssBytes, afterSolve.rss);
        return {
          summary,
          measurement: {
            before,
            afterSolve,
            afterGc,
            peakRssBytes,
            rssSamples: rss.samples,
            ...allocations,
            heapGrowthBytes: afterSolve.heapUsed - before.heapUsed,
            retainedHeapGrowthBytes: afterGc.heapUsed - before.heapUsed,
            peakRssGrowthBytes: peakRssBytes - before.rss,
          },
        };
      } finally {
        if (rssSampling) await send({ type: 'stop' });
        if (sampling) await post(session, 'HeapProfiler.stopSampling');
      }
    },
    async close() {
      session.disconnect();
      await worker.terminate();
    },
  };
}
