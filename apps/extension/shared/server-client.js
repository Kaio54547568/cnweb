// Narrow network adapter. Kotoba receives public video IDs or user-requested dictionary terms, never page URLs.
(() => {
  const conn = globalThis.KOTOBA_CONNECTION;
  const failure = (status, error) => ({ ok: false, status, error });
  const directPath = /^(?:\/api\/(?:health|translate|analyze-ja|jobs(?:\/subtitle)?|(?:videos|jobs)\/[\w-]+)|\/api\/resolve\?url=[^#]+)$/;
  async function json(base, path, method = 'GET', body) {
    try {
      const response = await fetch(base + path, { method, credentials: 'omit', referrerPolicy: 'no-referrer',
        redirect: 'error', headers: body ? { 'Content-Type': 'application/json' } : {},
        signal: AbortSignal.timeout(25000), body: body ? JSON.stringify(body) : undefined });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const detail = data?.detail ?? data?.error?.message;
        return failure(response.status, typeof detail === 'string' ? detail : 'Máy chủ trả lỗi HTTP ' + response.status);
      }
      if (!data || typeof data !== 'object') return failure(502, 'Máy chủ không trả JSON của Kotoba/Transcript. Kiểm tra địa chỉ và phiên bản.');
      return { ok: true, status: response.status, data };
    } catch (error) {
      return failure(0, error?.name === 'TimeoutError' ? 'Máy chủ phản hồi quá lâu.' : 'Không kết nối được máy chủ đã chọn. Kiểm tra địa chỉ, quyền truy cập và kết nối mạng.');
    }
  }
  async function call(msg, settings) {
    let base;
    try { base = conn.server(settings); } catch (e) { return failure(400, e.message); }
    const { path, method = 'GET', body } = msg;
    if (typeof path !== 'string') return failure(400, 'Thiếu đường dẫn API.');
    if (conn.mode(settings) === 'direct') {
      if (!directPath.test(path) || !['GET', 'POST'].includes(method)) return failure(400, 'Thao tác không hợp lệ.');
      return json(base, path, method, body);
    }
    if (path === '/api/health' && method === 'GET') {
      const r = await json(base, '/api/v1/extension/status');
      if (r.status === 404) return failure(404, 'Máy chủ này chưa có điểm kết nối extension Kotoba. Kiểm tra phiên bản đã triển khai.');
      if (r.ok && !(r.data.service === 'kotoba-extension' && r.data.version === 1)) return failure(502, 'Website chưa hỗ trợ phiên bản kết nối Kotoba.');
      return r;
    }
    if (path.startsWith('/api/resolve?') && method === 'GET') {
      const id = conn.youtubeId(new URLSearchParams(path.split('?').slice(1).join('?')).get('url'));
      if (!id) return { ok: true, status: 200, data: { exists: false, source: 'kotoba' } }; // no request for other sites
      const r = await json(base, '/api/v1/extension/videos/' + id);
      if (r.ok && (typeof r.data.exists !== 'boolean' || r.data.exists && !Array.isArray(r.data.document?.cues))) return failure(502, 'Dữ liệu hội thoại không hợp lệ.');
      return r;
    }
    if (path === '/api/dictionary-term' && method === 'GET' && typeof msg.term === 'string' && msg.term.trim() && msg.term.length <= 80)
      return json(base, '/api/v1/dictionary?' + new URLSearchParams({ q: msg.term }));
    return failure(409, 'Chức năng này cần máy Transcript riêng. Chế độ Kotoba không gọi AI hoặc tạo job.');
  }
  globalThis.KOTOBA_API = { call };
})();
