import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const at = (path) => new URL(`../apps/extension/${path}`, import.meta.url);
const read = (path) => readFileSync(at(path), "utf8");
const flush = () => new Promise(setImmediate);

function controls(html) {
  const map = new Map(), settings = [];
  const downloads = [];
  function make(tag = "a", attr = "") {
    const classes = new Set((attr.match(/class="([^"]*)"/)?.[1] || "").split(" "));
    return {
      tagName: tag.toUpperCase(),
      type: attr.match(/type="([^"]*)"/)?.[1] || "",
      value: "",
      dataset: { k: attr.match(/data-k="([^"]*)"/)?.[1] },
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
      handlers: {},
      addEventListener(type, fn) { this.handlers[type] = fn; },
      emit(type, props = {}) { return this.handlers[type]?.({ target: this, ...props }); },
      click() {
        if (this.disabled) return;
        if (tag === "a" && !attr) downloads.push(this.download);
        return this.onclick ? this.onclick({ target: this }) : this.emit("click");
      },
      focus() { this.focused = true; },
    };
  }
  for (const [, tag, attrs] of html.matchAll(/<([a-z]+)([^>]*)>/g)) {
    const id = attrs.match(/\bid="([^"]*)"/)?.[1], k = attrs.match(/\bdata-k="([^"]*)"/)?.[1];
    if (!id && !k) continue;
    const el = make(tag, attrs);
    if (id) map.set("#" + id, el);
    if (k) settings.push(el);
  }
  return {
    map, settings, downloads,
    document: { querySelector: (sel) => map.get(sel), querySelectorAll: () => settings, createElement: make },
  };
}

function popup() {
  const dom = controls(read("popup/popup.html"));
  const state = {
    settings: {}, words: [{ lemma: "水", reading: "みず", meaning: "nước" }],
    tab: { id: 19, url: "https://kotoba.example/video" },
    actions: [], condition: null, grant: false,
  };
  const scheduled = [];
  const chrome = {
    storage: {
      sync: { get: async () => ({ settings: state.settings }), set: async ({ settings }) => { state.settings = structuredClone(settings); } },
      local: { get: async () => ({ words: state.words }), set: async ({ words }) => { state.words = words; } },
    },
    tabs: { query: async () => [state.tab], sendMessage: async () => state.condition },
    scripting: { executeScript: async (script) => { state.actions.push(["script", script]); state.condition = { status: "no-video" }; } },
    permissions: { request: async (req) => { state.actions.push(["permission", req]); return state.grant; } },
    runtime: { sendMessage: async (msg) => {
      state.actions.push(["message", msg]);
      if (msg.type === "api") return { ok: true, data: { asr: true, asrEngine: "test", ffmpeg: true, queue: "test", diarization: "test" } };
      if (msg.type === "openTranslator") return state.openError ? { ok: false, error: "Không mở được" } : { ok: true };
    } },
  };
  vm.runInNewContext(read("popup/popup.js"), {
    chrome, document: dom.document, URL, Blob, setTimeout: (fn) => scheduled.push(fn),
  });
  return { ...dom, state, scheduled, el: (id) => dom.map.get("#" + id) };
}

test("extension manifest, popup and translator reference files that exist", () => {
  const m = JSON.parse(read("manifest.json"));
  assert.equal(m.manifest_version, 3);
  const required = [
    m.background.service_worker, m.action.default_popup,
    ...Object.values(m.icons), ...Object.values(m.action.default_icon || {}),
    ...m.content_scripts.flatMap((item) => item.js || []),
  ];
  for (const path of required) assert.ok(existsSync(at(path)), path);
  for (const page of ["popup/popup.html", "translate/translate.html"]) {
    for (const [, path] of read(page).matchAll(/<(?:script|link|img)[^>]+(?:src|href)="([^"]+)"/g)) {
      assert.ok(existsSync(new URL(path, at(page))), path);
    }
  }
});

test("popup settings, subtitles, auto-pause and site toggle all persist", async () => {
  const { el, settings, state } = popup();
  await flush();
  for (const control of settings) {
    if (control.type === "checkbox") control.checked = !control.checked;
    else if (control.tagName === "SELECT") control.value = control.dataset.k === "selEngine" ? "server" : "regression-choice";
    else control.value = "20";
    control.emit("input");
    assert.equal(state.settings[control.dataset.k], control.type === "checkbox" ? control.checked :
      control.tagName === "SELECT" ? control.value : 20, control.dataset.k);
  }
  el("autoPause").checked = true;
  el("autoPause").emit("change");
  assert.equal(state.settings.autoPause, "each");
  assert.equal(el("fontOut").textContent, "20%");
  assert.equal(el("botOut").textContent, "20%");
  await el("siteBtn").click();
  await flush();
  assert.deepEqual(state.settings.selDisabledSites, ["kotoba.example"]);
  assert.match(el("siteBtn").textContent, /Bật lại/);
  await el("siteBtn").click();
  assert.deepEqual(state.settings.selDisabledSites, []);
});

test("popup can enable video, open translator, and export/confirm removal", async () => {
  const { el, state, scheduled, downloads } = popup();
  await flush();
  assert.equal(el("enableBtn").classList.contains("hidden"), false);
  await el("enableBtn").click();
  await scheduled.shift()();
  assert.equal(el("enableBtn").classList.contains("hidden"), true);
  assert.match(el("tabText").innerHTML, /Không thấy video/);
  assert.deepEqual(state.actions.find(([k]) => k === "script")?.[1].files.join(","), "content/render.js,content/content.js");
  await el("openTr").click();
  assert.equal(state.actions.at(-1)[1].type, "openTranslator");
  state.openError = true;
  await el("openTr").click();
  assert.match(el("translatorStatus").textContent, /Không mở được/);
  el("exportBtn").click();
  assert.deepEqual(downloads, ["so-tu.csv"]);
  await el("clearBtn").click();
  assert.equal(state.words.length, 1);
  assert.match(el("clearBtn").textContent, /lần nữa/);
  await el("clearBtn").click();
  await flush();
  assert.equal(state.words.length, 0);
  assert.ok(el("clearBtn").disabled && el("exportBtn").disabled);
});

test("popup saving server validates URL, reports permissions, and updates web link", async () => {
  const { el, state } = popup();
  await flush();
  el("server").value = "file:///test";
  await el("saveServer").click();
  assert.match(el("health").innerHTML, /Địa chỉ không hợp lệ/);
  assert.equal(state.actions.some(([k]) => k === "permission"), false);
  el("server").value = "https://kotoba.example/path";
  await el("saveServer").click();
  assert.match(el("health").innerHTML, /Chưa cấp quyền/);
  state.grant = true;
  await el("saveServer").click();
  await flush();
  assert.equal(el("openWeb").href, "https://kotoba.example");
  assert.equal(el("server").value, "https://kotoba.example");
  assert.match(el("health").innerHTML, /Đã kết nối/);
  el("server").value = "http://127.0.0.1:9000/";
  await el("saveServer").click();
  assert.equal(state.settings.server, "http://127.0.0.1:9000");
  assert.equal(state.actions.filter(([k]) => k === "permission").length, 2);
});

test("translator click, keyboard, engine, pronunciation, clipboard and request races", async () => {
  const dom = controls(read("translate/translate.html"));
  const el = (id) => dom.map.get("#" + id);
  const calls = [], translations = [], clips = [], spoken = [];
  let settings = { selEngine: "server" };
  const chrome = { storage: { sync: { get: async () => ({ settings }), set: async (r) => { settings = r.settings; } } } };
  const CNWEB_TR = {
    translate: (text, { engine }) => { calls.push([text, engine]); return new Promise((res, rej) => translations.push({ res, rej })); },
    detect: async () => "ja", LANG_NAMES: {}, ENGINE_NAMES: {},
  };
  vm.runInNewContext(read("translate/translate.js"), {
    chrome, CNWEB_TR, document: dom.document, location: { search: "" }, URLSearchParams,
    navigator: { clipboard: { writeText: async (t) => clips.push(t) } },
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    speechSynthesis: { cancel() {}, speak(u) { spoken.push(u); } },
  });
  const type = (value) => { el("src").value = value; el("src").emit("input"); };
  const data = (translation) => ({ detectedLang: "en", engine: "server", kind: "text", translation });
  await flush();
  assert.equal(el("engine").value, "server");
  await el("go").click();
  assert.match(el("out").textContent, /Nhập văn bản/);

  type("slow");
  const prior = el("go").click();
  type("fast");
  el("src").emit("keydown", { key: "Enter", ctrlKey: true });
  assert.equal(el("copy").disabled, true);
  translations[1].res(data("mới"));
  await flush();
  translations[0].res(data("cũ"));
  await prior;
  assert.equal(el("out").textContent, "mới");
  await el("copy").click();
  assert.deepEqual(clips, ["mới"]);

  type("みず");
  assert.equal(el("copy").disabled, true);
  assert.equal(el("copy").textContent, "Sao chép bản dịch");
  await el("speak").click();
  assert.equal(spoken[0].text, "みず");
  assert.equal(spoken[0].lang, "ja-JP");
  el("engine").value = "google";
  await el("engine").onchange();
  assert.equal(settings.selEngine, "google");
  assert.deepEqual(calls.at(-1), ["みず", "google"]);
  translations.at(-1).rej(new Error("dịch thử thất bại"));
  await flush();
  assert.match(el("out").innerHTML, /dịch thử thất bại/);
  assert.equal(el("copy").disabled, true);
});
