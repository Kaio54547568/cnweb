// Content script: phụ đề song ngữ + bảng transcript trên YouTube và trang có <video>.
// YouTube: tự chạy. Trang khác: bấm "Bật trên trang này" trong popup của extension.
(() => {
  if (window.__cnwebContent) return;
  window.__cnwebContent = true;
  const { esc, fmtTime, cueHTML, CSS } = window.CNWEB;
  const IS_YT = /(^|\.)youtube\.com$/.test(location.hostname);

  const DEFAULTS = { autoKotobaLookup: false, subOn: true, jaOn: true, viOn: true, furigana: true, romaji: false,
                     fontScale: 100, panelOn: true, hoverLookup: true, autoPause: "off", pauseLeadMs: 150, subBottom: 14, offset: 0 };
  let S = { ...DEFAULTS };

  // ------------------------------------------------------------------ trạng thái
  let video = null;          // <video> đang theo dõi
  let pageKey = null;        // link đại diện cho video (YouTube watch URL / link file / link trang)
  let doc = null, cues = [], speakerMap = {};
  let status = "no-video";   // no-video | checking | missing | creating | ready | error
  let statusMsg = "", job = null, ytInfo = null;
  let activeIdx = -1, showIdx = -1, pausedFor = null, hint = "";
  let generation = 0, settingsReady = false;
  let lastPlaybackTime = null;
  let tab = "dialog", resumeFollowTimer;
  let words = [];

  const api = (path, method = "GET", body) => new Promise((res) =>
    chrome.runtime.sendMessage({ type: "api", path, method, body }, (r) => res(r || { ok: false, error: chrome.runtime.lastError?.message || "Extension lỗi" })));

  // ------------------------------------------------------------------ giao diện (Shadow DOM)
  const host = document.createElement("div");
  host.id = "cnweb-transcript-host";
  host.setAttribute("data-cnweb-no-translate", "");
  host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483000;";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${CSS}</style>
    <div class="root">
      <div class="sub hidden" id="sub">
        <div class="sub-box" id="subBox">
          <button class="hide-sub" data-k="subOn" title="Ẩn phụ đề Puku (Alt+S)" aria-label="Ẩn phụ đề Puku">×</button>
          <div id="subText"></div>
        </div>
      </div>
      <button class="fab hidden" id="fab" title="Ẩn/hiện bảng hội thoại" aria-label="Ẩn/hiện bảng hội thoại">
        <img src="${chrome.runtime.getURL("icons/puku.svg")}" width="34" height="34" alt="" draggable="false">
      </button>
      <div class="panel hidden" id="panel">
        <div class="head" id="head"><span class="dot" id="dot"></span>
          <span class="title" id="title">Transcript<span class="sub2" id="sub2"></span></span>
          <button class="iconbtn" id="theme" data-k="theme" aria-label="Đổi giao diện"></button>
          <button class="iconbtn" id="resetPanel" title="Khôi phục kích thước và vị trí" aria-label="Khôi phục kích thước và vị trí">↺</button>
          <button class="iconbtn" id="close" aria-label="Ẩn bảng" title="Ẩn bảng">✕</button></div>
        <div class="tabs" id="tabs"><button class="tab on" data-tab="dialog">Hội thoại</button><button class="tab" data-tab="analysis">Phân tích</button></div>
        <div class="toggles" id="toggles"></div>
        <div class="body" id="body"></div>
        <div class="foot hidden" id="foot">
          <span id="position"></span>
          <div class="zoom"><button data-k="fontDown" title="Thu nhỏ chữ">A−</button><span id="scale"></span><button data-k="fontUp" title="Phóng to chữ">A+</button></div>
        </div>
        ${["n","s","e","w","nw","ne","sw","se"].map((edge) =>
          `<div class="edge ${edge}" data-edge="${edge}" style="cursor:${edge}-resize" title="Kéo để đổi kích thước"></div>`).join("")}
      </div>
      <div class="pop hidden" id="pop"></div>
    </div>`;
  const $ = (id) => shadow.getElementById(id);
  (document.documentElement || document.body).appendChild(host);

  function toast(msg) {
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    shadow.querySelector(".root").appendChild(t);
    setTimeout(() => t.remove(), 2000);
  }

  // ------------------------------------------------------------------ cài đặt
  chrome.storage.sync.get("settings", ({ settings }) => { S = { ...DEFAULTS, ...(settings || {}) }; settingsReady = true; applySettings(); scan(); });
  chrome.storage.local.get("words", ({ words: w }) => { words = w || []; });
  chrome.storage.onChanged.addListener((ch) => {
    if (ch.settings) {
      const prev = S; S = { ...DEFAULTS, ...(ch.settings.newValue || {}) }; settingsReady = true;
      if (prev.autoPause !== S.autoPause || prev.offset !== S.offset) onSeek();
      if (["serverMode", "server", "kotobaOrigin", "autoKotobaLookup"].some(k => prev[k] !== S[k])) {
        pageKey = null; reset(); scan();
      }
      applySettings();
    }
    if (ch.words) words = ch.words.newValue || [];
  });
  const saveSettings = () => chrome.storage.sync.set({ settings: S });
  function applySettings() {
    shadow.querySelector(".root").style.setProperty("--scale", S.fontScale / 100);
    $("subBox").classList.toggle("nofuri", !S.furigana);
    $("body").classList.toggle("nofuri", !S.furigana);
    renderToggles();
    renderSub();
    if (status === "ready") renderList();
    layout();
  }

  function renderToggles() {
    const isJa = !doc || doc.lang === "ja";
    const chips = [["subOn", "Phụ đề"], ["jaOn", isJa ? "Nhật" : (doc.lang === "en" ? "Anh" : "Gốc")], ["viOn", "Việt"],
                   ...(isJa && !doc?.local ? [["furigana", "Furigana"], ["romaji", "Romaji"]] : [])];
    chips.push(["autoPause", "Dừng mỗi câu"]);
    $("toggles").innerHTML = chips.map(([k, label]) => {
      const on = k === "autoPause" ? S[k] === "each" : S[k];
      return `<button class="chip" aria-pressed="${!!on}" data-k="${k}">${label}</button>`;
    }).join("");
    $("scale").textContent = S.fontScale + "%";
    $("panel").style.colorScheme = $("pop").style.colorScheme = S.theme || "light dark";
    $("theme").textContent = S.theme === "dark" ? "☾" : S.theme === "light" ? "☀" : "◐";
    $("theme").title = "Giao diện " + (S.theme === "dark" ? "tối" : S.theme === "light" ? "sáng" : "theo hệ thống") + " · Bấm để đổi";
    updatePosition();
  }

  function updatePosition() {
    $("position").textContent = hint ? "R · Nghe lại" : `Câu ${activeIdx + 1} / ${cues.length}`;
  }

  // ------------------------------------------------------------------ tìm video + khoá trang
  function findVideo() {
    if (IS_YT) return document.querySelector("#movie_player video.html5-main-video") || document.querySelector("video");
    let best = null, area = 0;
    for (const v of document.querySelectorAll("video")) {
      const r = v.getBoundingClientRect();
      if (r.width * r.height > area) { best = v; area = r.width * r.height; }
    }
    return area > 100 * 60 ? best : null;
  }
  function ytId() {
    const u = new URL(location.href);
    if (u.pathname === "/watch") return u.searchParams.get("v");
    const m = u.pathname.match(/^\/(shorts|live|embed)\/([\w-]{6,})/);
    return m ? m[2] : null;
  }
  function computeKey(v) {
    if (IS_YT) { const id = ytId(); return id ? `https://www.youtube.com/watch?v=${id}` : null; }
    const src = v && (v.currentSrc || v.src);
    return src && /^https?:/.test(src) ? src : location.href.split("#")[0];
  }

  let checkTimer = null;
  function scan() {
    if (!settingsReady) return;
    const v = findVideo();
    const key = v ? computeKey(v) : null;
    if (v !== video) attachVideo(v);
    if (key !== pageKey) {
      pageKey = key;
      reset();
      clearTimeout(checkTimer);
      if (key) {
        if (KOTOBA_CONNECTION.mode(S) === "kotoba" && !KOTOBA_CONNECTION.youtubeId(key)) setStatus("missing");
        else if (KOTOBA_CONNECTION.mode(S) === "kotoba" && !S.autoKotobaLookup) setStatus("opt-in");
        else checkTimer = setTimeout(check, 400);
      }
    }
    layout();
  }
  function attachVideo(v) {
    if (video) { video.removeEventListener("play", onPlay); video.removeEventListener("seeking", onSeek); }
    video = v;
    onSeek();
    if (video) { video.addEventListener("play", onPlay); video.addEventListener("seeking", onSeek); }
  }
  const onPlay = () => { hidePop(); hint = ""; updatePosition(); renderSub(); };
  function onSeek() {
    clearTimeout(resumeFollowTimer);
    resumeFollowTimer = null;
    lastPlaybackTime = null;
    pausedFor = null;
    if (hint) { hint = ""; updatePosition(); renderSub(); }
  }

  function reset() {
    generation++;
    hidePop();
    doc = null; cues = []; speakerMap = {}; job = null; ytInfo = null; langChoice = "auto";
    activeIdx = showIdx = -1; onSeek();
    setStatus(pageKey ? "checking" : "no-video");
  }

  function setStatus(s, msg = "") {
    status = s; statusMsg = msg;
    $("fab").classList.toggle("hidden", !video);
    $("dot").style.background = { ready: "#2fb170", creating: "#e3a21a", error: "#e53945", missing: "#9a9aa8" }[s] || "#9a9aa8";
    $("foot").classList.toggle("hidden", s !== "ready");
    $("tabs").classList.toggle("hidden", s !== "ready");
    $("toggles").classList.toggle("hidden", s !== "ready");
    $("sub2").textContent = s === "ready" ? (doc.credit || "") : "";
    $("title").firstChild.textContent = s === "ready" ? doc.title : "Study with Puku";
    const latin = s === "ready" && doc.lang !== "ja";
    $("subBox").classList.toggle("latin", latin);
    $("body").classList.toggle("latin", latin);
    renderToggles();
    renderBody();
    renderSub();
  }

  // ------------------------------------------------------------------ server: kiểm tra / tạo transcript
  async function check() {
    const key = pageKey;
    if (!key) return;
    if (doc?.local) reset();
    const run = generation;
    setStatus("checking");
    const request = api(`/api/resolve?url=${encodeURIComponent(key)}`);
    const r = IS_YT && KOTOBA_CONNECTION.mode(S) === "direct" ? await Promise.race([request, new Promise((done) => setTimeout(() => done({ ok: false }), 1500))]) : await request;
    if (key !== pageKey || run !== generation) return;
    if (!r.ok || !r.data) {
      if (IS_YT) return fetchYtTracks(true);
      return setStatus("error", r.error);
    }
    if (KOTOBA_CONNECTION.mode(S) === "kotoba") {
      if (r.data.exists && r.data.document) return useDoc(r.data.document);
      return setStatus("missing");
    }
    if (r.data.exists) return loadDoc(r.data.videoId);
    const { jobs: saved = {} } = await chrome.storage.local.get("jobs");
    if (key !== pageKey || run !== generation) return;
    if (saved[key]) { job = { id: saved[key] }; return poll(); }
    setStatus("missing");
    if (IS_YT) fetchYtTracks();
  }

  async function loadDoc(videoId) {
    const run = generation;
    const r = await api(`/api/videos/${encodeURIComponent(videoId)}`);
    if (run !== generation) return;
    if (!r.ok || !r.data) return IS_YT ? fetchYtTracks(true) : setStatus("error", r.error);
    useDoc(r.data);
  }
  function useDoc(data) {
    doc = data;
    cues = doc.cues || [];
    speakerMap = Object.fromEntries((doc.speakers || []).map((s) => [s.name, s]));
    setStatus("ready");
  }

  function fetchYtTracks(auto = false, attempt = 0) {
    const key = pageKey, run = generation;
    if (auto) setStatus("checking", "Đang tìm phụ đề YouTube…");
    const reqId = Math.random().toString(36).slice(2);
    const onMsg = (ev) => {
      if (ev.source !== window || ev.data?.__cnweb !== "tracks" || ev.data.reqId !== reqId) return;
      window.removeEventListener("message", onMsg);
      clearTimeout(timer);
      if (key !== pageKey || run !== generation) return;
      if (ev.data.videoId !== ytId() || !ev.data.tracks?.length) {
        if (attempt < 5) {
          setTimeout(() => { if (key === pageKey && run === generation) fetchYtTracks(auto, attempt + 1); }, 500);
          return;
        }
        return setStatus("missing", "Chưa tìm thấy phụ đề YouTube. Thử bật CC rồi kiểm tra lại.");
      }
      ytInfo = ev.data;
      if (auto) return showYoutube(jaTrack() || spokenTrack() || ytInfo.tracks[0]);
      if (status === "missing") renderBody();
    };
    window.addEventListener("message", onMsg);
    window.postMessage({ __cnweb: "get-tracks", reqId }, "*");
    const timer = setTimeout(() => {
      window.removeEventListener("message", onMsg);
      if (key === pageKey && run === generation) setStatus("missing", "Không đọc được phụ đề. Hãy tải lại trang YouTube.");
    }, 5000);
  }

  // ---- ngôn ngữ video: ja | en
  const LANG_NAME = { ja: "Tiếng Nhật", en: "Tiếng Anh" };
  let langChoice = "auto";            // lựa chọn trong bảng (auto = theo video)
  /** Ngôn ngữ nói trong video theo phụ đề tự động (asr) của YouTube. */
  function spokenTrack() { return IS_YT ? (ytInfo?.tracks || []).find((x) => x.kind === "asr") || null : null; }
  function videoLang() {
    if (langChoice !== "auto") return langChoice;
    const sp = spokenTrack();
    if (sp && /^en/.test(sp.lang)) return "en";
    if (sp && /^ja/.test(sp.lang)) return "ja";
    if (IS_YT && !sp) {                 // không có asr: lấy theo phụ đề làm tay có sẵn
      const tr = ytInfo?.tracks || [];
      if (tr.some((x) => /^en/.test(x.lang)) && !tr.some((x) => /^ja/.test(x.lang))) return "en";
    }
    return S.lang && S.lang !== "auto" ? S.lang : "ja";
  }
  function trackFor(lang) {
    const t = (ytInfo?.tracks || []).filter((x) => x.lang.split("-")[0] === lang);
    return t.find((x) => x.kind !== "asr") || t[0] || null;
  }
  const jaTrack = () => trackFor(videoLang());

  // ---- phụ đề YouTube → WebVTT (YouTube trả json3, srv3/XML hoặc VTT tuỳ yêu cầu)
  function vttTime(ms) {
    const t = Math.max(0, Math.round(ms));
    const h = Math.floor(t / 3600000), m = Math.floor(t / 60000) % 60, s = Math.floor(t / 1000) % 60, x = t % 1000;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(x).padStart(3, "0")}`;
  }
  function decodeEntities(s) { const ta = document.createElement("textarea"); ta.innerHTML = s; return ta.value; }
  function toVtt(body) {
    if (!body) return "";
    const txt = body.trim();
    if (txt.startsWith("WEBVTT")) return txt;
    let items = [];
    if (txt.startsWith("{")) {                       // json3
      try {
        const j = JSON.parse(txt);
        for (const e of j.events || []) {
          if (!e.segs || e.aAppend) continue;
          const text = e.segs.map((g) => g.utf8 || "").join("").replace(/\n+/g, " ").trim();
          if (text) items.push({ s: e.tStartMs || 0, e: (e.tStartMs || 0) + (e.dDurationMs || 2000), text });
        }
      } catch { return ""; }
    } else if (txt.startsWith("<")) {                // srv3 (<p t d>) hoặc srv1 (<text start dur>)
      const doc = new DOMParser().parseFromString(txt, "text/xml");
      for (const n of doc.querySelectorAll("p")) {
        const text = decodeEntities(n.textContent || "").replace(/\s+/g, " ").trim();
        if (text) items.push({ s: +n.getAttribute("t") || 0, e: (+n.getAttribute("t") || 0) + (+n.getAttribute("d") || 2000), text });
      }
      if (!items.length) for (const n of doc.querySelectorAll("text")) {
        const st = parseFloat(n.getAttribute("start") || "0") * 1000, du = parseFloat(n.getAttribute("dur") || "2") * 1000;
        const text = decodeEntities(n.textContent || "").replace(/\s+/g, " ").trim();
        if (text) items.push({ s: st, e: st + du, text });
      }
    }
    items.sort((x, y) => x.s - y.s);
    // phụ đề tự động "cuộn" chồng thời gian → cắt end tại start của dòng sau
    for (let i = 0; i < items.length - 1; i++) if (items[i].e > items[i + 1].s) items[i].e = Math.max(items[i].s + 300, items[i + 1].s);
    if (!items.length) return "";
    return "WEBVTT\n\n" + items.map((x) => `${vttTime(x.s)} --> ${vttTime(x.e)}\n${x.text}\n`).join("\n");
  }

  function captureFromPlayer(t, target) {
    return new Promise((resolve) => {
      const reqId = Math.random().toString(36).slice(2);
      const onMsg = (ev) => {
        if (ev.source !== window || ev.data?.__cnweb !== "subs" || ev.data.reqId !== reqId) return;
        window.removeEventListener("message", onMsg);
        clearTimeout(timer);
        resolve(ev.data.body || "");
      };
      window.addEventListener("message", onMsg);
      window.postMessage({ __cnweb: "capture-subs", reqId, target, videoId: ytId(), lang: t.lang, kind: t.kind }, "*");
      const timer = setTimeout(() => { window.removeEventListener("message", onMsg); resolve(""); }, 15000);
    });
  }

  function parseVtt(vtt) {
    const rows = [];
    const seconds = (time) => time.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
    for (const block of vtt.replace(/\r/g, "").split(/\n[ \t]*\n+/)) {
      const match = block.match(/^(\d+(?::\d+){1,2}\.\d+)\s+-->\s+(\d+(?::\d+){1,2}\.\d+)[^\n]*\n([\s\S]+)/m);
      if (!match) continue;
      const start = seconds(match[1]), end = seconds(match[2]);
      const text = decodeEntities(match[3].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
      if (text && end > start) rows.push({ id: rows.length + 1, start, end, text, type: "speech" });
    }
    return rows;
  }

  // Hai bản phụ đề có thể chia câu khác nhau. Ghép theo khoảng thời gian trùng nhau.
  function alignVietnamese(source, vi) {
    let j = 0;
    for (const cue of source) {
      while (j < vi.length && vi[j].end <= cue.start) j++;
      const parts = [];
      for (let k = j; k < vi.length && vi[k].start < cue.end; k++) {
        const overlap = Math.min(cue.end, vi[k].end) - Math.max(cue.start, vi[k].start);
        if (overlap >= Math.min(cue.end - cue.start, vi[k].end - vi[k].start) / 2) parts.push(vi[k].text);
      }
      cue.translation = parts.join(" ");
    }
  }

  async function readTrack(t, target = "") {
    const id = ytInfo.videoId;
    try {
      const u = new URL(t.baseUrl, location.origin);
      if (u.origin === location.origin && u.pathname === "/api/timedtext") {
        u.searchParams.set("fmt", "json3");
        if (target) u.searchParams.set("tlang", target);
        const response = await fetch(u, { credentials: "include", signal: AbortSignal.timeout(4000) });
        const vtt = response.ok && toVtt(await response.text());
        if (vtt) return vtt;
      }
    } catch { /* Thử lại qua trình phát. */ }
    if (ytId() !== id) return "";
    return toVtt(await captureFromPlayer(t, target));
  }

  async function showYoutube(t) {
    const info = ytInfo;
    setStatus("checking", "Đang đọc phụ đề YouTube…");
    const rows = parseVtt(await readTrack(t));
    if (info !== ytInfo) return;
    if (!rows.length) return setStatus("missing", "Bật CC trên YouTube vài giây rồi thử lại.");
    const lang = t.lang.split("-")[0];
    if (lang === "ja") {
      const segmenter = new Intl.Segmenter("ja", { granularity: "word" });
      for (const cue of rows) {
        cue.tokens = Array.from(segmenter.segment(cue.text), ({ segment, isWordLike }) =>
          ({ surface: segment, lemma: segment, isWord: isWordLike }));
      }
    }
    const local = { local: true, lang, title: info.title || document.title, cues: rows,
      credit: lang === "vi" ? "YouTube" : "YouTube · Đang tìm bản tiếng Việt…" };
    doc = local;
    cues = rows;
    speakerMap = {};
    activeIdx = showIdx = -1;
    setStatus("ready");
    if (lang === "vi") return;
    const viTrack = trackFor("vi");
    let vi = viTrack ? parseVtt(await readTrack(viTrack)) : [];
    if (doc !== local || info !== ytInfo) return;
    if (!vi.length) vi = parseVtt(await readTrack(t, "vi"));
    if (doc !== local || info !== ytInfo) return;
    alignVietnamese(rows, vi);
    local.credit = rows.some((c) => c.translation) ? "YouTube · Song ngữ" : "YouTube · Chỉ có phụ đề gốc";
    setStatus("ready");
  }

  async function createFromYtSubs() {
    const t = jaTrack();
    if (!t) return;
    const info = ytInfo;
    setStatus("creating", "Đang đọc phụ đề YouTube…");
    const vtt = await readTrack(t);
    if (info !== ytInfo) return;
    if (!vtt) return setStatus("missing", "Bật CC trên YouTube vài giây rồi thử lại.");
    const r = await api("/api/jobs/subtitle", "POST", {
      url: pageKey, subtitle: vtt, format: "vtt", subtitle_kind: t.kind === "asr" ? "youtube_auto" : "youtube_manual", lang: videoLang(),
      title: ytInfo?.title || document.title.replace(/ - YouTube$/, ""), duration: ytInfo?.duration || video?.duration || null,
    });
    startJob(r);
  }

  async function createByAsr() {
    const n = Number(shadow.getElementById("nspk")?.value) || null;
    setStatus("creating", "Đang gửi yêu cầu…");
    const title = IS_YT ? (ytInfo?.title || document.title.replace(/ - YouTube$/, "")) : document.title;
    const r = await api("/api/jobs", "POST", { url: pageKey, title, lang: videoLang(), target: "vi", num_speakers: n });
    startJob(r);
  }

  async function startJob(r) {
    if (!r.ok) return setStatus("missing", r.error);
    job = r.data;
    const { jobs: saved = {} } = await chrome.storage.local.get("jobs");
    saved[pageKey] = job.id;
    chrome.storage.local.set({ jobs: saved });
    poll();
  }

  async function poll() {
    const key = pageKey, run = generation;
    while (job && key === pageKey && run === generation) {
      const r = await api(`/api/jobs/${job.id}`);
      if (key !== pageKey || run !== generation) return;
      if (!r.ok) { await forgetJob(key); return setStatus("missing", r.error); }
      job = r.data;
      const j = job;              // forgetJob() đặt job = null
      if (j.status === "done") {
        await forgetJob(key);
        if (j.warnings?.length) toast("⚠ " + j.warnings[0].slice(0, 120));
        return loadDoc(j.videoId);
      }
      if (j.status === "error") { await forgetJob(key); return setStatus("missing", j.error); }
      setStatus("creating", job.message || "Đang xử lý");
      await new Promise((ok) => setTimeout(ok, 1500));
    }
  }
  async function forgetJob(key) {
    const { jobs: saved = {} } = await chrome.storage.local.get("jobs");
    delete saved[key];
    await chrome.storage.local.set({ jobs: saved });
    job = null;
  }

  // ------------------------------------------------------------------ vẽ bảng
  function renderBody() {
    const body = $("body");
    if (status === "ready") { renderList(); return; }
    if (status === "no-video") { body.innerHTML = `<div class="empty">Không thấy video trên trang này.</div>`; return; }
    const youtubeButton = IS_YT ? '<button class="btn" data-act="youtube">Xem phụ đề YouTube</button>' : "";
    if (status === "opt-in") {
      body.innerHTML = `<div class="empty"><b>Phụ đề từ Kotoba</b><p>Bấm để gửi mã video YouTube này và tìm hội thoại công khai đã duyệt.</p><button class="btn primary" data-act="retry">Tìm trên Kotoba</button>${youtubeButton}</div>`; return;
    }
    if (status === "missing" && KOTOBA_CONNECTION.mode(S) === "kotoba") {
      body.innerHTML = `<div class="empty"><b>${esc(statusMsg || "Chưa có phụ đề Kotoba công khai cho video này.")}</b><p>Kho Kotoba chỉ tra video YouTube. Nếu cần tự tạo transcript, chọn máy Transcript riêng trong popup. Google Dịch vẫn hoạt động độc lập.</p>${youtubeButton}</div>`; return;
    }
    if (status === "checking") { body.innerHTML = `<div class="empty">${esc(statusMsg || "Đang kiểm tra transcript…")}</div>`; return; }
    if (status === "error") {
      body.innerHTML = `<div class="empty"><b>Không kết nối được server</b><div class="err">${esc(statusMsg)}</div>
        <button class="btn" data-act="retry">Thử lại</button></div>`;
      return;
    }
    if (status === "creating") {
      const pct = job?.progress ?? 3;
      body.innerHTML = `<div class="empty"><b>Đang tạo transcript</b><div class="bar"><div style="width:${pct}%"></div></div>
        <div class="muted">${esc(statusMsg)} · ${Math.round(pct)}%</div>
        <div class="muted" style="font-size:12px;margin-top:8px">Có thể tiếp tục xem video, bảng sẽ tự cập nhật.</div></div>`;
      return;
    }
    // missing
    const lang = videoLang();
    const t = IS_YT ? trackFor(lang) : null;
    const sp = spokenTrack();
    const spLang = sp ? sp.lang.split("-")[0] : null;
    let warn = "";
    if (sp && !["ja", "en"].includes(spLang)) warn = `Video này có vẻ nói ${esc(sp.name.replace(/\s*\(.*\)$/, ""))}. Tool hiện hỗ trợ video tiếng Nhật và tiếng Anh.`;
    else if (sp && spLang !== lang) warn = `Video có vẻ nói ${LANG_NAME[spLang]}, nhưng đang chọn ${LANG_NAME[lang]}: phụ đề ${LANG_NAME[lang]} (nếu có) có thể chỉ là bản dịch tự động.`;
    body.innerHTML = `<div class="empty"><b>Video này chưa có transcript</b>
      <p class="muted">Chọn cách xem phụ đề hoặc tạo transcript trên server.</p>
      <div style="font-size:12px;margin:-4px 0 8px" class="muted">Ngôn ngữ video:
        <select id="lang">${[["auto", `Tự nhận (${LANG_NAME[lang]})`], ["ja", "Tiếng Nhật"], ["en", "Tiếng Anh"]].map(([v, l]) =>
          `<option value="${v}" ${langChoice === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      ${IS_YT ? '<button class="btn" data-act="retry">Kiểm tra lại</button>' : ""}
      ${warn ? `<p class="err" style="margin-top:0">${warn}</p>` : ""}
      ${IS_YT ? (t ? `<button class="btn primary" data-act="local">Xem ngay không cần server</button>
        <button class="btn" data-act="subs">Phân tích trên server<br><span style="font-weight:500;font-size:12px">${esc(t.name)}${t.kind === "asr" ? " (tự động)" : ""}</span></button>`
                   : `<p class="muted" style="font-size:12px">${ytInfo ? `Video không có phụ đề ${LANG_NAME[lang]}.` : "Đang đọc danh sách phụ đề…"}</p>`) : ""}
      <button class="btn ${IS_YT && t ? "" : "primary"}" data-act="asr">Nhận dạng giọng nói trên server</button>
      <div style="font-size:12px;margin-top:6px" class="muted">Số người nói (nếu biết):
        <select id="nspk"><option value="">tự đoán</option>${[1, 2, 3, 4, 5, 6].map((n) => `<option>${n}</option>`).join("")}</select></div>
      ${statusMsg ? `<div class="err">${esc(statusMsg)}</div>` : ""}
      ${!IS_YT && !/^https?:/.test(video?.currentSrc || "") ? `<p class="muted" style="font-size:12px">Video phát dạng luồng (blob), server sẽ thử tải từ link trang.</p>` : ""}</div>`;
  }

  function rowHTML(c, i) {
    const color = speakerMap[c.speaker]?.color;
    return `<div class="cue${i === activeIdx ? " on" : ""}" data-idx="${i}">
      <button class="play" style="${color ? `background:${esc(color)};color:white` : ""}" data-seek="${i}" aria-label="Phát từ ${fmtTime(c.start)}" title="Phát từ ${fmtTime(c.start)}">▶<span>${fmtTime(c.start)}</span></button>
      <div>${S.jaOn ? `<div class="ja" lang="${esc(doc.lang)}">${cueHTML(c, i, speakerMap, doc?.lang !== "ja")}</div>` : ""}
        ${S.romaji && c.romaji ? `<div class="romaji">${esc(c.romaji)}</div>` : ""}
        ${S.viOn && c.translation ? `<div class="tr">${esc(c.translation)}</div>` : ""}</div></div>`;
  }

  function renderList() {
    const body = $("body");
    if (tab === "analysis") { renderAnalysis(); return; }
    body.innerHTML = cues.length ? cues.map(rowHTML).join("") : `<div class="empty">Transcript trống.</div>`;
    scrollToActive(true);
  }

  function renderAnalysis() {
    const c = cues[activeIdx];
    const body = $("body");
    if (doc?.local) {
      body.innerHTML = `<div class="empty">Đang xem phụ đề trực tiếp từ YouTube. Để phân tích từ vựng và ngữ pháp, hãy mở server.
        <button class="btn" data-act="retry">Kiểm tra lại</button></div>`;
      return;
    }
    if (!c) { body.innerHTML = `<div class="empty">Phát video hoặc bấm ▶ ở một câu để xem phân tích.</div>`; return; }
    let h = `<div class="now"><div class="meta">${fmtTime(c.start)} – ${fmtTime(c.end)} · #${c.id}/${cues.length}</div>
      <div class="ja" lang="${esc(doc.lang)}">${cueHTML(c, activeIdx, speakerMap, doc?.lang !== "ja")}</div>${c.translation ? `<div class="muted">${esc(c.translation)}</div>` : ""}</div>`;
    if (c.type !== "speech") { body.innerHTML = h + `<div class="empty">Cue này không có từ.</div>`; return; }
    const v = c.vocab || [], k = c.kanji || [], g = c.grammar || [];
    h += `<div class="sec">Từ vựng (${v.length})</div>` + (v.map((x) => `<div class="item"><span class="big">${esc(x.lemma)}</span><span class="rd">${esc(x.reading)}</span>${x.jlpt ? `<span class="jlpt">${esc(x.jlpt)}</span>` : ""}
        <div>${x.meaning ? esc(x.meaning) : '<span class="muted">chưa có nghĩa</span>'}</div></div>`).join("") || `<div class="muted" style="padding:0 6px">—</div>`);
    if (doc.lang === "ja") h += `<div class="sec">Kanji (${k.length})</div>` + (k.map((x) => `<div class="item"><span class="big">${esc(x.char)}</span> <b>${esc(x.hanViet || "")}</b> · ${esc(x.meaning || "")}
        <div class="muted" style="font-size:12px">On: ${esc((x.on || []).join("、") || "–")} · Kun: ${esc((x.kun || []).join("、") || "–")}</div></div>`).join("") || `<div class="muted" style="padding:0 6px">—</div>`);
    h += `<div class="sec">Ngữ pháp (${g.length})</div>` + (g.map((x) => `<div class="item"><b>${esc(x.pattern)}</b>${x.jlpt ? `<span class="jlpt">${esc(x.jlpt)}</span>` : ""}
        <div>${esc(x.meaning)}</div><div class="muted" style="font-size:12px">${esc(x.explanation || "")}</div></div>`).join("") || `<div class="muted" style="padding:0 6px">—</div>`);
    if (k.length) h += `<div class="src">Kanji: KANJIDIC2 © EDRDG (CC BY-SA 4.0)</div>`;
    body.innerHTML = h;
  }

  function scrollToActive(force) {
    if (tab !== "dialog" || activeIdx < 0 || (!force && resumeFollowTimer)) return;
    const body = $("body");
    const row = body.querySelector(".cue.on");
    if (!row || !body.clientHeight) return;
    // Both rectangles use viewport coordinates, independent of the header and wrapped controls.
    const line = row.getBoundingClientRect();
    const viewport = body.getBoundingClientRect();
    const inset = Math.max(0, (body.clientHeight - line.height) / 2);
    const top = body.scrollTop + line.top - viewport.top - inset;
    body.scrollTo({ top, behavior: force || line.height >= body.clientHeight ? "instant" : "smooth" });
  }

  // Changes in layout and automatic scrolling should not suspend following the speaker.
  function browseTranscript() {
    clearTimeout(resumeFollowTimer);
    resumeFollowTimer = setTimeout(() => {
      resumeFollowTimer = null;
      scrollToActive(false);
    }, 3000);
  }
  const transcript = $("body");
  transcript.addEventListener("wheel", browseTranscript, { passive: true });
  transcript.addEventListener("touchmove", browseTranscript, { passive: true });
  transcript.addEventListener("pointerdown", (e) => {
    if (e.offsetX >= transcript.clientWidth) browseTranscript();
  });
  new ResizeObserver(() => scrollToActive(true)).observe(transcript);

  // ------------------------------------------------------------------ phụ đề trên video
  function renderSub() {
    const box = $("subText");
    const on = status === "ready" && S.subOn && video;
    let html = "";
    if (on && showIdx >= 0) {
      const c = cues[showIdx];
      if (S.jaOn) html += `<div class="ja" lang="${esc(doc.lang)}">${cueHTML(c, showIdx, speakerMap, doc?.lang !== "ja")}</div>`;
      if (S.romaji && c.romaji) html += `<div class="romaji">${esc(c.romaji)}</div>`;
      if (S.viOn && c.translation) html += `<div class="vi">${esc(c.translation)}</div>`;
    }
    if (on && hint) html += `<div class="hint">${esc(hint)}</div>`;
    box.innerHTML = html;
    $("sub").classList.toggle("hidden", !html);
  }

  function layout() {
    if (!video || !video.isConnected) { $("sub").classList.add("hidden"); $("fab").classList.add("hidden"); return; }
    const r = video.getBoundingClientRect();
    const sub = $("sub");
    sub.style.left = r.left + "px";
    sub.style.width = r.width + "px";
    sub.style.bottom = Math.max(0, window.innerHeight - r.bottom + r.height * (S.subBottom / 100)) + "px";
    const fab = $("fab");
    fab.classList.toggle("off", !S.panelOn);
    fab.style.left = Math.max(4, r.right - 12) + "px";
    fab.style.top = Math.max(4, r.top + 10) + "px";
    fab.classList.toggle("hidden", r.width < 120);
    $("panel").classList.toggle("hidden", !S.panelOn);
  }

  // ------------------------------------------------------------------ đồng bộ theo thời gian video
  function findIdx(t) {
    let lo = 0, hi = cues.length - 1, ans = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (cues[m].start <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
    return ans;
  }
  // Keep the normal UI refresh interval. Near the boundary, wake up at the
  // predicted playback time and verify currentTime again in case of buffering.
  let pauseTimer;
  function tick() {
    clearTimeout(pauseTimer);
    if (status !== "ready" || !video || !cues.length) return;
    const t = video.currentTime + (S.offset || 0);
    let idx = findIdx(t);
    const oldHint = hint;
    // Check the interval traversed since the last tick, even if the next cue has started.
    if (S.autoPause === "each" && !video.paused && !video.seeking) {
      const from = lastPlaybackTime ?? t;
      lastPlaybackTime = t;
      for (let i = Math.max(0, findIdx(from)); i <= idx; i++) {
        const cue = cues[i];
        if (cue.type !== "speech" || pausedFor === i) continue;
        const nextStart = cues[i + 1]?.start ?? Infinity;
        const end = Math.min(cue.end, nextStart);
        if (end <= from) continue;
        // Use any natural gap first and protect short phrases from excessive clipping.
        const lead = Math.min(S.pauseLeadMs / 1000, (end - cue.start) / 4);
        const target = Math.min(end, nextStart - lead);
        if (t < target) {
          const delay = (target - t) * 1000 / (video.playbackRate || 1);
          if (delay <= 100) pauseTimer = setTimeout(tick, Math.max(4, delay));
          break;
        }
        pausedFor = i;
        video.pause();
        hint = "Đã dừng · R để nghe lại · Space để tiếp tục";
        updatePosition();
        break;
      }
    }
    if (hint && pausedFor !== null) idx = pausedFor;
    const until = idx >= 0 ? Math.max(cues[idx].end + 0.25, cues[idx].start + 1) : 0;
    const inside = idx >= 0 && (hint || t < until) ? idx : -1;
    if (idx !== activeIdx) {
      activeIdx = idx;
      updatePosition();
      const body = $("body");
      body.querySelector(".cue.on")?.classList.remove("on");
      body.querySelector(`.cue[data-idx="${idx}"]`)?.classList.add("on");
      if (tab === "analysis") renderAnalysis(); else scrollToActive(false);
    }
    if (inside !== showIdx || oldHint !== hint) {
      showIdx = inside;
      renderSub();
    }
  }
  setInterval(tick, 80);
  setInterval(scan, 1000);
  window.addEventListener("resize", layout);
  document.addEventListener("scroll", layout, true);
  (function raf() { layout(); setTimeout(() => requestAnimationFrame(raf), 250); })();
  document.addEventListener("fullscreenchange", () => {
    const fs = document.fullscreenElement;
    (fs && fs !== host ? fs : document.documentElement).appendChild(host);
    setTimeout(layout, 100);
  });
  if (IS_YT) document.addEventListener("yt-navigate-finish", () => setTimeout(scan, 300));

  function seekTo(i) {
    if (!video || !cues[i]) return;
    onSeek();
    video.currentTime = Math.max(0, cues[i].start - (S.offset || 0) + 0.01);
    video.play().catch(() => {});
  }

  // ------------------------------------------------------------------ tra từ
  let popTimer, hideTimer;
  function positionPop(rect) {
    const pop = $("pop");
    const x = rect.left + (rect.width - pop.offsetWidth) / 2;
    const y = rect.top - pop.offsetHeight - 8;
    pop.style.left = Math.max(8, Math.min(x, innerWidth - pop.offsetWidth - 8)) + "px";
    pop.style.top = Math.max(8, y >= 8 ? y : Math.min(rect.bottom + 8, innerHeight - pop.offsetHeight - 8)) + "px";
  }

  function hidePop() {
    clearTimeout(popTimer);
    clearTimeout(hideTimer);
    $("pop").classList.add("hidden");
    $("pop")._data = null;
    shadow.querySelectorAll(".w.hl").forEach((x) => x.classList.remove("hl"));
  }

  function showPop(el, pinned = false, phrase = "") {
    const c = cues[Number(el.dataset.c ?? el.closest(".cue")?.dataset.idx ?? (el.closest(".now") ? activeIdx : showIdx))];
    const t = phrase ? { surface: phrase, lemma: phrase } : c?.tokens?.[Number(el.dataset.i)];
    if (!c || !t || !el.isConnected) return;
    hidePop();
    if (pinned && video && !video.paused) video.pause();
    if (!phrase) el.classList.add("hl");
    const ja = doc.lang === "ja";
    const term = t.lemma || t.surface;
    const saved = words.find((w) => w.lemma === term);
    let v = c.vocab?.find((x) => x.lemma === term && x.meaning);
    if (!v && !doc.local) for (const other of cues) {
      v = other.vocab?.find((x) => x.lemma === term && x.meaning);
      if (v) break;
    }
    if (!v && saved?.meaning) v = saved;
    const rect = phrase ? shadow.getSelection().getRangeAt(0).getBoundingClientRect() : el.getBoundingClientRect();
    const pop = $("pop");
    const entry = { c, t, v, pinned, term };
    pop._data = entry;
    const lookup = ja && !v && pinned;
    pop.innerHTML = `<div class="row"><strong class="s">${esc(t.surface)}</strong>
      ${ja ? '<button class="iconbtn" data-speak title="Nghe phát âm" aria-label="Nghe phát âm">🔊</button>' : ""}
      <button class="iconbtn" data-dismiss aria-label="Đóng" title="Đóng (Esc)">×</button></div>
      <div class="r">${esc(t.reading)} ${esc(t.romaji)}</div>
      ${term !== t.surface ? `<div class="row">Dạng từ điển: <b>${esc(term)}</b> ${esc(t.lemmaReading)}</div>` : ""}
      <div class="hv"></div>
      <div class="m" aria-live="polite">${v ? esc(v.meaning) : lookup ? "Đang tra…" : ja ? "Bấm vào từ để tra nghĩa" : "Chưa có nghĩa cho từ này"}</div>
      <div class="row">${esc(t.pos)}${v?.jlpt ? `<span class="jlpt">${esc(v.jlpt)}</span>` : ""}
        ${ja ? `<a href="https://mazii.net/vi-VN/search/word/javi/${encodeURIComponent(term)}" target="_blank" rel="noopener noreferrer">Tra Mazii ↗</a>` : ""}
        <button class="btn ${saved ? "" : "primary"}" data-save ${saved || lookup ? "disabled" : ""}>${saved ? "✓ Đã lưu" : "Lưu vào sổ từ"}</button></div>`;
    pop.classList.remove("hidden");
    positionPop(rect);
    if (!ja) return;
    const chars = [...new Set(term.match(/\p{Script=Han}/gu))].slice(0, 12);
    if (chars.length) chrome.runtime.sendMessage({ type: "kanji", chars }, (res) => {
      if (chrome.runtime.lastError || pop._data !== entry || !res?.ok) return;
      const hv = res.data.map(k => k.hanViet).filter(Boolean).join(" ");
      if (hv) {
        pop.querySelector(".hv").textContent = "Hán Việt · " + hv;
        pop.querySelector(".hv").insertAdjacentHTML("beforeend", ' <small>· KANJIDIC2 © EDRDG</small>');
      }
      positionPop(rect);
    });
    if (v || !globalThis.CNWEB_TR) return;
    const engine = pinned ? S.selEngine || "auto" : "preview";
    globalThis.CNWEB_TR.transcriptGloss(term, engine).then((result) => {
      if (!result || pop._data !== entry) return;
      entry.v = { meaning: result.translation };
      pop.querySelector(".m").textContent = result.translation;
      if (!t.reading && result.translit) {
        entry.translit = result.translit;
        pop.querySelector(".r").textContent = result.translit;
      }
    }).catch(() => {
      if (pinned && pop._data === entry) pop.querySelector(".m").textContent = "Chưa tra được nghĩa. Thử mở Mazii.";
    }).finally(() => {
      if (pop._data !== entry) return;
      pop.querySelector("[data-save]").disabled = !!saved;
      positionPop(rect);
    });
  }

  shadow.addEventListener("mouseover", (e) => {
    if ($("pop")._data?.pinned || e.buttons) return;
    const w = e.target.closest?.(".w.word");
    if (w && S.hoverLookup) { clearTimeout(popTimer); clearTimeout(hideTimer); popTimer = setTimeout(() => showPop(w), 350); }
    if (e.target.closest?.("#pop")) clearTimeout(hideTimer);
  });
  shadow.addEventListener("mouseout", (e) => {
    if ($("pop")._data?.pinned) return;
    if (e.target.closest?.(".w.word") || e.target.closest?.("#pop")) { clearTimeout(popTimer); hideTimer = setTimeout(hidePop, 300); }
  });
  document.addEventListener("pointerdown", (e) => {
    clearTimeout(popTimer);
    if ($("pop")._data && !e.composedPath().includes($("pop"))) hidePop();
  }, true);
  shadow.addEventListener("mouseup", (e) => {
    if (doc?.lang !== "ja" || e.button !== 0 || !e.target.closest(".ja")) return;
    const sel = shadow.getSelection();
    if (!sel?.rangeCount || sel.isCollapsed) return;
    const line = sel.anchorNode.parentElement?.closest(".ja");
    if (!line || !line.contains(sel.focusNode) || !line.contains(e.target)) return;
    const fragment = sel.getRangeAt(0).cloneContents();
    fragment.querySelectorAll("rt").forEach(rt => rt.remove());
    const phrase = fragment.textContent.trim();
    if (phrase && phrase.length <= 200) showPop(line, true, phrase);
  });

  // ------------------------------------------------------------------ sự kiện
  shadow.addEventListener("click", async (e) => {
    const el = e.target;
    if (el.closest("[data-dismiss]")) { hidePop(); return; }
    if (el.closest("[data-speak]")) {
      if (video && !video.paused) video.pause();
      const utterance = new SpeechSynthesisUtterance($("pop")._data.t.surface);
      utterance.lang = "ja-JP";
      speechSynthesis.speak(utterance);
      return;
    }
    if (el.closest(".ja") && shadow.getSelection()?.isCollapsed === false) return;
    const w = el.closest(".w.word");
    if (w) { e.stopPropagation(); showPop(w, true); return; }
    if (el.closest("[data-save]")) {
      const { c, t, v, term, translit } = $("pop")._data || {};
      if (t && !words.some((x) => x.lemma === term)) {
        const start = Math.max(0, c.start - (S.offset || 0));
        const url = new URL(pageKey);
        if (IS_YT) url.searchParams.set("t", Math.floor(start) + "s");
        words.push({ lemma: term, reading: t.lemmaReading || t.reading || translit || "", meaning: v?.meaning || "", jlpt: v?.jlpt || null,
                     example: c.text, exampleVi: c.translation || "", page: url.href, start, addedAt: new Date().toISOString() });
        await chrome.storage.local.set({ words });
        toast(`Đã lưu “${term}” vào sổ từ`);
        hidePop();
      }
      return;
    }
    if (!el.closest("#pop")) hidePop();
    const seek = el.closest("[data-seek]");
    if (seek) { seekTo(Number(seek.dataset.seek)); return; }
    const tb = el.closest("[data-tab]");
    if (tb) {
      tab = tb.dataset.tab;
      shadow.querySelectorAll(".tab").forEach((x) => x.classList.toggle("on", x === tb));
      renderList();
      return;
    }
    const chip = el.closest("[data-k]");
    if (chip) {
      const k = chip.dataset.k;
      if (k === "theme") S.theme = S.theme === "light" ? "dark" : S.theme === "dark" ? "" : "light";
      else if (k === "autoPause") S.autoPause = S.autoPause === "each" ? "off" : "each";
      else if (k === "fontUp") S.fontScale = Math.min(200, S.fontScale + 10);
      else if (k === "fontDown") S.fontScale = Math.max(60, S.fontScale - 10);
      else S[k] = !S[k];
      saveSettings();
      return;
    }
    const act = el.closest("[data-act]")?.dataset.act;
    if (act === "youtube") fetchYtTracks(true);
    else if (act === "local" && jaTrack()) showYoutube(jaTrack());
    else if (act === "subs") createFromYtSubs();
    else if (act === "asr") createByAsr();
    else if (act === "retry") check();
    if (el.closest("#close")) { S.panelOn = false; saveSettings(); }
    if (el.closest("#fab")) { S.panelOn = !S.panelOn; saveSettings(); }
  });

  shadow.addEventListener("change", (e) => {
    if (e.target.id === "lang") { langChoice = e.target.value; renderBody(); }
  });

  // Keep the preferred rectangle when fullscreen or a smaller window temporarily constrains it.
  (() => {
    const panel = $("panel");
    const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
    let preferred = null, drag = null, edited = false;
    function fit() {
      const width = clamp(preferred?.width ?? 416, Math.min(300, innerWidth), innerWidth);
      const height = clamp(preferred?.height ?? Math.min(720, innerHeight * .78), Math.min(320, innerHeight), innerHeight);
      const left = clamp(preferred?.left ?? innerWidth - width - 16, 0, innerWidth - width);
      const top = clamp(preferred?.top ?? 72, 0, innerHeight - height);
      Object.assign(panel.style, { left: left + "px", top: top + "px", width: width + "px", height: height + "px" });
    }
    chrome.storage.local.get("panelBounds", ({ panelBounds }) => {
      if (edited) return;
      preferred = panelBounds;
      fit();
    });
    fit();
    window.addEventListener("resize", fit);
    document.addEventListener("fullscreenchange", fit);
    $("resetPanel").addEventListener("click", () => {
      edited = true;
      preferred = null;
      fit();
      chrome.storage.local.remove("panelBounds");
    });
    panel.addEventListener("pointerdown", (e) => {
      if (!e.isPrimary || e.button !== 0 || e.target.closest("button")) return;
      const edge = e.target.closest("[data-edge]")?.dataset.edge;
      if (!edge && !e.target.closest("#head")) return;
      edited = true;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, rect: panel.getBoundingClientRect(), edge };
      panel.setPointerCapture(e.pointerId);
      panel.style.cursor = edge ? edge + "-resize" : "grabbing";
      e.preventDefault();
    });
    panel.addEventListener("pointermove", (e) => {
      if (drag?.id !== e.pointerId) return;
      const { rect: r, edge } = drag;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      let { left, top, right, bottom } = r;
      if (edge) {
        if (edge.includes("w")) left = clamp(left + dx, 0, right - 300);
        if (edge.includes("e")) right = Math.min(innerWidth, Math.max(left + 300, right + dx));
        if (edge.includes("n")) top = clamp(top + dy, 0, bottom - 320);
        if (edge.includes("s")) bottom = Math.min(innerHeight, Math.max(top + 320, bottom + dy));
      } else {
        left += dx;
        top += dy;
        right += dx;
        bottom += dy;
      }
      preferred = { left, top, width: right - left, height: bottom - top };
      fit();
    });
    panel.addEventListener("lostpointercapture", (e) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      panel.style.cursor = "";
      const { left, top, width, height } = panel.getBoundingClientRect();
      preferred = { left, top, width, height };
      chrome.storage.local.set({ panelBounds: preferred });
    });
  })();

  // Phím tắt điều khiển câu đang học
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && $("pop")._data) { hidePop(); e.stopPropagation(); return; }
    if (status !== "ready" || e.ctrlKey || e.metaKey) return;
    const focused = e.composedPath?.()[0] || document.activeElement;
    if (focused?.matches?.("input,textarea,select") || focused?.isContentEditable || e.isComposing) return;
    if (e.altKey) {
      if (e.code === "KeyS" && !e.shiftKey && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        S.subOn = !S.subOn;
        saveSettings();
      }
      return;
    }
    if (e.key === "[") { seekTo(Math.max(0, activeIdx - 1)); e.stopPropagation(); }
    else if (e.key === "]") { seekTo(Math.min(cues.length - 1, activeIdx + 1)); e.stopPropagation(); }
    else if (e.key === "\\" || (!e.shiftKey && e.key?.toLowerCase() === "r")) {
      if (e.repeat || (activeIdx < 0 && e.key !== "\\")) return;
      e.preventDefault();
      e.stopPropagation();
      seekTo(Math.max(0, activeIdx));
    }
  }, true);

  // ------------------------------------------------------------------ popup hỏi trạng thái
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.type === "status") {
      sendResponse({ status, statusMsg, pageKey, title: doc?.title || null, cueCount: cues.length,
                     videoId: doc?.videoId || null, progress: job?.progress ?? null, hasVideo: !!video });
    } else if (msg?.type === "recheck") { check(); sendResponse({ ok: true }); }
    return false;
  });

  scan();
})();
