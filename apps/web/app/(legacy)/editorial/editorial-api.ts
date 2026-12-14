export const base = '/api/v1/editorial';

export class EditorialError extends Error {
  constructor(readonly status: number, readonly code: string | undefined, message: string) {
    super(message);
  }
}

/** Thông báo tiếng Việt cho các mã lỗi của luồng duyệt và nhập phụ đề; mã khác dùng thông báo của máy chủ. */
const friendly: Record<string, string> = {
  APPROVAL_REQUIRED: 'Bản nháp chưa được duyệt. Hãy duyệt bản nháp trước khi xuất bản.',
  TRANSLATION_REQUIRED: 'Còn câu chưa có bản dịch tiếng Việt. Hãy dịch hết rồi duyệt.',
  EMPTY_TRANSCRIPT: 'Bản nháp chưa có câu nào.',
  SELF_APPROVAL_FORBIDDEN: 'Người lưu bản nháp không được tự duyệt. Hãy nhờ biên tập viên khác duyệt.',
  ANIME_TRANSCRIPT_RIGHTS_REQUIRED: 'Tập anime cần ghi quyền dùng phụ đề và bản dịch cho đúng bản nháp này trước khi xuất bản.',
  TRANSCRIPT_EXISTS: 'Tập đã có bản nháp hoặc đang có việc nhập trong hàng đợi.',
  IMPORT_CHANGED: 'Việc nhập đã thay đổi. Hãy kiểm tra trạng thái mới trước khi gửi lại.',
  INVALID_SPEAKER: 'Người nói không thuộc tập này. Hãy sửa hoặc bỏ speakerId trong tệp JSON rồi nhập lại.',
  NOTHING_TO_RETRY: 'Chỉ thử lại được việc nhập đã thất bại hoặc bị chặn quyền.',
  INVALID_RIGHTS: 'Cần đủ ba đường dẫn https: nguồn phụ đề, nguồn bản dịch và giấy phép.',
  INVALID_IMPORT: 'Thông tin nhập chưa hợp lệ. Kiểm tra đường dẫn https, định dạng và nội dung phụ đề.',
  RATE_LIMITED: 'Thao tác quá nhanh. Hãy đợi một lát rồi thử lại.',
};

export function describeError(error: unknown) {
  if (error instanceof EditorialError && error.code && friendly[error.code]) {
    const requestId = /\(requestId [^)]+\)/.exec(error.message)?.[0];
    return friendly[error.code] + (requestId ? ' ' + requestId : '');
  }
  return error instanceof Error ? error.message : 'Yêu cầu thất bại';
}

export async function send<T>(path: string, method = 'GET', payload?: unknown): Promise<T> {
  const result = await fetch(base + path, {
    method,
    ...(payload === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    }),
  });
  if (!result.ok) {
    const data = await result.json().catch(() => null);
    const requestId = result.headers.get('x-request-id');
    const message = data?.error?.message ?? 'Yêu cầu thất bại';
    throw new EditorialError(result.status, data?.error?.code,
      requestId ? `${message} (requestId ${requestId})` : message);
  }
  return result.status === 204 ? undefined as T : result.json();
}
