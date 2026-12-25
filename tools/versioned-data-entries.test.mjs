import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const viteServer = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true },
  appType: 'custom',
});
const lookup = await viteServer.ssrLoadModule('/src/data/lookup.ts');
const {
  makeDataOverrideId,
  parseDataOverrideId,
  resolveVersionedEntities,
  ROOT_GAME_VERSION,
  DEFAULT_GAME_VERSION,
} = await viteServer.ssrLoadModule('/src/data/gameVersions.ts');
const { supportsProductSpecificHeatCapacity } = await viteServer.ssrLoadModule(
  '/src/data/versionManifest.ts',
);
const versionedEntries = await viteServer.ssrLoadModule('/src/data/versionedDataEntries.ts');
await lookup.initializeDatabase();

after(async () => {
  lookup.rebuildActiveDatabase([]);
  await viteServer.close();
});

test('version layers inherit, delete and apply overrides only to the selected version', () => {
  const root = ROOT_GAME_VERSION;
  const child = DEFAULT_GAME_VERSION;
  const baseline = [
    { id: 'a', value: 1 },
    { id: 'b', value: 2 },
  ];
  const layers = [{ version: child, upserts: [{ id: 'a', value: 3 }], deletedIds: ['b'] }];
  const overrides = [{ id: makeDataOverrideId('product', 'a', root), data: { value: 9 } }];
  assert.deepEqual(resolveVersionedEntities(baseline, layers, overrides, 'product', root), [
    { id: 'a', value: 9, version: root },
    { id: 'b', value: 2, version: root },
  ]);
  assert.deepEqual(resolveVersionedEntities(baseline, layers, overrides, 'product', child), [
    { id: 'a', value: 3, version: child },
  ]);
  assert.equal(parseDataOverrideId('product:a').version, root);
  assert.equal(supportsProductSpecificHeatCapacity(root), false);
  assert.equal(supportsProductSpecificHeatCapacity(child), true);
});

test('masterlists keep entries defined in another version out of the deleted section', () => {
  const products = versionedEntries.getAllVersionedProducts('1.1');
  const refinedGas = products.find((entry) => entry.entry.id === 'p_refined_gas');

  assert.ok(refinedGas);
  assert.equal(refinedGas.deleted, undefined);
  assert.equal(refinedGas.effectiveVersion, '1.0');
});

test('override tombstones do not create deleted masterlist entries', () => {
  const overrides = [
    {
      id: makeDataOverrideId('product', 'p_refined_gas', '1.0'),
      data: {
        id: 'p_refined_gas',
        name: 'Refined Gas',
        sell_price: 1,
        rp_multiplier: 1,
        type: 'Fluid',
        _tombstone: true,
      },
    },
    {
      id: makeDataOverrideId('product', 'p_refined_gas', '1.1'),
      data: {
        id: 'p_refined_gas',
        name: 'Refined Gas',
        sell_price: 1,
        rp_multiplier: 1,
        type: 'Fluid',
        _tombstone: true,
      },
    },
    {
      id: makeDataOverrideId('product', 'p_custom_deleted', '1.1'),
      data: {
        id: 'p_custom_deleted',
        name: 'Custom Deleted Product',
        sell_price: 1,
        rp_multiplier: 1,
        type: 'Item',
        _isNew: true,
        _tombstone: true,
      },
    },
  ];
  lookup.rebuildActiveDatabase(overrides);

  const products = versionedEntries.getAllVersionedProducts('1.1');
  const refinedGas = products.find((entry) => entry.entry.id === 'p_refined_gas');

  assert.ok(refinedGas);
  assert.equal(refinedGas.deleted, undefined);
  assert.equal(
    products.some((entry) => entry.entry.id === 'p_custom_deleted'),
    false,
  );
});
