// Hàm vẽ dùng chung cho content script (script thường, gắn vào window.CNWEB).
(() => {
  if (window.CNWEB) return;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtTime = (sec) => {
    if (sec == null || isNaN(sec)) return "--:--";
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  };
  const rubyHTML = (tok) => (tok.furigana || [[tok.surface, null]]).map(([b, rt]) =>
    rt ? `<ruby>${esc(b)}<rt>${esc(rt)}</rt></ruby>` : esc(b)).join("");

  function speakerTag(name, speakerMap, latin) {
    const sp = speakerMap[name];
    const label = latin ? `(${esc(sp?.display || name)}) ` : `（${esc(sp?.display || name)}）`;
    return `<span class="spk" style="color:${esc(sp?.color || "#9aa0b4")}">${label}</span>`;
  }

  /** Câu gốc → các span .w (tra từ được) có furigana. idx = vị trí cue để popup tìm lại token. */
  function cueHTML(cue, idx, speakerMap, latin = false) {
    if (cue.type !== "speech" || !cue.tokens?.length) return `<span class="nonspeech">${esc(cue.text)}</span>`;
    const prefix = cue.speaker && !cue.multiSpeaker ? speakerTag(cue.speaker, speakerMap, latin) : "";
    return prefix + cue.tokens.map((t, i) => {
      if (t.pos === "speaker") return speakerTag(t.lemma, speakerMap, latin);
      if (t.pos === "space") return " ";
      return `<span class="w${t.isWord || t.reading ? " word" : ""}" data-c="${idx}" data-i="${i}">${rubyHTML(t)}</span>`;
    }).join("");
  }

  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .root { --bg:#ffffff; --bg2:#f2f2f6; --fg:#1d1d24; --muted:#7c7c8a; --border:#e3e3ea; --accent:#e53945; --active:#2b2224;
          font-family: "Noto Sans JP", "Hiragino Sans", "Yu Gothic", system-ui, sans-serif; color: var(--fg); font-size: 14px; }
  @media (prefers-color-scheme: dark) { .root { --bg:#1b1b21; --bg2:#26262e; --fg:#ececf1; --muted:#9a9aa8; --border:#33333d; --active:#3a2a2d; } }
  .hidden { display: none !important; }
  button { font: inherit; color: inherit; cursor: pointer; }
  /* phụ đề trên video */
  .sub { position: fixed; pointer-events: none; display: flex; justify-content: center; z-index: 2; }
  .sub-box { position: relative; pointer-events: auto; max-width: 92%; text-align: center; padding: 6px 16px 8px; border-radius: 10px;
             background: rgba(0,0,0,.62); color: #fff; line-height: 1.25; }
  .hide-sub { position: absolute; right: -6px; top: -14px; width: 28px; height: 28px; border: 1px solid #ffffff66;
              border-radius: 50%; padding: 0; background: #161616ed; color: white; font: 21px/1 system-ui; }
  @media (hover: hover) {
    .sub-box:not(:hover):not(:focus-within) .hide-sub { opacity: 0; pointer-events: none; }
  }
  .hide-sub:hover { background: var(--accent); }
  .sub-box .ja { font-size: calc(26px * var(--scale,1)); font-weight: 700; line-height: 2; text-shadow: 0 1px 3px #000; }
  .sub-box .vi { font-size: calc(17px * var(--scale,1)); color: #f1f1f1; font-family: system-ui, sans-serif; margin-top: 2px; }
  .sub-box .romaji { font-size: calc(13px * var(--scale,1)); color: #ddd; font-family: system-ui, sans-serif; }
  .sub-box .hint { font-size: 12px; color: #ffb4b9; margin-top: 4px; font-family: system-ui, sans-serif; }
  .sub-box .nonspeech { color: #ccc; }
  .latin .ja { font-family: system-ui, "Segoe UI", Roboto, sans-serif; line-height: 1.35; }
  .sub-box.latin .ja { font-size: calc(24px * var(--scale,1)); font-weight: 600; }
  .body.latin .cue .ja { line-height: 1.5; padding-top: 4px; }
  ruby rt { font-size: .5em; opacity: .9; font-weight: 500; }
  .nofuri rt { visibility: hidden; }
  .w { border-radius: 4px; }
  .w.word { cursor: pointer; }
  .w.word:hover, .w.word.hl { background: rgba(229,57,69,.35); }
  .spk { font-size: .62em; font-weight: 700; margin-right: 4px; vertical-align: middle; }
  /* nút nổi */
  .fab { position: fixed; z-index: 3; pointer-events: auto; transform: translateX(-100%); padding: 0;
         width: 34px; height: 34px; border-radius: 50%; border: 0; background: transparent;
         box-shadow: 0 2px 8px #0005, 0 0 0 2px var(--accent); }
  .fab img { display: block; pointer-events: none; }
  .fab.off { box-shadow: 0 2px 8px #0005; }
  .fab:hover, .fab:focus-visible { outline: 2px solid white; outline-offset: 2px; }
  /* bảng transcript */
  .panel, .pop {
    --bg: light-dark(#ffffff,#171a23); --bg2: light-dark(#f2f4f8,#242936);
    --fg: light-dark(#192133,#f5f6fc); --muted: light-dark(#526077,#bac2d5);
    --border: light-dark(#e1e6ee,#333948); --accent: light-dark(#b52143,#ff8aa2);
    --active: light-dark(#fff0f3,#392530); --solid: light-dark(#bd2447,#cf3457);
    color: var(--fg); background: var(--bg); font-family: system-ui, sans-serif; line-height: 1.45;
  }
  .panel {
    position: fixed; z-index: 4; pointer-events: auto; border: 1px solid var(--border);
    border-radius: 17px; display: flex; flex-direction: column; container-type: inline-size;
    box-shadow: 0 14px 48px #090c1a40, 0 2px 8px #090c1a14; overflow: hidden;
  }
  .panel button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .head { display: flex; align-items: center; gap: 4px; padding: 12px 10px 10px 16px;
          cursor: grab; user-select: none; touch-action: none; }
  .head .title { flex: 1; margin: 0 4px; min-width: 0; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .head .sub2 { display: block; font-weight: 450; color: var(--muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
  .iconbtn { border: 0; background: transparent; width: 30px; height: 30px; border-radius: 8px; color: var(--muted); font-size: 18px; padding: 0; }
  .iconbtn:hover, .zoom button:hover { background: var(--bg2); color: var(--fg); }
  .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
  .tabs { display: flex; background: var(--bg2); padding: 3px; border-radius: 11px; margin: 0 12px; }
  .tab { flex: 1; border: 0; background: transparent; padding: 6px 4px; border-radius: 8px; color: var(--muted); font-size: 13px; font-weight: 600; }
  .tab.on { color: var(--fg); background: var(--bg); box-shadow: 0 1px 4px #0002; }
  .toggles { display: flex; gap: 6px; padding: 10px 12px; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
  .chip { border: 1px solid var(--border); background: transparent; border-radius: 8px; padding: 5px 9px; font-size: 12px; font-weight: 600; color: var(--muted); }
  .chip[aria-pressed=true] { background: var(--active); color: var(--accent); border-color: transparent; }
  .chip[data-k=autoPause][aria-pressed=true] { background: var(--solid); color: #fff; }
  .chip:hover { border-color: var(--accent); }
  .body { flex: 1; min-height: 0; overflow-anchor: none; overflow-y: auto; overscroll-behavior: contain; padding: 8px; scrollbar-width: thin; scrollbar-color: var(--border) transparent; }
  .cue { display: grid; grid-template-columns: 40px minmax(0,1fr); gap: 10px; padding: 12px 10px 14px; border-radius: 11px; min-height: 78px; }
  .cue:hover { background: var(--bg2); }
  .cue.on { background: var(--active); box-shadow: inset 3px 0 var(--accent), inset 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent); }
  .play { position: relative; justify-self: center; width: 28px; height: 28px; border-radius: 50%; border: 0; padding: 0 0 0 2px;
          background: var(--bg2); color: var(--muted); font-size: 10px; }
  .play span { position: absolute; left: 50%; transform: translateX(-50%); top: 32px; font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .cue.on .play, .play:hover { background: var(--solid) !important; color: white; }
  .cue .ja { font: 500 clamp(13px, calc(16px * var(--scale,1)), 32px)/1.65 "Noto Sans JP","Hiragino Sans",system-ui,sans-serif; overflow-wrap: anywhere; }
  .cue .tr, .cue .romaji { color: var(--muted); margin-top: 4px; font-size: clamp(12px, calc(14px * var(--scale,1)), 28px); line-height: 1.5; overflow-wrap: anywhere; }
  .cue .romaji { font-style: italic; }
  .foot, .zoom { display: flex; align-items: center; font-size: 12px; font-variant-numeric: tabular-nums; }
  .foot { justify-content: space-between; border-top: 1px solid var(--border); padding: 6px 24px; color: var(--muted); }
  .zoom button { background: transparent; border: 0; border-radius: 6px; color: var(--fg); font-size: 14px; font-weight: 600; height: 30px; width: 34px; }
  .zoom span { min-width: 44px; text-align: center; }
  .edge { position: absolute; touch-action: none; user-select: none; }
  .edge.n, .edge.s { left: 18px; right: 18px; height: 6px; }
  .edge.w, .e { top: 18px; bottom: 18px; width: 6px; }
  .nw, .ne, .sw, .se { width: 19px; height: 19px; }
  .nw, .ne, .n { top: 0; }
  .sw, .se, .edge.s { bottom: 0; }
  .nw, .sw, .edge.w { left: 0; }
  .ne, .se, .e { right: 0; }
  .se::after, .sw::after { content: ""; position: absolute; inset: 1px 5px 5px 1px; background: linear-gradient(135deg,transparent 44%,var(--muted) 45% 52%,transparent 53% 64%,var(--muted) 65% 72%,transparent 73%); }
  .sw::after { transform: scaleX(-1); left: 5px; right: 1px; }
  @container (max-width: 355px) {
    .toggles { padding: 8px; gap: 4px; }
    .chip { padding: 5px 6px; font-size: 11px; }
    .cue { padding-inline: 4px; gap: 6px; }
  }
  @media (max-height: 319px) {
    .panel { overflow-y: auto; }
    .body { flex: none; overflow: visible; }
  }
  .empty { padding: 26px 14px; text-align: center; color: var(--muted); line-height: 1.6; }
  .empty b { color: var(--fg); }
  .btn { border: 1px solid var(--border); background: var(--bg); border-radius: 10px; padding: 8px 12px; font-weight: 700; margin: 4px 0; width: 100%; }
  .btn.primary { background: var(--solid); color: #fff; border-color: var(--accent); }
  .btn:disabled { opacity: .5; cursor: default; }
  .err { color: var(--accent); font-size: 12.5px; margin-top: 8px; }
  .muted { color: var(--muted); }
  .bar { height: 6px; border-radius: 6px; background: var(--bg2); overflow: hidden; margin: 10px 0 6px; }
  .bar > div { height: 100%; background: var(--accent); transition: width .4s; }
  .now { background: var(--bg2); border-radius: 12px; padding: 10px; margin-bottom: 10px; }
  .now .meta { font-size: 11px; color: var(--muted); font-weight: 700; }
  .now .ja { font-size: 16px; line-height: 2; }
  .sec { font-size: 12px; font-weight: 800; color: var(--muted); margin: 12px 4px 6px; text-transform: uppercase; letter-spacing: .04em; }
  .item { border: 1px solid var(--border); border-radius: 10px; padding: 8px 10px; margin-bottom: 6px; }
  .item .big { font-size: 17px; font-weight: 700; }
  .item .rd { color: var(--accent); margin-left: 6px; }
  .jlpt { font-size: 10px; font-weight: 800; color: #fff; background: #6c8ebf; border-radius: 5px; padding: 1px 5px; margin-left: 6px; }
  .src { font-size: 10.5px; color: var(--muted); margin: 8px 4px; }
  select, input[type=number] { font: inherit; color: var(--fg); background: var(--bg); border: 1px solid var(--border); border-radius: 8px; padding: 4px 6px; }
  /* popup tra từ */
  .pop { position: fixed; z-index: 6; pointer-events: auto; width: min(320px, calc(100vw - 16px)); overflow-wrap: anywhere; max-height: calc(100vh - 16px); overflow: auto; background: var(--bg); color: var(--fg); border: 1px solid var(--border);
         border-radius: 12px; padding: 10px 12px; box-shadow: 0 8px 30px rgba(0,0,0,.3); }
  .panel .ja, .sub-box .ja { user-select: text; }
  .pop a { color: var(--accent); font-weight: 650; text-decoration: none; white-space: nowrap; font-size: 13px; }
  .pop a:hover { text-decoration: underline; }
  .pop .iconbtn, .pop .btn { flex: none; }
  .pop .hv { color: var(--muted); font-size: 12px; }
  .pop .s { flex: 1; min-width: 0; color: var(--fg); font-size: 22px; font-weight: 800; }
  .pop .r { color: var(--accent); font-weight: 600; }
  .pop .m { margin: 6px 0 8px; font-family: system-ui, sans-serif; }
  .pop .row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 11.5px; color: var(--muted); }
  .pop .row .btn { width: auto; margin: 0 0 0 auto; padding: 4px 10px; font-size: 12px; }
  .toast { position: fixed; left: 50%; bottom: 40px; transform: translateX(-50%); z-index: 7; background: #2b2224; color: #fff;
           padding: 8px 14px; border-radius: 10px; font-size: 13px; pointer-events: none; }
  `;
  window.CNWEB = { esc, fmtTime, rubyHTML, cueHTML, CSS };
})();
