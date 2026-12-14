const assert = require('node:assert/strict');
const test = require('node:test');
const { RevisionCueCache } = require('../dist/catalog/revision-cue-cache.js');

test('concurrent same-revision reads share one load, not failures or other revisions', async () => {
  const cache = new RevisionCueCache();
  let loads = 0;
  const read = () => cache.get('1', async () => { loads++; throw Error('offline'); });
  await Promise.all([assert.rejects(read(), /offline/), assert.rejects(read(), /offline/)]);
  assert.equal(loads, 1);
  const rows = [{ text: '日本語' }];
  assert.equal(await cache.get('1', async () => rows), rows);
  assert.deepEqual(await cache.get('2', async () => []), []);
  assert.equal(await read(), rows);
});

test('LRU evicts by entry count or UTF-8 size and bypasses oversized revisions', async () => {
  const rows = [{ text: '日本語' }];
  const size = Buffer.byteLength(JSON.stringify(rows));
  for (const cache of [new RevisionCueCache(2), new RevisionCueCache(250, 2 * size)]) {
    const loads = [];
    const get = id => cache.get(id, async () => { loads.push(id); return rows; });
    for (const id of ['a', 'b', 'a', 'c', 'a', 'b']) await get(id);
    assert.deepEqual(loads, ['a', 'b', 'c', 'b']);
  }
  const small = new RevisionCueCache(250, size - 1);
  await small.get('large', async () => rows);
  assert.deepEqual(await small.get('large', async () => []), []);
});
