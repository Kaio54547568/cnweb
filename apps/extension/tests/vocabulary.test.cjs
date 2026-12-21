const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");
const path = require("node:path");

const entry = fs.readFileSync(path.join(__dirname, "../shared/engines.js"), "utf8");

function engines({ reply, availability = "available" } = {}) {
  const sent = [];
  const translated = [];
  const context = vm.createContext({
    document: { documentElement: { lang: "en" } },
    setTimeout: (fn, ms) => setTimeout(fn, ms).unref(),
    clearTimeout,
    setInterval,
    clearInterval,
    Translator: {
      availability: async () => availability,
      create: async () => ({
        translate: async (term) => {
          translated.push(term);
          return "nghĩa " + term;
        },
      }),
    },
    chrome: {
      storage: { sync: { get: (_, fn) => fn({}) }, onChanged: { addListener() {} } },
      runtime: {
        sendMessage(message, resolve) {
          sent.push(message);
          resolve(reply);
        },
      },
    },
  });
  vm.runInContext(entry, context);
  return { api: context.CNWEB_TR, sent, translated };
}

test("device glosses deduplicate, skip common particles and never call the background", async () => {
  const { api, sent, translated } = engines();
  const result = await api.localVocabulary("The word, Word, in the notebook or dictionary; study reading lessons.", {
    source: "en",
    target: "vi",
  });
  assert.equal(result.source, "local");
  assert.deepEqual(translated, ["word", "notebook", "dictionary", "study", "reading"]);
  assert.equal(result.rows[0].meaning, "nghĩa word");
  assert.equal(sent.length, 0);
});

test("unsupported device language does not fall back to the network", async () => {
  const { api, sent } = engines({ availability: "unavailable" });
  await assert.rejects(api.localVocabulary("notebook", { source: "en" }), /chưa hỗ trợ/);
  assert.equal(sent.length, 0);
});

test("contextual analysis uses only the explicitly requested transcript API", async () => {
  const { api, sent } = engines({ reply: { ok: true, data: { rows: [{ term: "look up", meaning: "tra cứu" }] } } });
  const result = await api.analyzeVocabulary("Look up: look up a word.", { source: "en", target: "vi" });
  assert.equal(result.source, "contextual");
  assert.equal(result.rows[0].meaning, "tra cứu");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].path, "/api/translate");
  assert.equal(sent[0].method, "POST");
  assert.equal(sent[0].body.analysis, true);
  assert.equal(sent[0].body.text, "Look up: look up a word.");
});

test("missing Claude explicitly reports unavailability", async () => {
  const { api } = engines({ reply: { ok: false, status: 503 } });
  await assert.rejects(api.analyzeVocabulary("dictionary"), /chưa bật Claude/);
});

test("Japanese transcript gloss uses Chrome locally, even for kanji-only terms", async () => {
  const { api, sent, translated } = engines();
  assert.equal((await api.transcriptGloss("完璧")).translation, "nghĩa 完璧");
  assert.deepEqual(translated, ["完璧"]);
  assert.deepEqual(sent, []);
});

test("only the selected phrase goes to Google on fallback, never in Chrome-only mode", async () => {
  const { api, sent } = engines({ availability: "unavailable", reply: { ok: true, data: { translation: "hoàn hảo" } } });
  await assert.rejects(api.transcriptGloss("完璧", "chrome"));
  assert.equal(sent.length, 0);
  assert.equal((await api.transcriptGloss("完璧な人")).translation, "hoàn hảo");
  assert.deepEqual({ ...sent[0] }, { type: "translate", source: "ja", target: "vi", text: "完璧な人", engine: "google" });
  assert.equal(sent.length, 1);
});

test("hover previews use installed language packs only", async () => {
  const { api, sent, translated } = engines({ availability: "downloadable" });
  assert.equal(await api.transcriptGloss("完璧", "preview"), null);
  assert.equal(sent.length, 0);
  assert.equal(translated.length, 0);
});

test("Kotoba dictionary sends up to five unique terms only, skipping particles and preferring Vietnamese", async () => {
  const { api, sent } = engines({ reply: { ok: true, data: { entries: [{readings:["ねこ"],glosses:[
    {lang:"en",text:"cat"},{lang:"vi",text:"mèo"}]}] } } });
  const result = await api.kotobaVocabulary("猫 と 猫 は 本 山 魚 雪 車");
  assert.deepEqual(sent.map(x=>x.term), ["猫","本","山","魚","雪"]);
  assert.ok(sent.every(x=>x.path === "/api/dictionary-term" && !x.body));
  assert.equal(result.rows[0].meaning,"mèo");
});
