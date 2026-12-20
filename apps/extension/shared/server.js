// Chrome classic scripts and the MV3 worker share this small, side-effect-free configuration contract.
(() => {
  const WEB = 'https://kotoba-lilac.vercel.app';
  const DIRECT = 'http://localhost:8000';
  const mode = (s = {}) => s.serverMode === 'kotoba' || s.serverMode === 'direct' ? s.serverMode
    : s.server ? 'direct' : 'kotoba'; // Preserve the previous install's explicit server.
  function origin(raw) {
    const url = new URL(raw);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
        (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))) throw new Error('Dùng một địa chỉ HTTPS (hoặc HTTP localhost), không kèm đường dẫn hay thông tin đăng nhập.');
    return url.origin;
  }
  // Host permissions apply to all ports; requests themselves still use the exact saved origin.
  const permission = (raw) => { const url = new URL(origin(raw)); return url.protocol + "//" + url.hostname + "/*"; };
  const server = (s = {}) => origin(mode(s) === 'direct' ? s.server || DIRECT : s.kotobaOrigin || WEB);
  function youtubeId(raw) {
    try {
      const u = new URL(raw);
      if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) return null;
      const yt = ['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(u.hostname);
      const id = u.hostname === 'youtu.be' ? u.pathname.slice(1) : yt && u.pathname === '/watch' ? u.searchParams.get('v')
        : yt ? u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)\/?$/)?.[1] : null;
      return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    } catch { return null; }
  }
  globalThis.KOTOBA_CONNECTION = { WEB, DIRECT, mode, origin, permission, server, youtubeId };
})();
