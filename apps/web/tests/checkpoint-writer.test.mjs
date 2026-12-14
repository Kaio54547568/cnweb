import assert from "node:assert/strict";
import test from "node:test";
import { createCheckpointWriter } from "../figma-ui/lib/checkpoint-writer.ts";

test("only one outstanding write; the latest seek wins, even backwards", async () => {
  const writes = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const writer = createCheckpointWriter(async ms => { writes.push(ms); await gate; });
  const first = writer.save(15);
  await Promise.resolve();
  writer.save(30);
  const leave = writer.save(8.125);
  assert.equal(first, leave);
  assert.deepEqual(writes, [15000]);
  release();
  await leave;
  assert.deepEqual(writes, [15000, 8125]);
});

test("skip invalid, subsecond and redundant writes; a failure is retryable", async () => {
  const writes = [];
  const writer = createCheckpointWriter(async ms => {
    writes.push(ms);
    if (writes.length === 1) throw new Error("offline");
  });
  for (const time of [NaN, Infinity, 0.99, 2]) await writer.save(time);
  assert.equal(writer.hasSaved(), false);
  for (const time of [2, 2, 2.25, 3]) await writer.save(time);
  assert.equal(writer.hasSaved(), true);
  assert.deepEqual(writes, [2000, 2000, 3000]);
});

test("different viewer/episode writers do not suppress each other", async () => {
  const writes = [];
  const a = createCheckpointWriter(async ms => writes.push(["a", ms]));
  const b = createCheckpointWriter(async ms => writes.push(["b", ms]));
  await Promise.all([a.save(5), b.save(5)]);
  assert.deepEqual(writes, [["a", 5000], ["b", 5000]]);
});
