const TR = globalThis.CNWEB_TR;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let last = null, request = 0;
const copy = $("#copy");
const src = $("#src");
function resetResult() {
  last = null;
  copy.disabled = true;
  copy.textContent = "Sao chép bản dịch";
  $("#lang").textContent = "";
}
src.addEventListener("input", () => {
  ++request;
  resetResult();
  $("#out").textContent = "";
});
resetResult();

async function go() {
  const text = $("#src").value.trim();
  const id = ++request;
  resetResult();
  if (!text) { $("#out").textContent = "Nhập văn bản cần dịch."; src.focus(); return; }
  $("#out").textContent = "Đang dịch…";
  try {
    const r = await TR.translate(text, { engine: $("#engine").value, target: "vi",
      onProgress: (x) => { if (id !== request) return; $("#out").textContent = `Đang tải gói ngôn ngữ của Chrome… ${Math.round(x * 100)}%`; } });
    if (id !== request) return;
    last = r;
    copy.disabled = false;
    $("#lang").textContent = `${TR.LANG_NAMES[r.detectedLang] || r.detectedLang} → Tiếng Việt · ${TR.ENGINE_NAMES[r.engine] || ""}`;
    if (r.kind === "word") {
      $("#out").innerHTML = `<b>${esc(r.lemma || text)}</b>${r.ipa ? `<span class="ipa">${esc(r.ipa)}</span>` : ""} ${r.pos ? `<span class="muted small">${esc(r.pos)}</span>` : ""}
        <div><b>${esc(r.translation)}</b></div>${r.meanings?.length ? `<ul>${r.meanings.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>` : ""}
        ${r.example ? `<div class="ex">${esc(r.example)}${r.exampleVi ? "<br>" + esc(r.exampleVi) : ""}</div>` : ""}`;
    } else {
      $("#out").textContent = r.kind === "same" ? "Đoạn này đã là tiếng Việt." : r.translation;
    }
    if (r.detectedLang === "ja") {
      const ex = await TR.jaExtras(text).catch(() => ({ analysis: null, kanji: [] }));
      if (id !== request) return;
      const a = ex.analysis;
      const head = a ? `<div class="orig">${TR.rubyHTML(a.tokens)}</div><div class="muted small">${esc(a.reading)} · ${esc(a.romaji)}</div>`
                     : (r.translit ? `<div class="muted small">${esc(r.translit)}</div>` : "");
      const kj = ex.kanji.map((k) => `<div class="kj"><b class="c">${esc(k.char)}</b> <b>${esc(k.hanViet || "–")}</b> · ${esc(k.meaning)}
        <span class="muted small">On ${esc(k.on.join("、") || "–")} · Kun ${esc(k.kun.join("、") || "–")}</span></div>`).join("");
      $("#out").innerHTML = head + `<div class="trj">${$("#out").innerHTML}</div>` +
        (kj ? `<details open><summary class="muted small">Kanji (${ex.kanji.length})</summary>${kj}<div class="muted small">KANJIDIC2 © EDRDG (CC BY-SA 4.0)</div></details>` : "") +
        (a ? "" : `<div class="muted small">Bật server của tool để xem furigana.</div>`);
    }
  } catch (e) {
    if (id !== request) return;
    $("#out").innerHTML = `<div class="err">${esc(e.message)}</div>`;
  }
}

$("#go").onclick = go;
$("#src").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) go(); });
copy.onclick = async () => {
  const current = last;
  if (!current) return;
  try {
    await navigator.clipboard.writeText(current.translation);
    if (current === last) copy.textContent = "Đã sao chép";
  } catch { if (current === last) copy.textContent = "Không sao chép được"; }
};
$("#speak").onclick = async () => {
  const text = src.value.trim();
  if (!text) { src.focus(); return; }
  const lang = last?.detectedLang || await TR.detect(text);
  if (src.value.trim() !== text) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = { en: "en-US", ja: "ja-JP", zh: "zh-CN", vi: "vi-VN", ko: "ko-KR" }[lang] || lang || "en-US";
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch {}
};
$("#engine").onchange = async () => {
  const { settings = {} } = await chrome.storage.sync.get("settings");
  await chrome.storage.sync.set({ settings: { ...settings, selEngine: $("#engine").value } });
  go();
};
(async () => {
  const { settings = {} } = await chrome.storage.sync.get("settings");
  $("#engine").value = settings.selEngine || "auto";
  const t = new URLSearchParams(location.search).get("text");
  if (t) { $("#src").value = TR.fixPdfKana(t); go(); } else $("#src").focus();
})();
