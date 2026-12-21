const DEFAULTS = { server: "http://localhost:8000", subOn: true, jaOn: true, viOn: true, furigana: true, romaji: false,
                   fontScale: 100, panelOn: true, hoverLookup: true, autoPause: "off", pauseLeadMs: 150, subBottom: 14, offset: 0,
                   selTranslate: true, selMode: "instant", selEngine: "auto", selTarget: "vi", selDisabledSites: [],
                   selFurigana: true, selCjkLang: "ja", pageHoverTranslate: "off", pdfViewer: true };
const $ = (s) => document.querySelector(s);
let S = { ...DEFAULTS };

async function load() {
  const { settings } = await chrome.storage.sync.get("settings");
  S = { ...DEFAULTS, ...(settings || {}) };
  document.querySelectorAll("[data-k]").forEach((el) => {
    const k = el.dataset.k;
    if (el.type === "checkbox") el.checked = !!S[k]; else el.value = S[k];
  });
  $("#autoPause").checked = S.autoPause === "each";
  $("#server").value = S.server;
  $("#openWeb").href = S.server;
  outputs();
  siteButton();
  health();
  tabStatus();
  words();
}
function outputs() {
  $("#fontOut").textContent = S.fontScale + "%";
  $("#botOut").textContent = S.subBottom + "%";
  $("#leadOut").textContent = S.pauseLeadMs + " ms";
}
const save = () => chrome.storage.sync.set({ settings: S });

document.querySelectorAll("[data-k]").forEach((el) => el.addEventListener("input", () => {
  const k = el.dataset.k;
  S[k] = el.type === "checkbox" ? el.checked : el.tagName === "SELECT" ? el.value : Number(el.value);
  outputs();
  save();
}));
$("#autoPause").addEventListener("change", (e) => { S.autoPause = e.target.checked ? "each" : "off"; save(); });

$("#saveServer").addEventListener("click", async () => {
  const input = $("#server");
  const report = (msg) => { $("#health").innerHTML = `<span class="bad">${escapeHtml(msg)}</span>`; };
  let url;
  try {
    const parsed = new URL(input.value.trim());
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error();
    url = parsed.origin;
  } catch { report("Địa chỉ không hợp lệ. Dùng http:// hoặc https://."); return; }
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url);
  if (!local) {
    try {
      const granted = await chrome.permissions.request({ origins: [url + "/*"] });
      if (!granted) { report("Chưa cấp quyền truy cập server này"); return; }
    } catch (e) { report("Không cấp được quyền truy cập: " + e.message); return; }
  }
  input.value = url;
  S.server = url;
  await save();
  $("#openWeb").href = url;
  health();
});

let healthRequest = 0;
async function health() {
  const req = ++healthRequest;
  const el = $("#health");
  el.textContent = "Đang kiểm tra kết nối…";
  const r = await chrome.runtime.sendMessage({ type: "api", path: "/api/health" })
    .catch((e) => ({ ok: false, error: e.message }));
  if (req !== healthRequest) return;
  if (!r?.ok || !r.data) { el.innerHTML = `<span class="bad">✗ ${escapeHtml(r?.error || "Không kết nối được")}</span> Vẫn xem được phụ đề có sẵn trên YouTube.`; return; }
  const h = r.data;
  el.innerHTML = `<span class="ok">✓ Đã kết nối</span> · ASR: ${h.asr ? escapeHtml(h.asrEngine) : "chưa có"} · người nói: ${escapeHtml(h.diarization)} · hàng đợi: ${escapeHtml(h.queue)}`;
  if (!h.ffmpeg) el.innerHTML += `<div class="bad">⚠ Máy chạy server chưa cài ffmpeg: nút “Nhận dạng giọng nói” sẽ không chạy. Windows: <code>winget install Gyan.FFmpeg</code> · macOS: <code>brew install ffmpeg</code> · Ubuntu: <code>sudo apt install ffmpeg</code>, rồi mở terminal mới và chạy lại server.</div>`;
}

async function tabStatus() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const text = $("#tabText"), btn = $("#enableBtn");
  if (!tab || !/^https?:/.test(tab.url || "")) { btn.classList.add("hidden"); text.textContent = "Mở một trang có video để dùng extension."; return; }
  let st = null;
  try { st = await chrome.tabs.sendMessage(tab.id, { type: "status" }); } catch { /* chưa bật trên trang này */ }
  if (!st) {
    text.textContent = "Extension chưa chạy trên trang này.";
    btn.classList.remove("hidden");
    btn.onclick = async () => {
      try {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content/render.js", "content/content.js"] });
        text.textContent = "Đang kiểm tra video…";
        btn.classList.add("hidden");
        setTimeout(tabStatus, 1500);
      } catch (e) { text.innerHTML = `<span class="bad">Không bật được: ${escapeHtml(e.message)}</span>`; }
    };
    return;
  }
  btn.classList.add("hidden");
  const msg = {
    "no-video": "Không thấy video trên trang.",
    checking: "Đang kiểm tra transcript…",
    missing: "Video chưa có transcript. Bấm hình Puku nháy mắt trên video để tạo.",
    creating: `Đang tạo transcript… ${st.progress != null ? Math.round(st.progress) + "%" : ""}`,
    ready: `✓ ${st.title || "Transcript"} · ${st.cueCount} câu`,
    error: "Không kết nối được server.",
  }[st.status] || st.status;
  text.innerHTML = escapeHtml(msg) + (st.statusMsg && st.status !== "creating" ? `<div class="small bad">${escapeHtml(st.statusMsg)}</div>` : "");
}

async function words() {
  const { words: list = [] } = await chrome.storage.local.get("words");
  $("#wordCount").textContent = `(${list.length})`;
  const replayLink = (word) => {
    if (!Number.isFinite(word.start) || !/^https:\/\/www\.youtube\.com\/watch\?/.test(word.page)) return "";
    const time = Math.floor(word.start);
    return ` <a href="${escapeHtml(word.page)}" target="_blank" rel="noopener noreferrer">▶ ${Math.floor(time / 60)}:${String(time % 60).padStart(2, "0")}</a>`;
  };
  $("#words").innerHTML = list.slice().reverse().slice(0, 30).map((w) =>
    `<li><b>${escapeHtml(w.lemma)}</b><span class="rd">${escapeHtml(w.reading)}</span> – ${escapeHtml(w.meaning || "")}${replayLink(w)}</li>`).join("") ||
    '<li class="muted">Chưa có từ nào. Rê chuột vào một từ trong phụ đề và bấm "Lưu vào sổ từ".</li>';
  $("#exportBtn").disabled = !list.length;
  $("#clearBtn").disabled = !list.length;
  $("#exportBtn").onclick = () => {
    const csv = list.map((w) => [w.lemma, w.reading, w.meaning, w.example, w.exampleVi].map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" }));
    a.href = url;
    a.download = "so-tu.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $("#clearBtn").onclick = async () => {
    if (!list.length) return;
    if ($("#clearBtn").dataset.confirm !== "1") { $("#clearBtn").dataset.confirm = "1"; $("#clearBtn").textContent = "Bấm lần nữa để xoá"; return; }
    await chrome.storage.local.set({ words: [] });
    $("#clearBtn").dataset.confirm = ""; $("#clearBtn").textContent = "Xoá hết";
    words();
  };
}

async function siteButton() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const btn = $("#siteBtn");
  let host = "";
  try { const url = new URL(tab?.url); if (["https:", "http:"].includes(url.protocol)) host = url.hostname; } catch {}
  btn.disabled = !host;
  if (!host) return;
  const off = (S.selDisabledSites || []).includes(host);
  btn.textContent = off ? `Bật lại trên ${host}` : `Tắt trên ${host}`;
  btn.onclick = async () => {
    const list = new Set(S.selDisabledSites || []);
    off ? list.delete(host) : list.add(host);
    S.selDisabledSites = [...list];
    await save();
    siteButton();
  };
}
$("#openTr").addEventListener("click", async () => {
  const status = $("#translatorStatus");
  status.textContent = "";
  try {
    const r = await chrome.runtime.sendMessage({ type: "openTranslator", text: "" });
    if (!r?.ok) status.textContent = r?.error || "Không mở được khung dịch.";
  } catch (e) { status.textContent = "Không mở được khung dịch: " + e.message; }
});

function escapeHtml(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
load();
