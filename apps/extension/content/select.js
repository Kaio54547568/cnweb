// Dịch khi bôi đen: chạy trên mọi trang (all_frames). Bôi đen chữ → khung dịch tiếng Việt cạnh đoạn chọn.
(() => {
  if (window.__cnwebSelect) return;
  window.__cnwebSelect = true;
  const TR = globalThis.CNWEB_TR;
  const DEFAULTS = { selTranslate: true, selMode: "instant", selEngine: "auto", selTarget: "vi", selDisabledSites: [],
                     selFurigana: true, selCjkLang: "ja", pageHoverTranslate: "off", pdfViewer: true };
  let S = { ...DEFAULTS };
  const site = location.hostname;
  const enabled = () => S.selTranslate && !(S.selDisabledSites || []).includes(site);

  chrome.storage.sync.get("settings", ({ settings }) => {
    S = { ...DEFAULTS, ...(settings || {}) };
    // Chrome's own PDF viewer hides its selection from extensions: reopen web PDFs in Puku's reader.
    // "#puku-native" (the reader's "Trình xem Chrome" link) keeps Chrome's viewer.
    if (S.pdfViewer && window === window.top && document.contentType === "application/pdf"
        && /^https?:$/.test(location.protocol) && location.hash !== "#puku-native") {
      location.replace(chrome.runtime.getURL("pdf/viewer.html") + "?file=" + encodeURIComponent(location.href));
    }
  });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "sync" || !ch.settings) return;
    const previous = S;
    S = { ...DEFAULTS, ...(ch.settings.newValue || {}) };
    if (!enabled() || previous.pageHoverTranslate !== S.pageHoverTranslate || previous.selTarget !== S.selTarget) {
      resetHover();
      if (current?.hover) close();
    }
  });

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ------------------------------------------------------------------ giao diện (Shadow DOM, tạo khi cần)
  let host = null, root = null;
  function ensureHost() {
    if (host && host.isConnected) return;
    host = document.createElement("div");
    host.id = "cnweb-select-host";
    host.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;";
    root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      :host { all: initial; }
      * { box-sizing: border-box; }
      .card { --bg:#fff; --bg2:#f3f3f6; --fg:#1d1d24; --muted:#74747f; --border:#e2e2e8; --accent:#e53945;
              position: absolute; width: min(380px, calc(100vw - 24px)); background: var(--bg); color: var(--fg);
              border: 1px solid var(--border); border-radius: 14px; box-shadow: 0 10px 34px rgba(20,20,40,.22);
              font: 14px/1.5 system-ui, "Segoe UI", Roboto, "Noto Sans JP", sans-serif; overflow: hidden; }
      @media (prefers-color-scheme: dark) { .card { --bg:#1c1c22; --bg2:#26262e; --fg:#ececf1; --muted:#9c9caa; --border:#34343e; } }
      .bar { display: flex; align-items: center; gap: 4px; padding: 6px 8px 6px 12px; background: var(--bg2); font-size: 12px; color: var(--muted); }
      .bar .lang { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ib { border: 0; background: transparent; color: var(--muted); width: 28px; height: 28px; border-radius: 8px; cursor: pointer; font-size: 14px; }
      .ib:hover, .ib:focus-visible { background: var(--border); color: var(--fg); outline: none; }
      .body { padding: 10px 14px 12px; max-height: 50vh; overflow-y: auto; }
      .tr { font-size: 15px; white-space: pre-wrap; word-break: break-word; }
      .word { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; margin-bottom: 4px; }
      .word b { font-size: 18px; }
      .ipa { color: var(--accent); }
      .pos { font-size: 12px; color: var(--muted); }
      ul { margin: 6px 0 0; padding-left: 18px; color: var(--fg); }
      li { margin: 2px 0; }
      .ex { margin-top: 8px; font-size: 13px; color: var(--muted); border-left: 3px solid var(--border); padding-left: 8px; }
      .muted { color: var(--muted); }
      .err { color: var(--accent); font-size: 13px; }
      .foot { font-size: 11px; color: var(--muted); margin-top: 8px; display: flex; gap: 8px; align-items: center; }
      .foot button { border: 1px solid var(--border); background: var(--bg); color: var(--fg); border-radius: 8px; padding: 2px 8px; font-size: 12px; cursor: pointer; }
      .spin { display: inline-block; width: 12px; height: 12px; border: 2px solid var(--border); border-top-color: var(--accent); border-radius: 50%; animation: s .8s linear infinite; vertical-align: -1px; margin-right: 6px; }
      @keyframes s { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
      .fab { position: absolute; border: 0; border-radius: 999px; color: #0066d6; font: 650 12px -apple-system, system-ui, sans-serif;
             padding: 6px 13px; cursor: pointer; background: rgb(255 255 255 / 70%);
             backdrop-filter: blur(16px) saturate(180%); -webkit-backdrop-filter: blur(16px) saturate(180%);
             box-shadow: 0 0 0 0.5px rgb(0 0 0 / 12%), inset 0 1px 0 #fff, 0 6px 16px -6px rgb(20 30 50 / 35%); }
      .orig { font-size: 15px; line-height: 2.1; margin-bottom: 6px; padding-bottom: 6px; border-bottom: 1px dashed var(--border); }
      .hover-source { font-size: 12px; line-height: 1.45; overflow-wrap: anywhere; color: var(--muted); }
      .orig rt { font-size: .55em; color: var(--accent); }
      .rd { color: var(--accent); font-weight: 600; }
      .rom { color: var(--muted); font-size: 12px; }
      .kj { display: grid; grid-template-columns: 34px 1fr; gap: 0 8px; margin-top: 6px; align-items: start; }
      .kj .c { font-size: 24px; line-height: 1.2; font-family: "Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif; }
      .kj .hv { font-weight: 700; }
      .kj .on { font-size: 12px; color: var(--muted); }
      details summary { cursor: pointer; font-size: 12px; color: var(--muted); margin-top: 8px; }
      .hint { font-size: 11px; color: var(--muted); margin-top: 6px; }

      /* White liquid glass (Apple-style): the real page shows through a bright frosted surface. */
      .hover-card {
        --bg:#fbfbfd; --bg2:transparent; --fg:#1d1d1f; --muted:rgb(60 60 67 / 68%); --border:rgb(60 60 67 / 13%);
        --accent:#0066d6; --danger:#d70015; --glass:rgb(255 255 255 / 58%); --glass-chip:rgb(255 255 255 / 62%);
        --chip-hover:rgb(118 118 128 / 14%);
        --sheen:linear-gradient(165deg,rgb(255 255 255 / 75%) 0%,rgb(255 255 255 / 18%) 38%,rgb(255 255 255 / 8%) 70%,rgb(235 240 250 / 35%) 100%);
        --rim:linear-gradient(150deg,rgb(255 255 255 / 100%) 0%,rgb(255 255 255 / 55%) 28%,rgb(255 255 255 / 15%) 55%,rgb(255 255 255 / 85%) 100%);
        color:var(--fg); border:0; border-radius:22px;
        font:14px/1.5 -apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",system-ui,"Noto Sans JP",sans-serif;
        -webkit-font-smoothing:antialiased;
        background:var(--sheen),var(--bg);
        box-shadow:
          0 0 0 0.5px rgb(0 0 0 / 10%),
          inset 0 1px 0 rgb(255 255 255 / 100%),
          inset 0 0 0 1px rgb(255 255 255 / 35%),
          inset 0 -10px 24px -18px rgb(120 140 170 / 35%),
          0 2px 6px -2px rgb(20 30 50 / 12%),
          0 22px 48px -16px rgb(20 30 50 / 32%);
      }
      /* Specular highlight along the top edge. */
      .hover-card::before {
        content:""; position:absolute; inset:0 0 auto 0; height:46px; border-radius:22px 22px 0 0; pointer-events:none;
        background:radial-gradient(120% 100% at 30% 0%,rgb(255 255 255 / 75%),transparent 70%);
      }
      @supports (mask-composite: exclude) {
        .hover-card::after {
          content:""; position:absolute; inset:0; border-radius:inherit; padding:1.5px; pointer-events:none;
          background:var(--rim);
          mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);
          mask-composite:exclude;
        }
      }
      @supports (backdrop-filter: blur(1px)) {
        .hover-card { background:var(--sheen),var(--glass); backdrop-filter:blur(22px) saturate(180%) brightness(1.08); }
      }
      @media (prefers-reduced-transparency: reduce) {
        .hover-card { background:var(--bg); backdrop-filter:none; }
      }
      @media (forced-colors: active) {
        .hover-card { background:Canvas; color:CanvasText; backdrop-filter:none; }
        .hover-card::before, .hover-card::after { display:none; }
      }
      .hover-card > * { position:relative; }
      .hover-card .bar { background:transparent; border-bottom:1px solid var(--border); padding:8px 8px 7px 12px; gap:4px; color:var(--muted); }
      .hover-card .brand { flex:none; color:var(--fg); font-size:11px; font-weight:700; letter-spacing:.01em;
        padding:2px 9px; margin-right:4px; border-radius:999px; background:var(--glass-chip); box-shadow:0 0 0 0.5px var(--border), inset 0 1px 0 #fff; }
      .hover-card .ib { border-radius:999px; color:var(--muted); }
      .hover-card .ib:hover, .hover-card .ib:focus-visible { background:var(--chip-hover); color:var(--fg); }
      .hover-card .body { padding:11px 14px 14px; max-height:min(60vh, 440px); overscroll-behavior:contain; }
      .hover-card .hover-source { margin-bottom:8px; padding-bottom:7px; border-bottom:1px solid var(--border); font-weight:500; }
      .hover-card .tr { line-height:1.5; overflow-wrap:anywhere; }
      .hover-card .orig { border-bottom-color:var(--border); }
      .hover-card .err { color:var(--danger); font-weight:600; }
      .hover-card .ex { border-left-color:var(--border); }
      .hover-card .foot button { border:0; background:var(--glass-chip); color:var(--accent); font-weight:600; border-radius:999px;
        padding:4px 11px; box-shadow:0 0 0 0.5px var(--border), inset 0 1px 0 #fff, 0 1px 2px rgb(0 0 0 / 6%); }
      .hover-card .foot button:hover { background:#fff; }
      .hover-card :is(button,summary):focus-visible { outline:2px solid #007aff; outline-offset:1px; }
      .analysis { margin-top:12px; border:0; border-radius:14px; background:var(--glass-chip);
        box-shadow:0 0 0 0.5px var(--border), inset 0 1px 0 rgb(255 255 255 / 90%); }
      .analysis > summary { margin:0; padding:8px 11px; color:var(--fg); font-size:13px; font-weight:650; border-radius:14px; }
      .analysis > summary::marker { color:var(--muted); }
      .analysis-key { float:right; font:10px/1.75 -apple-system,system-ui,sans-serif; color:var(--muted); }
      .analysis-body { padding:0 10px 10px; }
      .analysis-options { display:flex; flex-wrap:wrap; gap:6px; margin:8px 0 4px; }
      .analysis-options button { font:600 11.5px/1.4 -apple-system,system-ui,sans-serif; color:var(--accent); border:0;
        background:rgb(255 255 255 / 80%); border-radius:999px; padding:5px 11px; cursor:pointer;
        box-shadow:0 0 0 0.5px var(--border), 0 1px 2px rgb(0 0 0 / 6%); }
      .analysis-options button:hover { background:#fff; }
      .analysis-options button[aria-disabled=true] { color:var(--muted); cursor:progress; }
      .analysis-disclosure,.analysis-status { margin:4px 0 5px; color:var(--muted); font-size:11px; }
      .analysis-table { width:100%; border-collapse:collapse; table-layout:fixed; font-size:12px; }
      .analysis-table th,.analysis-table td { border-bottom:1px solid var(--border); text-align:left; padding:5px 4px;
        vertical-align:top; overflow-wrap:anywhere; }
      .analysis-table thead th:first-child { width:42%; }
      .analysis-table tbody th { font-weight:700; }
      .analysis-table small { display:block; color:var(--muted); font-size:11px; font-weight:400; }

      .toast { position: absolute; background: rgb(255 255 255 / 75%); color: #1d1d1f; padding: 6px 12px; border-radius: 999px;
               font: 600 12px -apple-system, system-ui, sans-serif; backdrop-filter: blur(16px) saturate(180%);
               box-shadow: 0 0 0 0.5px rgb(0 0 0 / 12%), 0 6px 16px -6px rgb(20 30 50 / 35%); }
    </style><div id="wrap"></div>`;
    (document.body || document.documentElement).appendChild(host);
  }
  const wrap = () => root.getElementById("wrap");

  function close() { ++seq; if (root) wrap().innerHTML = ""; current = null; }

  // ------------------------------------------------------------------ lấy đoạn bôi đen
  // In Puku's PDF reader every printed line ends in a newline: rejoin lines so sentences translate whole.
  const inPdfReader = document.documentElement.hasAttribute("data-puku-pdf");
  const unwrapPdf = (t) => !inPdfReader ? t : t.replace(/\r\n?/g, "\n")
    .replace(/(\p{Ll})-\n(?=\p{Ll})/gu, "$1")                                      // hyphenated words
    .replace(/([\u3000-\u30ff\u3400-\u9fff\uff00-\uffef])\n(?=[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef])/g, "$1")  // CJK: no space
    .replace(/[ \t]*\n[ \t]*/g, " ");
  const cleanText = (t) => unwrapPdf(TR.fixPdfKana(t || "")).replace(/\r\n?/g, "\n").replace(/\s+\n/g, "\n").trim();
  const usableText = (t) => Boolean(t) && /\p{L}/u.test(t);
  const rectOf = (r) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });

  // Focus may sit inside a web component's shadow root (chat composers often do).
  function deepActive() {
    let a = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }

  // <input>/<textarea> keep their selection outside window.getSelection() in Chrome.
  const TEXT_INPUT = /^(text|search|url|email|tel)$/i;
  function fieldSelection(a) {
    if (!a || !/^(input|textarea)$/i.test(a.tagName)) return null;
    if (a.tagName === "INPUT" && !TEXT_INPUT.test(a.type || "text")) return null;   // never password, number…
    let start, end;
    try { start = a.selectionStart; end = a.selectionEnd; } catch { return null; }
    if (start == null || start === end) return null;
    const text = cleanText(a.value.slice(start, end));
    if (!usableText(text)) return null;
    return { text, rect: rectOf(a.getBoundingClientRect()), editable: true };
  }

  function selectionInfo() {
    const a = deepActive();
    const field = fieldSelection(a);
    if (field) return field;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const text = cleanText(sel.toString());
    if (!usableText(text)) return null;
    const range = sel.getRangeAt(0);
    const rects = [...range.getClientRects()].filter((r) => r.width || r.height);
    const r = rects.length ? rects[rects.length - 1] : range.getBoundingClientRect();
    const first = rects[0] || r;
    const node = range.commonAncestorContainer;
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    return { text, editable: Boolean(el?.isContentEditable || a?.isContentEditable),
             rect: { left: Math.min(first.left, r.left), right: r.right, top: first.top, bottom: r.bottom } };
  }

  function place(el, rect, w) {
    const sx = window.scrollX, sy = window.scrollY;
    const cardW = Math.min(w, window.innerWidth - 24);
    let left = Math.max(12, Math.min(rect.left, window.innerWidth - cardW - 12));
    let top = rect.bottom + 8;
    el.style.left = left + sx + "px";
    el.style.top = top + sy + "px";
    // không đủ chỗ phía dưới → đặt lên trên đoạn chọn
    requestAnimationFrame(() => {
      const h = el.offsetHeight;
      if (rect.bottom + 8 + h > window.innerHeight) {
        top = rect.top - 8 - h > 0 ? rect.top - 8 - h : Math.max(0, window.innerHeight - h - 8);
        el.style.top = top + sy + "px";
      }
    });
  }

  // ------------------------------------------------------------------ hiển thị
  let current = null;     // { text, rect, result }
  let seq = 0;

  function showButton(info) {
    ++seq;
    ensureHost();
    wrap().innerHTML = `<button class="fab" id="go" title="Dịch sang tiếng Việt">Dịch</button>`;
    const b = root.getElementById("go");
    b.style.left = Math.min(info.rect.right, window.innerWidth - 60) + window.scrollX + "px";
    b.style.top = info.rect.bottom + 6 + window.scrollY + "px";
    b.onclick = (e) => { e.stopPropagation(); run(info); };
    current = { ...info, button: true };
  }

  async function run(info) {
    info = { ...info, text: TR.fixPdfKana(info.text) };
    ensureHost();
    const id = ++seq;
    current = { ...info };
    wrap().innerHTML = `<div class="card hover-card" id="card" role="region" aria-label="Bản dịch"><div class="bar"><span class="brand">Kotoba</span><span class="lang">Đang dịch…</span>
      <button class="ib" data-a="close" title="Đóng (Esc)" aria-label="Đóng bản dịch">✕</button></div>
      <div class="body"><span class="spin"></span><span class="muted" id="prog">Đang dịch…</span></div></div>`;
    place(root.getElementById("card"), info.rect, 380);
    try {
      const res = await TR.translate(info.text, { engine: info.hover ? S.pageHoverTranslate : S.selEngine, target: S.selTarget,
        onProgress: (x) => { if (id !== seq) return; const p = root.getElementById("prog"); if (p) p.textContent = `Đang tải gói ngôn ngữ của Chrome… ${Math.round(x * 100)}%`; } });
      if (id !== seq) return;
      current.result = res;
      render(info, res);
      if (!info.hover && res.detectedLang === "ja") {  // furigana, cách đọc, kanji Hán Việt
        const ex = await TR.jaExtras(info.text).catch(() => null);
        if (id !== seq) return;
        current.ja = ex;
        render(info, res);
      }
    } catch (e) {
      if (id !== seq) return;
      render(info, null, e.message);
    }
  }

  function render(info, res, error) {
    const L = TR.LANG_NAMES;
    const card = root.getElementById("card");
    if (!card) return;
    const bar = res ? `${esc(L[res.detectedLang] || res.detectedLang || "?")} → ${esc(L[S.selTarget] || S.selTarget)} · ${esc(TR.ENGINE_NAMES[res.engine] || "")}` : "Không dịch được";
    let body;
    if (error) {
      const tryLocal = info.hover && S.pageHoverTranslate === "chrome";
      body = `<div class="err">${esc(error)}</div>
        ${tryLocal ? `<div class="foot"><button type="button" data-a="retry-local">Tải gói / thử lại</button>
        <span>Bấm để cho phép Chrome tải gói ngôn ngữ nếu có. Không gửi văn bản đi.</span></div>` : ""}
        <div class="foot">Đổi bộ dịch trong popup (mục “${info.hover ? "Dịch khi rê chuột" : "Dịch khi bôi đen"}”).</div>`;
    } else if (res.kind === "same") {
      body = `<div class="muted">Đoạn này đã là ${esc(L[S.selTarget] || S.selTarget)}.</div>`;
    } else if (!info.hover && res.detectedLang === "ja") {
      body = jaBody(info, res, current?.ja);
    } else if (res.kind === "word") {
      body = `<div class="word"><b>${esc(res.lemma || info.text)}</b>${res.ipa ? `<span class="ipa">${esc(res.ipa)}</span>` : ""}${res.pos ? `<span class="pos">${esc(res.pos)}</span>` : ""}</div>
        <div class="tr"><b>${esc(res.translation)}</b></div>
        ${res.meanings?.length ? `<ul>${res.meanings.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>` : ""}
        ${res.example ? `<div class="ex">${esc(res.example)}${res.exampleVi ? `<br>${esc(res.exampleVi)}` : ""}</div>` : ""}`;
    } else {
      body = `<div class="tr">${esc(res.translation)}</div>`;
    }
    if (info.hover) body = `<div class="orig hover-source">${esc(info.text)}</div>` + body;
    // Furigana may arrive after the learner has opened the table. Update only
    // the translation on the second render, retaining focus and pending rows.
    const existingContent = card.querySelector(".translation-content");
    if (existingContent && root.getElementById("hover-analysis") && res && !error) {
      existingContent.innerHTML = body;
      place(card, info.rect, 380);
      return;
    }
    const short = TR.isShort(info.text);
    card.innerHTML = `<div class="bar"><span class="brand">Kotoba</span><span class="lang">${bar}</span>
        ${res ? `<button class="ib" data-a="speak" title="Nghe phát âm câu gốc" aria-label="Nghe phát âm câu gốc">🔊</button>
        <button class="ib" data-a="copy" title="Sao chép bản dịch" aria-label="Sao chép bản dịch">⧉</button>
        ${short ? `<button class="ib" data-a="save" title="Lưu vào sổ từ" aria-label="Lưu vào sổ từ">☆</button>` : ""}` : ""}
        <button class="ib" data-a="window" title="Mở trong cửa sổ dịch" aria-label="Mở trong cửa sổ dịch">⤢</button>
        <button class="ib" data-a="close" title="Đóng (Esc)" aria-label="Đóng bản dịch">✕</button></div><div class="body"><div class="translation-content">${body}</div>${analysisPanel(info, res)}</div>`;
    place(card, info.rect, 380);
    root.getElementById("hover-analysis")?.addEventListener("toggle", () => {
      if (card.isConnected && current) place(card, info.rect, 380);
    });
  }


  function analysisPanel(info, res) {
    const short = TR.isShort(info.text) && res && res.kind !== "same" && res.translation;
    const initial = short ? { term: info.text, reading: res.ipa, meaning: res.translation } : null;
    const contextAllowed = [...info.text].length <= 900;
    const direct = KOTOBA_CONNECTION.mode(S) === "direct";
    const showDictionary = !direct && (res?.detectedLang || TR.guessLang(info.text)) === "ja";
    return `<details class="analysis" id="hover-analysis">
      <summary id="hover-summary" aria-keyshortcuts="Alt+Shift+T">Phân tích <kbd class="analysis-key" aria-hidden="true">Alt⇧T</kbd></summary>
      <div class="analysis-body">
        <div class="analysis-options">
          <button type="button" data-a="analysis-local">Tra trên máy</button>
          ${direct ? `<button type="button" data-a="analysis-context" aria-describedby="analysis-disclosure" ${contextAllowed ? "" : "disabled"}>Phân tích bằng Claude</button>` : showDictionary ? '<button type="button" data-a="analysis-kotoba" aria-describedby="analysis-disclosure">Tra từ điển Kotoba</button>' : ""}
        </div>
        <p class="analysis-disclosure" id="analysis-disclosure">${!direct ? (showDictionary ? "Bấm tra để gửi tối đa 5 từ tiếng Nhật tới Kotoba; không gửi nguyên câu. Nghĩa từ điển, chưa xét ngữ cảnh." : "Tra trên máy không gửi chữ đến máy chủ.") : contextAllowed ? "Nút Claude gửi đoạn gốc đến máy chủ đã cài đặt và Claude; có thể tốn hạn mức." : "Để phân tích bằng Claude, bôi đen không quá 900 ký tự. Vẫn có thể tra từ trên máy."}</p>
        <p class="analysis-status" id="analysis-status" role="status">${initial ? "Bản dịch cụm gốc, chưa phân tích từng từ." : "Chọn cách tra để xem từ và nghĩa."}</p>
        <div id="analysis-rows">${initial ? vocabularyTable([initial]) : ""}</div>
      </div>
    </details>`;
  }

  function vocabularyTable(rows) {
    return `<table class="analysis-table" aria-label="Từ vựng và nghĩa">
      <thead><tr><th scope="col">Từ / cụm từ</th><th scope="col">Nghĩa</th></tr></thead>
      <tbody>${rows.map(({ term, reading, meaning }) => `<tr><th scope="row">${esc(term)}${reading ? `<small>${esc(reading)}</small>` : ""}</th>
        <td>${esc(meaning)}</td></tr>`).join("")}</tbody></table>`;
  }

  async function loadVocabulary(mode) {
    const state = current;
    if (!state || state.analysisPending || (mode === "context" && [...state.text].length > 900)) return;
    const status = root.getElementById("analysis-status");
    const holder = root.getElementById("analysis-rows");
    if (!status || !holder) return;
    const buttons = [...root.querySelectorAll(".analysis-options button")];
    const card = root.getElementById("card");
    state.analysisPending = true;
    buttons.forEach((button) => button.setAttribute("aria-disabled", "true"));
    status.textContent = mode === "local" ? "Đang tra trên máy…" : "Đang phân tích ngữ cảnh…";
    try {
      const options = { source: state.result?.detectedLang || "auto", target: S.selTarget };
      const result = mode === "kotoba" ? await TR.kotobaVocabulary(state.text) : mode === "local" ? await TR.localVocabulary(state.text, options) : await TR.analyzeVocabulary(state.text, options);
      if (state !== current) return;
      const rows = Array.isArray(result?.rows) ? result.rows.filter((row) => row && typeof row.term === "string" &&
        row.term.trim() && state.text.includes(row.term) && typeof row.meaning === "string" && row.meaning.trim()).slice(0, 8) : [];
      holder.innerHTML = rows.length ? vocabularyTable(rows) : "";
      status.textContent = rows.length ? (mode === "kotoba" ? "Kotoba · Nghĩa từ điển, chưa xét ngữ cảnh." : mode === "local" ? "Nghĩa gợi ý của từng từ riêng lẻ, chưa xét ngữ cảnh." : "Nghĩa theo ngữ cảnh · Claude")
        : "Không tìm được nghĩa phù hợp cho đoạn này.";
    } catch (e) {
      if (state === current) {
        holder.innerHTML = "";
        status.textContent = mode === "local"
          ? "Không tra được trên máy. Kiểm tra bộ dịch và gói ngôn ngữ của Chrome, rồi thử lại."
          : e?.message || "Không phân tích được. Thử lại hoặc tra trên máy.";
      }
    } finally {
      if (state === current) {
        state.analysisPending = false;
        buttons.forEach((button) => button.removeAttribute("aria-disabled"));
        place(card, state.rect, 380);
      }
    }
  }

  function kanjiRows(list) {
    return list.map((k) => `<div class="kj"><span class="c">${esc(k.char)}</span><div><span class="hv">${esc(k.hanViet || "–")}</span>
      · ${esc(k.meaning || "")}<div class="on">On: ${esc((k.on || []).join("、") || "–")} · Kun: ${esc((k.kun || []).join("、") || "–")}</div></div></div>`).join("");
  }

  /** Nội dung khung dịch cho tiếng Nhật. ex = {kanji, analysis} (đang tải thì undefined). */
  function jaBody(info, res, ex) {
    const a = ex?.analysis;
    const short = TR.isShort(info.text);
    const ruby = a && S.selFurigana ? TR.rubyHTML(a.tokens) : esc(info.text);
    const reading = a?.reading || (res.engine === "claude" ? res.ipa : "");
    const romaji = a?.romaji || res.translit || (res.engine === "google" ? res.ipa : "");
    const kanji = ex?.kanji || [];
    const loading = ex === undefined ? `<div class="hint"><span class="spin"></span>Đang lấy cách đọc và kanji…</div>` : "";
    const noServer = ex && !a ? `<div class="hint">Bật server của tool để xem furigana và cách đọc hiragana.</div>` : "";
    if (short) {
      const lemma = a?.lemma && a.lemma !== info.text ? `<div class="pos">Dạng từ điển: <b>${esc(a.lemma)}</b> ${esc(a.lemmaReading || "")}</div>` : "";
      return `<div class="word"><b class="orig" style="border:0;margin:0;padding:0;font-size:20px">${ruby}</b>
          ${reading ? `<span class="rd">${esc(reading)}</span>` : ""}${romaji ? `<span class="rom">${esc(romaji)}</span>` : ""}</div>
        ${lemma}${a?.pos || res.pos ? `<div class="pos">${esc(res.pos || a.pos)}</div>` : ""}
        <div class="tr"><b>${esc(res.translation)}</b></div>
        ${res.meanings?.length ? `<ul>${res.meanings.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>` : ""}
        ${res.example ? `<div class="ex">${esc(res.example)}${res.exampleVi ? `<br>${esc(res.exampleVi)}` : ""}</div>` : ""}
        ${kanji.length ? kanjiRows(kanji) : ""}${loading}${noServer}
        ${kanji.length ? `<div class="hint">Kanji: KANJIDIC2 © EDRDG (CC BY-SA 4.0)</div>` : ""}`;
    }
    return `${a && S.selFurigana ? `<div class="orig">${ruby}</div>` : ""}
      ${romaji && info.text.length <= 300 ? `<div class="rom" style="margin-bottom:6px">${esc(romaji)}</div>` : ""}
      <div class="tr">${esc(res.translation)}</div>
      ${kanji.length ? `<details><summary>Kanji (${kanji.length})</summary>${kanjiRows(kanji)}<div class="hint">KANJIDIC2 © EDRDG (CC BY-SA 4.0)</div></details>` : ""}
      ${loading}${noServer}`;
  }

  function toast(msg) {
    const c = root.getElementById("card");
    if (!c) return;
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    t.style.left = c.style.left;
    t.style.top = parseFloat(c.style.top) - 30 + "px";
    wrap().appendChild(t);
    setTimeout(() => t.remove(), 1500);
  }

  async function act(a) {
    const res = current?.result;
    if (a === "close") return close();
    if (a === "analysis-local") return loadVocabulary("local");
    if (a === "analysis-kotoba") return loadVocabulary("kotoba");
    if (a === "analysis-context") return loadVocabulary("context");
    if (a === "retry-local" && current?.hover && S.pageHoverTranslate === "chrome") return run(current);
    if (a === "window") { chrome.runtime.sendMessage({ type: "openTranslator", text: current?.text || "" }); return close(); }
    if (a === "copy" && res) {
      try { await navigator.clipboard.writeText(res.translation); toast("Đã sao chép bản dịch"); }
      catch { toast("Trình duyệt chặn sao chép"); }
    }
    if (a === "speak" && current) {
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(current.text);
        u.lang = { en: "en-US", ja: "ja-JP", zh: "zh-CN", ko: "ko-KR", fr: "fr-FR", de: "de-DE" }[res?.detectedLang] || "en-US";
        speechSynthesis.speak(u);
      } catch {}
    }
    if (a === "save" && res) {
      const { words = [] } = await chrome.storage.local.get("words");
      const a = current.ja?.analysis;
      const lemma = a?.lemma || res.lemma || current.text;
      if (!words.some((w) => w.lemma === lemma)) {
        words.push({ lemma, reading: a?.lemmaReading || a?.reading || res.ipa || "", meaning: res.translation, jlpt: null, example: "", exampleVi: "",
                     page: location.href, lang: res.detectedLang, addedAt: new Date().toISOString() });
        await chrome.storage.local.set({ words });
      }
      toast(`Đã lưu “${lemma}” vào sổ từ`);
    }
  }

  // ------------------------------------------------------------------ dịch khi rê chuột (chỉ khi người dùng bật)
  const HOVER_DELAY = 550;
  const HOVER_LIMIT = 900;
  const hoverSkip = [
    "input", "textarea", "select", "option", "button", "label", "[role=textbox]",
    "[contenteditable]:not([contenteditable=false])", "form", "pre", "code", "script", "style",
    "[hidden]", "[aria-hidden=true]", "[data-cnweb-no-translate]", "[translate=no]",
  ].join(",");
  const hoverBlock = "p,li,dt,dd,blockquote,figcaption,h1,h2,h3,h4,h5,h6,td,th";
  let hoverTimer = 0;
  let hoverClose = 0;
  let lastHover = null;

  function resetHover() {
    clearTimeout(hoverTimer);
    clearTimeout(hoverClose);
    lastHover = null;
  }

  function analysisEngaged() {
    const panel = root?.getElementById("hover-analysis");
    return Boolean(panel?.open || (root?.activeElement && panel?.contains(root.activeElement)));
  }

  function deferHoverClose() {
    if (!current?.hover || hoverClose || analysisEngaged()) return;
    hoverClose = setTimeout(() => {
      hoverClose = 0;
      if (analysisEngaged()) return;
      if (current?.hover) close();
      lastHover = null;
    }, 450);
  }

  function visibleHoverText(block, node, offset) {
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const parent = n.parentElement;
        const hidden = parent?.closest(hoverSkip);
        if (!parent || (hidden && block.contains(hidden))) return NodeFilter.FILTER_REJECT;
        const style = getComputedStyle(parent);
        return n.parentElement.getClientRects().length && style.visibility === "visible"
          ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    walker.currentNode = node;
    // Read only the visible neighborhood, not every node of a long paragraph. Keep inline words intact.
    let before = node.data.slice(Math.max(0, offset - HOVER_LIMIT), offset);
    let after = node.data.slice(offset, offset + HOVER_LIMIT);
    for (let i = 0, n; before.length < HOVER_LIMIT && i < 24 && (n = walker.previousNode()); i++) {
      before = (n.data.slice(-HOVER_LIMIT) + before).slice(-HOVER_LIMIT);
    }
    walker.currentNode = node;
    for (let i = 0, n; after.length < HOVER_LIMIT && i < 24 && (n = walker.nextNode()); i++) {
      after = (after + n.data.slice(0, HOVER_LIMIT)).slice(0, HOVER_LIMIT);
    }
    let text = before + after;
    if (text.length > HOVER_LIMIT) {
      const parts = typeof Intl.Segmenter === "function"
        ? new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(text)
        : null;
      const segment = parts?.containing(before.length);
      if (segment && segment.segment.length <= HOVER_LIMIT) text = segment.segment;
      else text = text.slice(Math.max(0, before.length - HOVER_LIMIT / 2),
                             Math.max(HOVER_LIMIT, before.length + HOVER_LIMIT / 2));
    }
    return text.replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, "").replace(/\s+/g, " ").trim();
  }

  function hoverInfo(x, y) {
    const caret = document.caretPositionFromPoint?.(x, y);
    const oldCaret = caret ? null : document.caretRangeFromPoint?.(x, y);
    const n = caret?.offsetNode || oldCaret?.startContainer;
    const offset = caret?.offset ?? oldCaret?.startOffset;
    const parent = n?.parentElement;
    if (n?.nodeType !== Node.TEXT_NODE || !parent || parent.closest(hoverSkip) || parent.isContentEditable) return null;
    const carrier = parent.closest(hoverBlock) || parent;
    if (["HTML", "BODY"].includes(carrier.tagName)) return null;
    // The caret API can snap to text while hovering nearby whitespace; require a glyph hit.
    const range = document.createRange();
    let hit = null;
    for (const pos of [offset, offset - 1]) {
      if (pos < 0 || pos >= n.length || !/\S/u.test(n.data[pos])) continue;
      range.setStart(n, pos);
      range.setEnd(n, pos + 1);
      const r = range.getBoundingClientRect();
      if (r.width && x >= r.left - 1 && x <= r.right + 1 && y >= r.top && y <= r.bottom) {
        hit = r;
        break;
      }
    }
    if (!hit) return null;
    const text = visibleHoverText(carrier, n, offset);
    if (!/\p{L}/u.test(text)) return null;
    const blockRect = carrier.getBoundingClientRect();
    const closeBlockEnd = blockRect.bottom >= hit.bottom && blockRect.bottom - hit.bottom <= 40;
    return { text, carrier, hover: true, rect: {
      left: Math.max(blockRect.left, hit.left - 160), right: hit.right,
      top: hit.top, bottom: closeBlockEnd ? blockRect.bottom : hit.bottom,
    } };
  }

  const hoverEnabled = () => enabled() && ["chrome", "google"].includes(S.pageHoverTranslate)
    && window === window.top && /^https?:$/.test(location.protocol);

  document.addEventListener("pointermove", (e) => {
    if (!hoverEnabled() || e.pointerType !== "mouse" || e.buttons || document.hidden) return;
    clearTimeout(hoverTimer);
    if (host && e.composedPath().includes(host)) {
      clearTimeout(hoverClose);
      hoverClose = 0;
      return;
    }
    if ((current && (!current.hover || analysisEngaged())) || selectionInfo()) return;
    const x = e.clientX, y = e.clientY;
    // Stable within a paragraph, but allow another sentence in long paragraphs to replace the card.
    if (current?.hover && !current.carrier.contains(e.target)) deferHoverClose();
    else {
      clearTimeout(hoverClose);
      hoverClose = 0;
    }
    hoverTimer = setTimeout(() => {
      if (!hoverEnabled() || document.hidden || (current && (!current.hover || analysisEngaged())) || selectionInfo()) return;
      let info;
      try { info = hoverInfo(x, y); } catch { return; }
      if (!info) {
        lastHover = null;
        deferHoverClose();
        return;
      }
      if (lastHover?.carrier === info.carrier && lastHover.text === info.text) return;
      clearTimeout(hoverClose);
      hoverClose = 0;
      lastHover = info;
      run(info);
    }, HOVER_DELAY);
  }, { capture: true, passive: true });

  document.addEventListener("pointerout", (e) => {
    if (e.relatedTarget) return;
    resetHover();
    deferHoverClose();
  }, true);
  window.addEventListener("scroll", (e) => {
    if (analysisEngaged() || (host && e.composedPath().includes(host))) return;
    resetHover();
    if (current?.hover) close();
  }, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    resetHover();
    if (current?.hover) close();
  });

  // ------------------------------------------------------------------ sự kiện
  document.addEventListener("mouseup", (e) => {
    if (!enabled() || e.button !== 0) return;
    // The transcript handles Japanese selections inside its own shadow tree.
    if (e.target.id === "cnweb-transcript-host" && e.composedPath().some(el => el.matches?.(".ja[lang=ja]"))) return;
    if (host && e.composedPath().includes(host)) return;         // bấm trong khung dịch
    setTimeout(() => {                                           // chờ trình duyệt cập nhật vùng chọn
      const info = selectionInfo();
      if (!info) return;
      if (current && current.text === info.text) return;
      if (info.text.length > 5000) { ensureHost(); current = info; wrap().innerHTML = ""; return; }
      if (S.selMode === "button") showButton(info); else run(info);
    }, 10);
  }, true);

  document.addEventListener("mousedown", (e) => {
    if (host && e.composedPath().includes(host)) {
      // Keep the caret and selection in the chat box / editor when a card button is pressed.
      if (current?.editable && e.composedPath().some((n) => n.matches?.("button,summary"))) e.preventDefault();
      return;
    }
    clearTimeout(hoverTimer);
    if (current) close();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === "KeyT" && current) {
      const summary = root.getElementById("hover-summary");
      if (summary) {
        e.preventDefault();
        clearTimeout(hoverTimer);
        clearTimeout(hoverClose);
        hoverClose = 0;
        summary.focus({ preventScroll: true });
      }
      return;
    }
    if (e.key !== "Escape") return;
    clearTimeout(hoverTimer);
    if (current) close();
  }, true);
  window.addEventListener("resize", () => { resetHover(); if (current) close(); });
  // Typing over the selected text in a chat box or editor makes the card stale.
  document.addEventListener("input", (e) => {
    if (current && !current.hover && !(host && e.composedPath().includes(host))) close();
  }, true);

  // ------------------------------------------------------------------ dịch khi sao chép
  // Viewers that draw their own selection (Google Docs canvas, Drive file preview, PDF viewers)
  // expose no DOM selection. Their copy handler still puts the text into the clipboard event:
  // read it there after Ctrl/Cmd+C.
  let lastPointer = null;
  const notePointer = (e) => { lastPointer = { x: e.clientX, y: e.clientY }; };
  document.addEventListener("pointerup", notePointer, true);
  document.addEventListener("contextmenu", notePointer, true);
  function copyTranslate(e) {
    if (!enabled() || (host && e.composedPath?.().includes(host))) return;
    if (window.innerWidth < 40 || window.innerHeight < 40) return;   // hidden helper frames
    let text = "";
    try { text = cleanText(e.clipboardData?.getData("text/plain")); } catch {}
    const sel = selectionInfo();
    if (!text) text = sel?.text || "";
    if (!usableText(text) || text.length > 5000 || current?.text === text) return;
    run({ text, rect: sel?.text === text && onScreen(sel.rect) ? sel.rect : pointerRect(), editable: Boolean(sel?.editable) || !sel });
  }
  // Viewers often copy from a hidden, off-screen textarea: anchor the card at the mouse instead.
  const onScreen = (r) => r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth
    && r.right - r.left > 2 && r.bottom - r.top > 2;
  function pointerRect() {
    const p = lastPointer || { x: window.innerWidth / 2 - 190, y: 96 };
    return { left: p.x, right: p.x, top: p.y - 18, bottom: p.y + 6 };
  }
  // Bubble phase on window: after the page has filled clipboardData.
  window.addEventListener("copy", copyTranslate);
  function hookDocs() {
    const frame = document.querySelector("iframe.docs-texteventtarget-iframe");
    const w = frame?.contentWindow;
    if (!w || w.__cnwebDocsHooked) return;
    try {
      w.__cnwebDocsHooked = true;
      w.addEventListener("copy", copyTranslate);   // Docs copies from this hidden iframe
    } catch {}
  }
  if (window === window.top && location.hostname === "docs.google.com") {
    hookDocs();
    document.addEventListener("focusin", hookDocs, true);
    setInterval(hookDocs, 2000);   // Docs replaces the iframe when it reloads the editor
  }

  document.addEventListener("click", (e) => {
    if (!host || !e.composedPath().includes(host)) return;
    const b = e.composedPath().find((n) => n.dataset && n.dataset.a);
    if (b) act(b.dataset.a);
  }, true);

  // menu chuột phải "Dịch … sang tiếng Việt"
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.type !== "translateSelection") return false;
    const info = selectionInfo() || { text: msg.text, rect: pointerRect() };
    run({ ...info, text: msg.text || info.text });
    sendResponse({ ok: true });
    return false;
  });
})();
