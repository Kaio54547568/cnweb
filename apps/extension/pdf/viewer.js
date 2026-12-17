// Trình đọc PDF của Puku: vẽ trang bằng pdf.js và phủ lớp chữ trong suốt, để bôi đen là dịch được
// (trình xem PDF có sẵn của Chrome không cho extension đọc vùng chọn).
import * as pdfjs from "../vendor/pdfjs/pdf.min.mjs";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;

const $ = (s) => document.querySelector(s);
const viewer = $("#viewer");
const CSS_PER_PT = 96 / 72;
const file = new URLSearchParams(location.search).get("file") || "";

let pdf = null;
let scale = CSS_PER_PT;      // CSS pixels per PDF point
let baseSize = null;         // first page at scale 1, used until a page is measured
const pages = [];

function notice(text, { grant = false } = {}) {
  $("#noticeText").textContent = text;
  $("#grant").hidden = !grant;
  $("#notice").hidden = false;
}

function fileUrl() {
  try {
    const u = new URL(file);
    return /^https?:$/.test(u.protocol) ? u : null;
  } catch { return null; }
}

async function download(url) {
  const r = await fetch(url.href, { credentials: "include" });
  if (!r.ok) throw new Error(`Máy chủ trả lỗi HTTP ${r.status}`);
  const total = Number(r.headers.get("content-length")) || 0;
  if (!r.body || !total) return new Uint8Array(await r.arrayBuffer());
  const reader = r.body.getReader();
  const out = new Uint8Array(total);
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.length > out.length) return new Uint8Array(await new Blob([out.subarray(0, got), value]).arrayBuffer());
    out.set(value, got);
    got += value.length;
    $("#name").textContent = `Đang tải PDF… ${Math.round((got / total) * 100)}%`;
  }
  return out.subarray(0, got);
}

async function start() {
  const url = fileUrl();
  if (!url) return notice("Không mở được: địa chỉ PDF không hợp lệ.");
  const native = new URL(url);
  native.hash = "puku-native";
  $("#native").href = native.href;
  const title = pdfjs.getPdfFilenameFromUrl(url.href) || url.hostname;
  document.title = `${title} · Study with Puku`;
  $("#name").textContent = "Đang tải PDF…";

  const origins = [`${url.origin}/*`];
  let data;
  try {
    data = await download(url);
  } catch (e) {
    const allowed = await chrome.permissions.contains({ origins }).catch(() => false);
    $("#name").textContent = title;
    if (!allowed) {
      return notice(`Để bôi đen là dịch, Puku cần quyền đọc file PDF từ ${url.hostname}. Chrome sẽ hỏi bạn một lần cho trang này.`, { grant: true });
    }
    return notice(`Không tải được PDF (${e.message}). Bấm “Trình xem Chrome” để mở bằng trình xem gốc.`);
  }
  $("#notice").hidden = true;

  try {
    pdf = await pdfjs.getDocument({
      data,
      cMapUrl: chrome.runtime.getURL("vendor/pdfjs/cmaps/"),
      cMapPacked: true,
      standardFontDataUrl: chrome.runtime.getURL("vendor/pdfjs/standard_fonts/"),
      isEvalSupported: false,
      enableXfa: false,
    }).promise;
  } catch (e) {
    $("#name").textContent = title;
    return notice(`File này không đọc được như PDF (${e.message}). Bấm “Trình xem Chrome” để thử trình xem gốc.`);
  }

  const meta = await pdf.getMetadata().catch(() => null);
  const docTitle = meta?.info?.Title?.trim();
  $("#name").textContent = docTitle || title;
  $("#name").title = url.href;
  if (docTitle) document.title = `${docTitle} · Study with Puku`;

  const first = await pdf.getPage(1);
  baseSize = first.getViewport({ scale: 1 });
  for (let num = 1; num <= pdf.numPages; num++) {
    const el = document.createElement("div");
    el.className = "page";
    el.dataset.page = num;
    viewer.appendChild(el);
    pages.push({ num, el, page: num === 1 ? first : null, size: num === 1 ? baseSize : null, state: "empty", task: null });
  }
  scale = Math.min(fitScale(), 1.5 * CSS_PER_PT);
  layout();
  viewer.focus({ preventScroll: true });
}

const fitScale = () => Math.max(0.25, (document.documentElement.clientWidth - 32) / baseSize.width);

function sizePage(p) {
  const s = p.size || baseSize;
  p.el.style.width = `${Math.floor(s.width * scale)}px`;
  p.el.style.height = `${Math.floor(s.height * scale)}px`;
  p.el.style.setProperty("--total-scale-factor", scale);
}

function clearPage(p) {
  p.task?.cancel();
  p.textLayer?.cancel();
  p.task = p.textLayer = p.token = null;
  p.el.replaceChildren();
  p.state = "empty";
}

function layout() {
  pages.forEach((p) => { clearPage(p); sizePage(p); });
  $("#zoomFit").textContent = `${Math.round((scale / CSS_PER_PT) * 100)}%`;
  update();
}

async function renderPage(p) {
  p.state = "rendering";
  const at = scale;
  const token = (p.token = {});
  const stale = () => p.token !== token || at !== scale;
  try {
    p.page ||= await pdf.getPage(p.num);
    if (!p.size) { p.size = p.page.getViewport({ scale: 1 }); sizePage(p); }
    if (stale()) return;
    const viewport = p.page.getViewport({ scale: at });
    const dpr = window.devicePixelRatio || 1;
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    const text = document.createElement("div");
    text.className = "textLayer";
    p.el.replaceChildren(canvas, text);
    p.task = p.page.render({ canvasContext: canvas.getContext("2d"), viewport, transform: dpr === 1 ? null : [dpr, 0, 0, dpr, 0, 0] });
    p.textLayer = new pdfjs.TextLayer({ textContentSource: p.page.streamTextContent(), container: text, viewport });
    await Promise.all([p.task.promise, p.textLayer.render()]);
    if (!stale()) p.state = "done";
  } catch (e) {
    if (!stale()) p.state = "empty";
  }
}

// Render pages near the screen; free canvases far away so long papers stay light.
let ticking = false;
function update() {
  if (ticking || !pdf) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    const h = window.innerHeight;
    const top = window.scrollY;
    let current = 1;
    for (const p of pages) {
      const y = p.el.offsetTop;
      const bottom = y + p.el.offsetHeight;
      if (y <= top + h / 3) current = p.num;
      const near = bottom > top - h && y < top + 2 * h;
      const far = bottom < top - 4 * h || y > top + 5 * h;
      if (near && p.state === "empty") renderPage(p);
      else if (far && p.state !== "empty") clearPage(p);
    }
    $("#pages").textContent = `${current} / ${pdf.numPages}`;
  });
}

function zoom(next) {
  if (!pdf) return;
  const root = document.documentElement;
  const ratio = window.scrollY / Math.max(1, root.scrollHeight);
  scale = Math.min(5 * CSS_PER_PT, Math.max(0.25 * CSS_PER_PT, next));
  layout();
  window.scrollTo(0, ratio * root.scrollHeight);
}

window.addEventListener("scroll", update, { passive: true });
window.addEventListener("resize", update);
$("#zoomIn").addEventListener("click", () => zoom(scale * 1.2));
$("#zoomOut").addEventListener("click", () => zoom(scale / 1.2));
$("#zoomFit").addEventListener("click", () => zoom(fitScale()));
document.addEventListener("keydown", (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
  if (e.key === "=" || e.key === "+") { e.preventDefault(); zoom(scale * 1.2); }
  else if (e.key === "-") { e.preventDefault(); zoom(scale / 1.2); }
  else if (e.key === "0") { e.preventDefault(); zoom(fitScale()); }
});
$("#grant").addEventListener("click", async () => {
  const url = fileUrl();
  const ok = await chrome.permissions.request({ origins: [`${url.origin}/*`] }).catch(() => false);
  if (ok) start();
  else notice("Chưa có quyền nên chưa mở được. Bạn vẫn có thể bấm “Trình xem Chrome”.", { grant: true });
});

start();
