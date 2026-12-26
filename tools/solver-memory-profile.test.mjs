import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSolverMemoryProfiler } from './solver-memory-profile.mjs';

test('memory profiles report allocations and recover after a failed solve', async () => {
  const profiler = await createSolverMemoryProfiler({
    rssIntervalMs: 1,
    allocationIntervalBytes: 1024,
  });
  try {
    await assert.rejects(
      profiler.profile(
        () => {
          throw new Error('synthetic failure');
        },
        () => null,
      ),
      /synthetic failure/,
    );
    const { summary, measurement } = await profiler.profile(
      () => Array.from({ length: 100000 }, (_, index) => ({ index, value: String(index) })),
      (items) => items.length,
    );
    assert.equal(summary, 100000);
    assert.ok(measurement.sampledAllocationBytes > 0);
    assert.equal(
      Object.values(measurement.allocationBytesByStage).reduce((total, bytes) => total + bytes, 0),
      measurement.sampledAllocationBytes,
    );
    assert.ok(measurement.topAllocationSites.length > 0);
    assert.ok(measurement.peakRssBytes >= measurement.before.rss);
    assert.ok(measurement.peakRssBytes >= measurement.afterSolve.rss);
    assert.ok(measurement.rssSamples >= 2);
    assert.equal(
      measurement.retainedHeapGrowthBytes,
      measurement.afterGc.heapUsed - measurement.before.heapUsed,
    );
  } finally {
    await profiler.close();
  }
});
