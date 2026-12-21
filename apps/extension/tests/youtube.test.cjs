const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");
const path = require("node:path");

const flush = () => new Promise((resolve) => setImmediate(resolve));
const vtt = "WEBVTT\n\n00:00.000 --> 00:02.000\nXin chào\n";

function player(translate, online = false, settings = { serverMode: "direct" }) {
  let keydown, settingsChanged, shadow;
  const alarms = [];
  const nodes = {}, listeners = new Set(), intervals = {}, calls = [];
  const element = () => ({
    style: { setProperty() {} }, classList: { add() {}, toggle() {} }, firstChild: {},
    setAttribute() {}, querySelectorAll() { return []; }, handlers: {}, setPointerCapture() {},
    addEventListener(type, fn) { this.handlers[type] = fn; }, removeEventListener() {},
    getBoundingClientRect() {
      const [left, top, width, height] = ["left", "top", "width", "height"].map(k => parseFloat(this.style[k]));
      return { left, top, width, height, right: left + width, bottom: top + height };
    },
    querySelector(selector) { if (selector === ".root") return this; },
    attachShadow() { shadow = this; return this; },
    getElementById(id) { return nodes[id] ||= element(); },
    get value() { return this.innerHTML; },
  });
  const events = {};
  const video = {
    ...element(), currentTime: 0.5, paused: false, stops: 0,
    addEventListener(type, fn) { events[type] = fn; },
    pause() { this.paused = true; this.stops++; },
    async play() { this.paused = false; events.play(); },
    seek(time) { this.currentTime = time; events.seeking(); },
  };
  const location = new URL("https://www.youtube.com/watch?v=abcdefghijk");
  const window = {
    addEventListener(type, fn) { if (type === "message") listeners.add(fn); if (type === "keydown") keydown = fn; },
    removeEventListener(type, fn) { listeners.delete(fn); },
    postMessage({ __cnweb, reqId, target }) {
      const data = __cnweb === "get-tracks"
        ? { __cnweb: "tracks", reqId, videoId: location.searchParams.get("v"),
            tracks: [{ lang: "ja", kind: "asr", baseUrl: "/api/timedtext" }] }
        : { __cnweb: "subs", reqId, body: target ? "" : vtt };
      queueMicrotask(() => listeners.forEach((fn) => fn({ source: window, data })));
    },
  };
  const context = vm.createContext({
    ResizeObserver: class {
      constructor(callback) { this.callback = callback; }
      observe(target) { target.resize = this.callback; }
    },
    window, location, URL, AbortSignal, clearTimeout, innerWidth: 1280, innerHeight: 800,
    document: { createElement: element, documentElement: { appendChild() {} },
      querySelector: () => video, addEventListener() {} },
    chrome: {
      storage: { sync: { get(key, cb) { queueMicrotask(() => cb({ settings })); }, set({ settings }) { settingsChanged({ settings: { newValue: settings } }); } },
        local: { get() {}, set() {}, remove() {} }, onChanged: { addListener(fn) { settingsChanged = fn; } } },
      runtime: { getURL: path => "chrome-extension://test/" + path, onMessage: { addListener() {} }, sendMessage({ path }, reply) {
        calls.push(path);
        if (!online) return reply({ ok: false });
        reply({ ok: true, data: path.startsWith("/api/resolve") ? { exists: true, videoId: "saved" }
          : { cues: [{ start: 0, end: 2, text: "Đã lưu" }] } });
      } },
    },
    setTimeout(fn, ms) { if (fn.name === "tick") return alarms.push({ fn, ms }); if (ms === 400) return queueMicrotask(fn); return setTimeout(fn, ms).unref(); },
    setInterval(fn, ms) { intervals[ms] = fn; },
    fetch: async (url) => ({ ok: true, text: () => url.searchParams.has("tlang") ? translate()
      : JSON.stringify({ events: [{ tStartMs: 0, dDurationMs: 2000, segs: [{ utf8: "こんにちは" }] },
        { tStartMs: 2000, dDurationMs: 2000, segs: [{ utf8: "次" }] }] }) }),
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../shared/server.js"), "utf8"), context);
  for (const name of ["render", "content"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../content", name + ".js"), "utf8"), context);
  }
  return { nodes, calls, location, keydown, video, alarms,
    click(act) {
      return shadow.handlers.click({ target: { closest: selector => selector === "[data-act]" ? { dataset: { act } } : null } });
    },
    configure(settings) { settingsChanged({ settings: { newValue: { serverMode: "direct", ...settings } } }); },
    tick: intervals[80], scan: intervals[1000] };
}

test("default Kotoba mode can play YouTube captions without sending the video ID to Kotoba", async () => {
  const p = player(() => vtt, false, {});
  await flush();
  assert.match(p.nodes.body.innerHTML, /Tìm trên Kotoba/);
  assert.match(p.nodes.body.innerHTML, /data-act="youtube"/);
  await p.click("youtube");
  await flush();
  assert.match(p.nodes.body.innerHTML, /こんにちは.*Xin chào/s);
  assert.deepEqual(p.calls, []);
});

test("offline server: display synchronized original and YouTube translation without submitting jobs", async () => {
  const p = player(() => vtt);
  await flush();
  p.tick();
  assert.match(p.nodes.body.innerHTML, /こんにちは.*Xin chào/s);
  assert.match(p.nodes.subText.innerHTML, /こんにちは.*Xin chào/s);
  assert.equal(p.calls.length, 1);
  assert.match(p.calls[0], /^\/api\/resolve/);
});

test("unavailable translation leaves the original readable", async () => {
  const p = player(() => "");
  await flush();
  assert.match(p.nodes.body.innerHTML, /こんにちは/);
  assert.match(p.nodes.sub2.textContent, /Chỉ có phụ đề gốc/);
});

test("late translation cannot overwrite the next video", async () => {
  let finish;
  const p = player(() => finish ? "" : new Promise((resolve) => { finish = resolve; }));
  await flush();
  p.location.search = "?v=next";
  p.scan();
  await flush();
  finish(vtt);
  await flush();
  assert.doesNotMatch(p.nodes.body.innerHTML, /Xin chào/);
});

test("saved server transcript takes priority", async () => {
  const p = player(null, true);
  await flush();
  assert.match(p.nodes.body.innerHTML, /Đã lưu/);
  assert.equal(p.calls[1], "/api/videos/saved");
});

test("player cache keeps originals and Vietnamese auto-translations separate", async () => {
  let receive;
  const replies = [];
  const window = {
    ytInitialPlayerResponse: { videoDetails: { videoId: "first" } },
    addEventListener(type, fn) { if (type === "message") receive = fn; },
    postMessage(data) { replies.push(data.body); },
    fetch: async (url) => ({ clone: () => ({ text: async () => url.includes("tlang=vi") ? "vi" : "ja" }) }),
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../content/yt-main.js"), "utf8"), {
    window, URL, location: new URL("https://www.youtube.com/"), document: { getElementById: () => null },
    XMLHttpRequest: class {},
  });
  const url = "/api/timedtext?v=first&lang=ja&kind=asr";
  await window.fetch(url);
  await window.fetch(url + "&tlang=vi");
  await flush();
  for (const target of ["", "vi"]) {
    await receive({ source: window, data: { __cnweb: "capture-subs", videoId: "first", lang: "ja", kind: "asr", target } });
  }
  assert.deepEqual(replies, ["ja", "vi"]);
});

test("Alt+S hides and restores the overlay while keeping the transcript", async () => {
  const p = player(() => vtt);
  await flush();
  p.tick();
  const shortcut = { altKey: true, code: "KeyS", preventDefault() {}, stopPropagation() {} };
  p.keydown(shortcut);
  assert.equal(p.nodes.subText.innerHTML, "");
  assert.match(p.nodes.body.innerHTML, /こんにちは/);
  p.keydown(shortcut);
  assert.match(p.nodes.subText.innerHTML, /Xin chào/);
});

test("pause once per cue across adjacent lines and hold the completed line", async () => {
  const p = player(() => vtt);
  await flush();
  p.configure({ autoPause: "each" });
  p.video.currentTime = 1.8;
  p.tick();
  assert.equal(p.video.stops, 0);
  p.video.currentTime = 2.05;
  p.tick();
  assert.equal(p.video.stops, 1);
  assert.match(p.nodes.subText.innerHTML, /こんにちは.*Đã dừng/s);
  p.video.play();
  p.tick();
  assert.equal(p.video.stops, 1);
  assert.match(p.nodes.subText.innerHTML, /次/);
  p.video.currentTime = 4;
  p.tick();
  assert.equal(p.video.stops, 2);
});

test("hiding subtitles preserves auto-pause and seeking resets the boundary", async () => {
  const p = player(() => vtt);
  await flush();
  p.configure({ autoPause: "each", subOn: false });
  p.tick();
  p.video.seek(2.5);
  p.tick();
  assert.equal(p.video.stops, 0);
  p.video.currentTime = 4.01;
  p.tick();
  assert.equal(p.video.stops, 1);
  assert.equal(p.nodes.subText.innerHTML, "");
  p.video.seek(3.5);
  p.video.play();
  p.tick();
  p.video.currentTime = 4.01;
  p.tick();
  assert.equal(p.video.stops, 2);
  p.configure({ autoPause: "off" });
  p.video.seek(1.5);
  p.video.play();
  p.tick();
  p.video.currentTime = 2.1;
  p.tick();
  assert.equal(p.video.stops, 2);
});

test("R replays the paused line even when the overlay is hidden, then pauses again", async () => {
  const p = player(() => vtt);
  await flush();
  p.configure({ autoPause: "each", subOn: false });
  p.tick();
  p.video.currentTime = 2.05;
  p.tick();
  assert.match(p.nodes.position.textContent, /Nghe lại/);
  const key = { key: "r", preventDefault() {}, stopPropagation() {} };
  p.keydown({ ...key, composedPath: () => [{ isContentEditable: true }] });
  assert.equal(p.video.paused, true);
  p.keydown(key);
  assert.equal(p.video.paused, false);
  assert.equal(p.video.currentTime, 0.01);
  p.tick();
  p.video.currentTime = 2.02;
  p.tick();
  assert.equal(p.video.stops, 2);
});

test("panel resizes from corners, stays on screen and resets", async () => {
  const p = player(() => vtt);
  await flush();
  const panel = p.nodes.panel;
  const bounds = () => panel.getBoundingClientRect();
  function drag(edge, x, y) {
    const target = { closest: selector => selector === "[data-edge]" && edge ? { dataset: { edge } } : selector === "#head" ? {} : null };
    panel.handlers.pointerdown({ target, pointerId: 1, button: 0, isPrimary: true, clientX: 0, clientY: 0, preventDefault() {} });
    panel.handlers.pointermove({ pointerId: 1, clientX: x, clientY: y });
    panel.handlers.lostpointercapture({ pointerId: 1 });
  }
  const start = bounds();
  drag("sw", -120, 40);
  assert.equal(bounds().width, start.width + 120);
  assert.equal(bounds().right, start.right);
  assert.equal(bounds().height, start.height + 40);
  drag("se", -900, -900);
  assert.equal(bounds().width, 300);
  assert.equal(bounds().height, 320);
  drag(null, 2000, 2000);
  assert.equal(bounds().bottom, 800);
  assert.equal(bounds().right, 1280);
  p.nodes.resetPanel.handlers.click();
  assert.deepEqual(bounds(), start);
});

test("pause before the next line at different playback speeds without pausing during buffering", async () => {
  for (const rate of [0.5, 1, 1.5, 2]) {
    const p = player(() => vtt);
    await flush();
    p.configure({ autoPause: "each" });
    p.video.playbackRate = rate;
    p.video.currentTime = 1.85 - rate * 0.06;
    p.tick();
    const alarm = p.alarms.pop();
    assert.equal(Math.round(alarm.ms), 60);
    alarm.fn();
    assert.equal(p.video.stops, 0);
    p.video.currentTime = 1.85;
    p.alarms.pop().fn();
    assert.equal(p.video.stops, 1);
    p.video.play();
    p.video.currentTime = 1.95;
    p.tick();
    assert.equal(p.video.stops, 1);
  }
});

test("adjusting the pause lead does not shift the subtitles or shorten the last line", async () => {
  const p = player(() => vtt);
  await flush();
  p.configure({ autoPause: "each", pauseLeadMs: 250 });
  p.video.currentTime = 1.75;
  p.tick();
  assert.equal(p.video.stops, 1);
  p.video.play();
  p.video.currentTime = 1.99;
  p.tick();
  assert.match(p.nodes.subText.innerHTML, /こんにちは/);
  p.video.currentTime = 3.99;
  p.tick();
  assert.equal(p.video.stops, 1);
  p.video.currentTime = 4;
  p.tick();
  assert.equal(p.video.stops, 2);
});

test("center the playing line within the transcript after resize, even while paused", async () => {
  const p = player(() => vtt);
  await flush();
  const body = p.nodes.body;
  let height = 80;
  const row = {
    classList: { add() {}, remove() {} },
    getBoundingClientRect: () => ({ top: 215 + 900 - body.scrollTop, height }),
  };
  body.getBoundingClientRect = () => ({ top: 215 });
  body.querySelector = () => row;
  body.clientHeight = 400;
  body.scrollTop = 600;
  body.scrollTo = ({ top }) => { body.scrollTop = top; };
  p.tick();
  assert.equal(body.scrollTop, 740);
  p.video.pause();
  body.clientHeight = 130;
  height = 100;
  body.resize();
  assert.equal(body.scrollTop, 885);
  height = 170;
  body.resize();
  assert.equal(body.scrollTop, 900);
});

test("direct YouTube subtitles expose Japanese word targets for lookup without a transcript server", async () => {
  const p = player(() => vtt);
  await flush();
  p.tick();
  for (const node of [p.nodes.body, p.nodes.subText]) {
    assert.match(node.innerHTML, /class="w word" data-c="0" data-i="0">こんにちは<\/span>/);
  }
});
