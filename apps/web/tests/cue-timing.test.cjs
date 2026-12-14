const assert = require('node:assert/strict');
const test = require('node:test');
const { createCueClock, visibleCueRows } = require('../dist/test/cue-timing');

const cues = [
  { seconds: 273.12, endSeconds: 274.46 },
  { seconds: 273.34, endSeconds: 274.50 },
];

test('both concurrent cues stay visible until their own exclusive ends', () => {
  const sample = createCueClock();
  const rows = (t, seek = false) => visibleCueRows(cues, t, sample(cues, t, true, false, 1, seek));
  assert.deepEqual(rows(273.119), []);
  assert.deepEqual(rows(273.120), [0]);
  assert.deepEqual(rows(273.340), [0, 1]);
  assert.deepEqual(rows(274.459), [0, 1]);
  assert.deepEqual(rows(274.460), [1]);
  assert.deepEqual(rows(274.500), []);
  assert.deepEqual(rows(273.350, true), [0, 1]);
  assert.deepEqual(rows(273.130, true), [0]);
});

test('a long line survives nested speakers, simultaneous starts and adjacent ends', () => {
  const list = [
    { seconds: 1, endSeconds: 8 },
    { seconds: 1, endSeconds: 3 },
    { seconds: 2, endSeconds: 4 },
    { seconds: 4, endSeconds: 5 },
    { seconds: 8, endSeconds: 9 },
  ];
  const sample = createCueClock();
  const rows = t => visibleCueRows(list, t, sample(list, t, true, false, 1));
  assert.deepEqual(rows(1), [0, 1]);
  assert.deepEqual(rows(2), [0, 1, 2]);
  assert.deepEqual(rows(3), [0, 2]);
  assert.deepEqual(rows(4), [0, 3]);
  assert.deepEqual(rows(5), [0]);
  assert.deepEqual(rows(8), [4]);
  assert.deepEqual(rows(9), []);
});

test('auto-pause holds each overlapping line once, even when both ends cross in one sample', () => {
  const sample = createCueClock();
  sample(cues, 274.43, true, true, 1);
  const first = sample(cues, 274.51, true, true, 1);
  assert.equal(first.pause, true);
  assert.deepEqual(visibleCueRows(cues, 274.51, first), [0]);
  assert.deepEqual(sample(cues, 274.51, false, true, 1), { index: 0, pause: false, holding: true });
  assert.deepEqual(sample(cues, 274.51, 'resume', true, 1), { index: 1, pause: true, holding: true });
  assert.equal(sample(cues, 274.51, 'resume', true, 1).pause, false);
});

test('nested cues pause in end order and a different transcript clears pending holds', () => {
  const nested = [{ seconds: 1, endSeconds: 2.05 }, { seconds: 1.5, endSeconds: 2 }];
  const sample = createCueClock();
  sample(nested, 1.98, true, true, 1);
  assert.deepEqual(sample(nested, 2.1, true, true, 1), { index: 1, pause: true, holding: true });
  assert.deepEqual(sample(nested, 2.1, 'resume', true, 1), { index: 0, pause: true, holding: true });
  assert.deepEqual(sample([], 2.1, 'resume', true, 1), { index: -1, pause: false });
});
