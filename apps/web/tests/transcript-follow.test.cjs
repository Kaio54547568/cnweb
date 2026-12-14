const assert = require('node:assert/strict');
const test = require('node:test');
const { followTranscript } = require('../dist/test/transcript-follow');

function setup(t, reducedMotion = false) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  global.window = { setTimeout, clearTimeout, matchMedia: () => ({ matches: reducedMotion }) };
  let resize;
  global.ResizeObserver = class {
    constructor(callback) { resize = callback; }
    observe() {}
    disconnect() { resize = null; }
  };
  const calls = [];
  const box = Object.assign(new EventTarget(), {
    clientTop: 1, clientHeight: 500, scrollHeight: 25000, scrollTop: 0,
    getBoundingClientRect: () => ({ top: 200 }),
    scrollTo(options) {
      calls.push(options);
      this.scrollTop = options.top;
      this.dispatchEvent(new Event('scroll'));
    },
  });
  const row = top => ({ offsetHeight: 100, getBoundingClientRect: () => ({ top: 201 + top - box.scrollTop }) });
  const controller = followTranscript(box, {});
  t.after(() => {
    controller.dispose();
    delete global.window;
    delete global.ResizeObserver;
  });
  return { box, row, calls, controller, resize: () => resize?.(), tick: ms => t.mock.timers.tick(ms) };
}

test('browser reflow and smooth scroll never masquerade as manual input at a block boundary', t => {
  const { box, row, controller, calls, tick, resize } = setup(t);
  controller.show(row(3100));
  assert.deepEqual(calls.at(-1), { top: 2900, behavior: 'instant' });
  tick(750);
  box.scrollTop = 0;
  box.dispatchEvent(new Event('scroll'));
  tick(150);
  assert.equal(box.scrollTop, 2900);
  controller.show(row(3200));
  assert.equal(calls.length, 2); // The next line is already safely in view.
  controller.show(row(3350));
  assert.deepEqual(calls.at(-1), { top: 3150, behavior: 'smooth' });
  box.clientHeight = 400;
  resize();
  tick(150);
  assert.equal(box.scrollTop, 3150); // Still visible after a moderate resize.
  box.clientHeight = 240;
  resize();
  tick(150);
  assert.equal(box.scrollTop, 3280);
});

test('manual scroll pauses follow, then recenters the newest row without a new cue', t => {
  const { box, row, controller, tick } = setup(t);
  controller.show(row(7200));
  box.dispatchEvent(new Event('wheel'));
  box.scrollTop = 0;
  tick(600);
  box.dispatchEvent(new Event('scroll'));
  controller.show(row(7500));
  tick(2999);
  assert.equal(box.scrollTop, 0);
  tick(1);
  assert.equal(box.scrollTop, 7300);
});

test('reduced motion, endpoint clamping and tab teardown never scroll the page or a detached list', t => {
  const { box, row, controller, tick, calls } = setup(t, true);
  controller.show(row(0));
  assert.equal(calls.length, 0);
  controller.show(row(440));
  assert.deepEqual(calls.at(-1), { top: 240, behavior: 'instant' });
  controller.show(row(24900));
  assert.equal(box.scrollTop, 24500);
  box.dispatchEvent(new Event('touchmove'));
  controller.show(row(900));
  controller.dispose();
  tick(4000);
  assert.equal(box.scrollTop, 24500);
});

test('manual reading is not interrupted while paused or in a gap, even after resize', t => {
  const { box, row, controller, tick, resize } = setup(t);
  controller.show(row(7200), false);
  box.dispatchEvent(new Event('wheel'));
  box.scrollTop = 7800;
  tick(4000);
  resize();
  tick(300);
  assert.equal(box.scrollTop, 7800);
  controller.show(undefined, true, row(7200));
  box.dispatchEvent(new Event('touchmove'));
  box.scrollTop = 8200;
  tick(4000);
  assert.equal(box.scrollTop, 8200);
  controller.show(row(7400), true);
  assert.equal(box.scrollTop, 7200);
});

test('seek cancels a pending manual hold without scrolling to the previous cue', t => {
  const { box, row, controller, tick, calls } = setup(t);
  controller.show(row(7200), false);
  box.dispatchEvent(new Event('wheel'));
  box.scrollTop = 7900;
  controller.resume();
  controller.resume();
  assert.equal(calls.length, 1);
  controller.show(row(12000), false);
  assert.equal(box.scrollTop, 11800);
  tick(4000);
  assert.equal(calls.length, 2);
  box.dispatchEvent(new Event('wheel'));
  box.scrollTop = 12400;
  controller.resume(); // Replay of the same row may not trigger show().
  tick(150);
  assert.equal(box.scrollTop, 11800);
});

test('gap anchors restore context on open only, never on later silent intervals', t => {
  const { box, row, controller, tick, calls } = setup(t);
  controller.show(undefined, true, row(7000));
  assert.equal(box.scrollTop, 6800);
  controller.show(undefined, true, row(11000));
  tick(200);
  assert.equal(calls.length, 1);
  controller.show(row(11000), true);
  assert.equal(box.scrollTop, 10800);
});

test('large rows align to the first readable line, not their midpoint', t => {
  const { box, row, controller, tick } = setup(t);
  controller.show({ ...row(8500), offsetHeight: 800 });
  tick(200);
  assert.equal(box.scrollTop, 8500);
});
