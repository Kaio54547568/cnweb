const assert = require('node:assert/strict');
const test = require('node:test');
const { createCueClock } = require('../dist/test/cue-timing');
const { endpoints } = require('../dist/test/api');

const cues = [{ seconds: 0, endSeconds: 1 }, { seconds: 1, endSeconds: 2 }];

test('adjacent subtitles pause on the line just completed, once per crossing', () => {
  const sample = createCueClock();
  assert.deepEqual(sample(cues, 0.8, true, true, 1), { index: 0, pause: false });
  assert.deepEqual(sample(cues, 1.05, true, true, 1), { index: 0, pause: true, holding: true });
  assert.deepEqual(sample(cues, 1.05, false, true, 1), { index: 0, pause: false, holding: true });
  assert.deepEqual(sample(cues, 1.05, true, true, 1), { index: 0, pause: false, holding: true });
  assert.deepEqual(sample(cues, 1.3, true, true, 1), { index: 1, pause: false });
  sample(cues, 1.8, true, true, 1);
  assert.deepEqual(sample(cues, 2, true, true, 1), { index: 1, pause: true, holding: true });
});

test('seeks, resuming a checkpoint, changing offset and non-playing samples do not trigger pauses', () => {
  const sample = createCueClock();
  sample(cues, 0.8, true, true, 1);
  assert.deepEqual(sample(cues, 1.05, true, true, 1, true), { index: 1, pause: false });
  assert.equal(sample(cues, 0.1, true, true, 1).pause, false);
  assert.equal(sample(cues, 1.1, true, true, 1).pause, false);
  sample(cues, 0.8, true, true, 1, true);
  assert.equal(sample(cues, 1.05, false, true, 1).pause, false);
  sample(cues, 0.8, true, false, 1);
  assert.equal(sample(cues, 1.05, true, false, 1).pause, false);
  sample(cues, 0.8, true, true, 1);
  assert.equal(sample(cues, 1.05, true, true, 1).pause, true);
});

const rapid = [
  { seconds: 0, endSeconds: 1 },
  { seconds: 1, endSeconds: 1.1 },
  { seconds: 1.1, endSeconds: 1.18 },
  { seconds: 1.18, endSeconds: 3 },
];

test('each short line crossed in one tick gets one pause, even after the player drifts while stopping', () => {
  const sample = createCueClock();
  sample(rapid, 0.95, true, true, 2);
  for (const [index, time] of [1.2, 1.7, 2.2].entries()) {
    const result = sample(rapid, time, true, true, 2);
    assert.equal(result.index, index);
    assert.equal(result.pause, true);
    assert.equal(result.holding, true);
    const stopped = sample(rapid, time + 0.01, false, true, 2);
    assert.equal(stopped.index, index);
    assert.equal(stopped.pause, false);
    assert.equal(stopped.holding, true);
    assert.equal(sample(rapid, time + 0.01, true, true, 2).pause, false);
  }
  assert.deepEqual(sample(rapid, 2.5, true, true, 2), { index: 3, pause: false });
  assert.equal(sample(rapid, 3, true, true, 2).pause, true);
});

test('resume drains every crossed cue at a fixed segment end before allowing replay', () => {
  const sample = createCueClock();
  const list = rapid.slice(0, 3);
  sample(list, 0.95, true, true, 1);
  const stopped = [sample(list, 1.2, true, true, 1).index];
  for (let i = 0; i < 4; i++) {
    assert.equal(sample(list, 1.2, false, true, 1).pause, false);
    const next = sample(list, 1.2, 'resume', true, 1);
    if (!next.pause) break;
    stopped.push(next.index);
  }
  assert.deepEqual(stopped, [0, 1, 2]);
  assert.equal(sample(list, 1.2, 'resume', true, 1).pause, false);
  sample(list, 0, true, true, 1, true);
  assert.equal(sample(list, 0, 'resume', true, 1).pause, false);
});

test('resume respects a seek, auto-pause off and the start of a still-playing cue', () => {
  for (const [time, enabled, seek] of [[1.2, false, false], [1.2, true, true], [1.05, true, false]]) {
    const sample = createCueClock();
    sample(rapid, 0.95, true, true, 1);
    assert.equal(sample(rapid, time, true, true, 1).pause, true);
    assert.equal(sample(rapid, time, 'resume', enabled, 1, seek).pause, false);
  }
});

test('seeking, a large time jump or disabling auto-pause discards pending short lines', () => {
  for (const [time, autoPause, seek] of [[1.3, true, true], [2, true, false], [1.2, false, false]]) {
    const sample = createCueClock();
    sample(rapid, 0.95, true, true, 1);
    assert.equal(sample(rapid, 1.2, true, true, 1).pause, true);
    assert.deepEqual(sample(rapid, time, true, autoPause, 1, seek), { index: 3, pause: false });
    assert.deepEqual(sample(rapid, time + 0.1, true, true, 1), { index: 3, pause: false });
  }
});

test('a short cue entirely between ticks at double speed still pauses', () => {
  const sample = createCueClock();
  const list = [{ seconds: 1, endSeconds: 1.1 }, { seconds: 1.2, endSeconds: 2 }];
  assert.deepEqual(sample(list, 0.8, true, true, 2), { index: -1, pause: false });
  assert.deepEqual(sample(list, 1.3, true, true, 2), { index: 0, pause: true, holding: true });
  assert.deepEqual(sample([], 1.3, true, true, 2, true), { index: -1, pause: false });
});

// Run player event handlers without a network connection or media decoder.
function loadPlayer(name, window = {}) {
  const ts = require('typescript');
  const source = require('node:fs').readFileSync(require.resolve('../figma-ui/components/' + name + '.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  const react = { memo: component => component, useEffect: effect => effect(),
    useRef: current => ({ current: current ?? { appendChild() {} } }) };
  const exports = {};
  new Function('exports', 'require', 'window', 'document', outputText)(
    exports, id => id === 'react' ? react : require(id), window, { createElement: () => ({}) });
  return exports[name];
}

async function fakeYouTube({ segmentStart = 10, segmentEnd = 25, startSeconds = 0, rate = 1 } = {}) {
  let vars;
  let events, tick, controls;
  let state = -1;
  let raw = 0;
  const seeks = [];
  const calls = [];
  const player = loadPlayer('YouTubePlayer', {
    location: { origin: 'https://example.test' },
    setInterval(handler) { tick = handler; return 1; },
    YT: { Player: class {
      constructor(_, options) { events = options.events; vars = options.playerVars; }
      getPlayerState() { return state; }
      getCurrentTime() { return raw; }
      getPlaybackRate() { return rate; }
      seekTo(target) { seeks.push(target); }
      playVideo() {}
      pauseVideo() {}
    } },
  });
  player({ segmentStart, segmentEnd, startSeconds, onReady: value => { controls = value; },
    onTime: (...args) => calls.push(args), onPlayingChange() {}, onError: assert.fail });
  await Promise.resolve();
  events.onReady();
  return {
    calls, seeks, controls, vars,
    sample(time, nextState = 1) {
      raw = time;
      if (nextState !== state) events.onStateChange({ data: state = nextState });
      tick();
    },
  };
}

test('a late iframe, buffering or a superseded seek cannot flash an old subtitle', async () => {
  const { calls, seeks, controls, sample } = await fakeYouTube();
  sample(0, -1);
  sample(0, 5);
  sample(10.25);
  controls.seek(4);
  sample(10.25);
  sample(0, 3);
  controls.seek(7);
  sample(14);
  sample(17);
  sample(17.1);
  assert.deepEqual(seeks, [14, 17]);
  assert.deepEqual(calls, [[0.25, false], [4, true], [7, true], [7, true], [17.1 - 10, false]]);
});

test('replaying a cue from the end does not issue a second seek to the start', async () => {
  const { seeks, controls, sample, calls } = await fakeYouTube();
  sample(25, 2);
  controls.seek(4);
  controls.play();
  sample(25, 0);
  sample(14.25);
  sample(25, 0); // A second delayed end after the first accepted timestamp.
  sample(14.35);
  assert.deepEqual(seeks, [14]);
  assert.deepEqual(calls, [[15, false], [4, true], [4.25, true], [14.35 - 10, false]]);
});

test('Kaiju 6: a brief clock correction cannot reverse #36 to #35 on buffer or pause', async () => {
  for (const state of [1, 2, 3]) {
    const { calls, sample } = await fakeYouTube({ segmentStart: 0, segmentEnd: null });
    sample(132.21);
    if (state === 3) sample(0, 3);
    sample(132.15, state === 2 ? 2 : 1);
    sample(132.24);
    assert.deepEqual(calls.map(([seconds]) => seconds), [132.21, 132.24]);
  }
});

test('stable native scrubs work both ways, including a short paused scrub after buffering', async (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const { calls, sample } = await fakeYouTube();
  sample(12);
  sample(11.95);
  sample(0, 3);
  sample(11.95, 2);
  now = 80;
  sample(11.95, 2);
  assert.deepEqual(calls, [[2, false]]);
  now = 400;
  sample(11.95, 2);
  now = 1000;
  sample(10.5);
  now = 1080;
  sample(10.58);
  now = 1160;
  sample(10.66);
  now = 1700;
  sample(19);
  now = 1860;
  sample(19.16);
  assert.deepEqual(calls, [[2, false], [11.95 - 10, true], [10.66 - 10, true], [19.16 - 10, true]]);
});

test('Kaiju 6: advancing stale bursts cannot move the panel from #33 back to #3 or #32', async (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  for (const [origin, target] of [[9.8, 125.47], [125.47, 9.8]]) {
    const { calls, controls, sample } = await fakeYouTube({ segmentStart: 0, segmentEnd: null });
    now = 0;
    sample(origin);
    controls.seek(target);
    now = 80;
    sample(target);
    now = 550;
    sample(origin + 0.02);
    for (now = 630; now <= 790; now += 80) sample(origin + 0.10);
    sample(target + 0.48);
    assert.deepEqual(calls, [[origin, false], [target, true], [target, true], [target + 0.48, false]]);
  }
  const { calls, sample } = await fakeYouTube({ segmentStart: 0, segmentEnd: null });
  now = 0;
  sample(125.55);
  sample(0, 3);
  now = 80;
  sample(122);
  now = 160;
  sample(122.08);
  now = 240;
  sample(125.79);
  now = 320;
  sample(125.87);
  assert.deepEqual(calls, [[125.55, false], [125.79, false], [125.87, false]]);
});

test('Kaiju 6: repeated stale paused values after buffering do not reverse #36 to #35', async (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const { calls, sample } = await fakeYouTube({ segmentStart: 0, segmentEnd: null });
  sample(132.21);
  sample(0, 3);
  now = 80;
  sample(132.15, 2);
  now = 160;
  sample(132.15, 2);
  now = 240;
  sample(132.24);
  assert.deepEqual(calls, [[132.21, false], [132.24, false]]);
});

test('a cached iframe clock accepts the first real 320ms or 500ms update without an extra poll', async (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  for (const rate of [0.5, 1, 1.5, 2]) {
    for (const cadence of [320, 500]) {
      const { calls, sample } = await fakeYouTube({ segmentStart: 0, segmentEnd: null, rate });
      for (now = 0; now <= 2400; now += 80) {
        const reported = 939.82 + Math.floor(now / cadence) * cadence / 1000 * rate;
        sample(reported);
        assert.deepEqual(calls.at(-1), [reported, false]);
      }
    }
  }
});

test('a slow seek does not trust the first old timestamp on timeout', async (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const { calls, controls, sample } = await fakeYouTube({ segmentStart: 0, segmentEnd: null });
  sample(9.8);
  controls.seek(125.47);
  sample(0, 3);
  now = 1600;
  sample(9.8);
  now = 1680;
  sample(9.88);
  now = 1760;
  sample(125.55);
  assert.deepEqual(calls, [[9.8, false], [125.47, true], [125.55, true]]);
});

test('late samples on either side of a settled seek cannot flash the old line', async () => {
  const { calls, controls, sample } = await fakeYouTube({ segmentStart: 0, segmentEnd: null });
  sample(125.8);
  controls.seek(130.99);
  sample(131);
  sample(125.8);
  sample(125.8);
  sample(131.1);
  controls.seek(125.47);
  sample(125.5);
  sample(131.1, 2);
  sample(131.1, 2);
  sample(125.58);
  assert.deepEqual(calls.map(([seconds]) => seconds), [125.8, 130.99, 131, 131.1, 125.47, 125.5, 125.58]);
});

test('a short explicit backward seek wins over the paused position immediately', async () => {
  const { calls, controls, sample } = await fakeYouTube({ segmentStart: 0, segmentEnd: null });
  sample(132.21, 2);
  controls.seek(132.15);
  sample(132.21, 2);
  sample(132.15, 2);
  assert.deepEqual(calls, [[132.21, false], [132.15, true], [132.15, true]]);
});

test('a stale zero after buffering cannot rewind a segment; start and replay stay relative', async () => {
  const { vars, calls, controls, seeks, sample } = await fakeYouTube({ startSeconds: 4 });
  assert.equal(vars.start, 14);
  sample(14);
  sample(0, 3);
  sample(0);
  sample(14.1);
  assert.deepEqual(calls.map(([seconds]) => seconds), [4, 14.1 - 10]);
  assert.deepEqual(seeks, []);
  sample(25, 0);
  controls.play();
  sample(10);
  assert.deepEqual(seeks, [10]);
  assert.equal(calls.at(-1)[0], 0);
});

test('a late first playing sample does not freeze a cue for the full seek timeout', async (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const { calls, controls, sample } = await fakeYouTube();
  controls.seek(7);
  now = 400;
  sample(17.4);
  assert.deepEqual(calls, [[7, true], [17.4 - 10, true]]);
});

test('a keyframe seek eventually defers to real media time even if it misses the target', async (t) => {
  const { calls, controls, sample } = await fakeYouTube();
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  controls.seek(7);
  sample(16);
  now = 1600;
  sample(16.25, 2);
  assert.deepEqual(calls, [[7, true]]);
  now = 2000;
  sample(16.25, 2);
  assert.deepEqual(calls, [[7, true], [6.25, true]]);
});

test('YouTube ending between polls delivers the final segment time before playback stops', async () => {
  let events;
  const player = loadPlayer('YouTubePlayer', {
    location: { origin: 'https://example.test' },
    YT: { Player: class { constructor(_, options) { events = options.events; } } },
  });
  const calls = [];
  player({ segmentStart: 10, segmentEnd: 12, onTime: (...args) => calls.push(args),
    onPlayingChange: value => calls.push(value), onError: assert.fail });
  await Promise.resolve();
  events.onStateChange({ data: 0 });
  assert.deepEqual(calls, [[2, false, 'ended'], false]);
});

test('clamping licensed media keeps pending pauses but a user seek resets them', () => {
  const calls = [];
  const { props } = loadPlayer('LicensedMediaPlayer')({
    segmentStart: 10, segmentEnd: 12, onTime: (...args) => calls.push(args),
  });
  const event = { currentTarget: { currentTime: 12.1, seeking: false, pause() {} } };
  props.onTimeUpdate(event);
  assert.equal(event.currentTarget.currentTime, 12);
  props.onSeeking(event);
  props.onSeeked(event);
  assert.deepEqual(calls, [[2, false, 'ended']]);
  event.currentTarget.currentTime = 11;
  props.onSeeking(event);
  assert.deepEqual(calls.at(-1), [1, true]);
});

function mockRoute(t) {
  // Exercise the actual route handler without starting Auth.js or a backend.
  const ts = require('typescript');
  const source = require('node:fs').readFileSync(require.resolve('../app/api/v1/[...path]/route.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const origin = 'https://example.test';
  const accountB = crypto.randomUUID();
  const upstream = t.mock.fn(async () => new Response(null, { status: 204 }));
  const imports = {
    '@/auth': { auth: async () => ({ accountId: accountB }) },
    '@/lib/backend': { backendFetch: upstream },
    '@/lib/login-rate': {},
    '@/lib/local-catalog': { publicCatalogUrl: () => null },
  };
  const route = {};
  new Function('exports', 'require', 'process', outputText)(route, (name) => imports[name], { env: { AUTH_URL: origin } });
  t.mock.method(global, 'fetch', async (path, options) => {
    const request = new Request(origin + path, { ...options, headers: { ...options.headers, origin } });
    const params = Promise.resolve({ path: path.slice('/api/v1/'.length).split('/').map(decodeURIComponent) });
    return route[options.method](request, { params });
  });
  return { upstream, accountB };
}

test('approval DELETE forwards the exact draft ID without changing other DELETE requests', async (t) => {
  const { upstream } = mockRoute(t);
  const episode = crypto.randomUUID();
  const draftId = crypto.randomUUID();
  const url = '/api/v1/editorial/episodes/' + episode;
  const options = { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ draftId }) };
  assert.equal((await fetch(url + '/approval', options)).status, 204);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(upstream.mock.calls[0].arguments[1].body)), { draftId });
  assert.equal((await fetch(url + '/publication', { method: 'DELETE' })).status, 204);
  assert.equal(upstream.mock.calls[1].arguments[1].body, undefined);
});

test('a stale tab cannot save bookmarks or a checkpoint under the new session', async (t) => {
  const { upstream, accountB } = mockRoute(t);
  const accountA = crypto.randomUUID();
  const episode = crypto.randomUUID();
  const conflict = { status: 409, code: 'ACCOUNT_CHANGED' };
  await assert.rejects(endpoints.saveCheckpoint(episode, 5000, accountA), conflict);
  await assert.rejects(endpoints.saveBookmark({ entryId: 'jmdict:123' }, accountA), conflict);
  await assert.rejects(endpoints.removeBookmark('word:jmdict:123', accountA), conflict);
  assert.equal(upstream.mock.callCount(), 0);
  await endpoints.saveCheckpoint(episode, 1000, accountB);
  assert.equal(upstream.mock.callCount(), 1);
  assert.equal(upstream.mock.calls[0].arguments[1].accountId, accountB);
});
