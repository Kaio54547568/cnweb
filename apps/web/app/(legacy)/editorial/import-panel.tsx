'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { describeError, EditorialError, send } from './editorial-api';

type Track = { id: string; language: string; name: string; kind: 'STANDARD' | 'ASR' | 'OTHER' };
type ImportState = {
  episodeId: string; status: string; attempts: number; maxAttempts: number; nextAttemptAt: string; updatedAt: string;
  lastError: string | null; discovery: { videoHasCaptions?: boolean | null; tracks?: Track[]; result?: string } | null;
  job: { sourceType: string; sourceUrl: string; rightsUrl: string; format: string; timeline: string } | null;
};
type Rights = { required: boolean; current: boolean;
  record: { draftId: string; transcriptSource: string; translationSource: string; permissionSource: string; reviewer: string;
    approvedAt: string } | null };
type Status = { import: ImportState | null; rights: Rights };

export const importStatusLabels: Record<string, string> = {
  NOT_CHECKED: 'Chưa kiểm tra phụ đề trên YouTube',
  CAPTIONS_DETECTED: 'Video có phụ đề tiếng Nhật',
  NO_CAPTIONS: 'Video không có phụ đề tiếng Nhật',
  NEEDS_PERMISSION: 'Chưa được cấp quyền tải phụ đề',
  IMPORT_AUTHORIZED: 'Đang chờ nhập',
  IMPORT_FAILED: 'Nhập thất bại',
  IMPORTED: 'Đã nhập vào bản nháp',
  REVIEW_REQUIRED: 'Đã nhập, chờ biên tập viên rà soát',
  PUBLISHED: 'Đã xuất bản',
};
const running = new Set(['IMPORT_AUTHORIZED']);
const imported = new Set(['IMPORTED', 'REVIEW_REQUIRED']);
const retryable = new Set(['IMPORT_FAILED', 'NEEDS_PERMISSION']);

/** Khu nhập phụ đề có nguồn và quyền của một tập, cùng ghi quyền dùng phụ đề cho bản nháp hiện tại. */
export function ImportPanel({ episodeId, draftId, hasPublishedOrDraft, onImported, report }: {
  episodeId: string; draftId: string | null; hasPublishedOrDraft: boolean;
  onImported: () => void; report: (message: string) => void;
}) {
  const [state, setState] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  // Keep the same DOM form (including its FileList) while the worker changes status.
  const [editingVersion, setEditingVersion] = useState<string>();
  const [source, setSource] = useState<'YOUTUBE' | 'FILE'>('FILE');
  const [format, setFormat] = useState<'srt' | 'vtt' | 'json'>('srt');

  // Giữ callback của cha trong ref để vòng tải không chạy lại mỗi lần cha render.
  const callbacks = useRef({ onImported, report });
  useEffect(() => { callbacks.current = { onImported, report }; });
  const sequence = useRef(0);

  const load = useCallback(async () => {
    const request = ++sequence.current;
    const next = await send<Status>('/imports/' + episodeId);
    if (request !== sequence.current) return;
    setState(next);
  }, [episodeId]);

  useEffect(() => {
    let cancelled = false;
    void load().catch((error: unknown) => { if (!cancelled) callbacks.current.report(describeError(error)); });
    return () => { cancelled = true; sequence.current++; };
  }, [load]);

  // Worker nhập mỗi 30 giây; hỏi lại trạng thái trong lúc việc còn chờ.
  const item = state?.import ?? null;
  const failed = !!item?.job && retryable.has(item.status);
  const editing = editingVersion !== undefined;
  const changed = editing && editingVersion !== (item?.updatedAt ?? '');
  const canQueue = !hasPublishedOrDraft && (!item?.job || failed);
  const ready = !draftId && !!item && imported.has(item.status);
  useEffect(() => {
    if (ready && !editing) callbacks.current.onImported();
  }, [ready, editing]);
  const waiting = !!item && (running.has(item.status) ||
    (item.status === 'IMPORT_FAILED' && failed && item.attempts < item.maxAttempts));
  useEffect(() => {
    if (!waiting || busy) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try { await load(); } catch { /* Retry after a transient network failure. */ }
      if (!cancelled) timer = setTimeout(poll, 5000);
    };
    timer = setTimeout(poll, 5000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [waiting, busy, load]);

  async function act(action: () => Promise<void>) {
    sequence.current++;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      if (error instanceof EditorialError && error.status === 409) await load().catch(() => undefined);
      report(describeError(error));
    } finally {
      setBusy(false);
    }
  }

  async function queue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canQueue || changed || ready || busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    await act(async () => {
      const job: Record<string, unknown> = { sourceType: source, language: 'ja',
        sourceUrl: String(data.get('sourceUrl') ?? '').trim(), rightsUrl: String(data.get('rightsUrl') ?? '').trim(),
        timeline: String(data.get('timeline') ?? 'episode') };
      if (source === 'YOUTUBE') {
        job.format = 'vtt';
        const trackId = String(data.get('trackId') ?? '');
        if (trackId) job.trackId = trackId;
      } else {
        const file = data.get('file');
        const uploaded = file instanceof File && file.name ? file : null;
        const chosen = uploaded ? uploaded.name.split('.').at(-1)?.toLowerCase() : format;
        if (chosen !== 'srt' && chosen !== 'vtt' && chosen !== 'json') throw new Error('Chọn tệp SRT, VTT hoặc JSON.');
        if (uploaded && uploaded.size > 1024 * 1024) throw new Error('Tệp lớn hơn 1 MB.');
        const text = uploaded ? await uploaded.text() : String(data.get('content') ?? '');
        if (!text.trim()) throw new Error('Chọn tệp hoặc dán nội dung phụ đề.');
        job.format = chosen;
        try { job.content = chosen === 'json' ? JSON.parse(text.replace(/^﻿/, '')) : text; }
        catch { throw new Error('Nội dung JSON không hợp lệ.'); }
      }
      if (failed && item) {
        if (!window.confirm('Thay việc nhập lỗi bằng nội dung mới? Nội dung cũ trong hàng đợi sẽ bị thay thế.')) return;
        job.replaceFailedAt = item.updatedAt;
      }
      await send('/imports/' + episodeId + '/queue', 'POST', job);
      form.reset();
      setEditingVersion(undefined);
      await load();
      report('Đã đưa vào hàng đợi. Bản nháp sẽ xuất hiện khi nhập xong.');
    });
  }

  async function saveRights(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (!draftId) return;
    await act(async () => {
      await send('/imports/' + episodeId + '/transcript-rights', 'PUT', { draftId,
        transcriptSource: String(data.get('transcriptSource') ?? '').trim(),
        translationSource: String(data.get('translationSource') ?? '').trim(),
        permissionSource: String(data.get('permissionSource') ?? '').trim() });
      await load();
      report('Đã ghi quyền dùng phụ đề và bản dịch cho bản nháp này.');
    });
  }

  const tracks = item?.discovery?.tracks ?? [];
  const currentRights = state?.rights.current && state.rights.record?.draftId === draftId;
  return (
    <fieldset disabled={busy}>
      <legend>Nhập phụ đề có nguồn và quyền</legend>
      {state === null ? <p>Đang tải trạng thái nhập…</p> : <>
        <p>Trạng thái: <strong>{importStatusLabels[item?.status ?? 'NOT_CHECKED'] ?? item?.status}</strong>
          {item && item.attempts > 0 && ` · ${item.attempts}/${item.maxAttempts} lần thử`}
          {item?.lastError && ` · ${item.lastError}`}
          {waiting && ' · Đang chờ worker xử lý…'}</p>
        {item?.discovery?.videoHasCaptions === false && <p>YouTube cho biết video này không có phụ đề.</p>}
        {tracks.length > 0 && <ul>{tracks.map((track) => <li key={track.id}>
          Phụ đề {track.language} · {track.kind === 'STANDARD' ? 'do người làm' : track.kind === 'ASR' ? 'tự động' : 'khác'}
          {track.name && ` · ${track.name}`}</li>)}</ul>}
        {item?.job && <p>Nguồn đã xếp hàng: {item.job.sourceType} · {item.job.format}</p>}
        <p>
          <button type="button" disabled={hasPublishedOrDraft || !!item?.job}
            onClick={() => void act(async () => {
              await send('/imports/' + episodeId + '/discover', 'POST');
              await load();
              report('Đã kiểm tra lại phụ đề trên YouTube. Nếu chưa có khóa YouTube trên máy chủ, hãy nhập bằng tệp.');
            })}>Kiểm tra phụ đề trên YouTube</button>{' '}
          <button type="button" disabled={!failed || hasPublishedOrDraft}
            onClick={() => void act(async () => {
              await send('/imports/' + episodeId + '/retry', 'POST');
              await load();
              report('Đã xếp lại hàng đợi.');
            })}>Thử lại</button>
        </p>
        {editing || (canQueue && !ready) ? <form key="queue" onSubmit={queue}
          onChange={() => { if (!editing) setEditingVersion(item?.updatedAt ?? ''); }}>
          {editing && ready ? <p role="status">
            Đã nhập xong. Hãy sao chép nội dung đang sửa trước khi mở bản nháp.{' '}
            <button type="button" onClick={() => {
              if (window.confirm('Bỏ nội dung chưa gửi và mở bản nháp vừa nhập?')) onImported();
            }}>Mở bản nháp vừa nhập</button>
          </p> : changed && <p role="status">
            Việc nhập đã thay đổi. Tệp và nội dung đang sửa vẫn được giữ.{' '}
            {canQueue && <button type="button" onClick={() => setEditingVersion(item?.updatedAt ?? '')}>
              Đã kiểm tra trạng thái mới
            </button>}
          </p>}
          <p><label>Nguồn phụ đề <select value={source}
            onChange={(event) => setSource(event.target.value as 'YOUTUBE' | 'FILE')}>
            <option value="FILE">Tệp hoặc nội dung có giấy phép</option>
            <option value="YOUTUBE" disabled={!tracks.some((track) => track.kind !== 'OTHER')}>Phụ đề YouTube của kênh đã cấp quyền</option>
          </select></label></p>
          {source === 'YOUTUBE' && <p><label>Bản phụ đề <select name="trackId">
            {tracks.filter((track) => track.kind !== 'OTHER').map((track) =>
              <option key={track.id} value={track.id}>{track.language} · {track.kind === 'STANDARD' ? 'do người làm' : 'tự động'}</option>)}
          </select></label></p>}
          {source === 'FILE' && <>
            <p><label>Tệp phụ đề <input name="file" type="file" accept=".json,.srt,.vtt" /></label></p>
            <details><summary>Dán nội dung thay cho tệp</summary>
              <p><label>Định dạng <select value={format} onChange={(event) => setFormat(event.target.value as typeof format)}>
                <option value="srt">SRT</option><option value="vtt">VTT</option><option value="json">JSON</option>
              </select></label></p>
              <label>Nội dung <textarea name="content" rows={5} /></label>
            </details>
          </>}
          <p><label>Đường dẫn nguồn phụ đề <input name="sourceUrl" type="url" required placeholder="https://" /></label></p>
          <p><label>Đường dẫn giấy phép hoặc xác nhận quyền <input name="rightsUrl" type="url" required placeholder="https://" /></label></p>
          <p><label>Mốc thời gian <select name="timeline" defaultValue="episode">
            <option value="episode">Tính từ đầu tập</option>
            <option value="video">Tính từ đầu video YouTube gốc</option>
          </select></label></p>
          <p><button disabled={!canQueue || changed || ready}>
            {failed ? 'Thay việc nhập lỗi và gửi lại' : 'Đưa vào hàng đợi nhập'}
          </button></p>
        </form> : <p>{item?.job ? 'Đã có việc nhập trong hàng đợi.'
          : 'Tập đã có bản nháp, hãy dùng ô nhập thủ công ở trên để thay bản nháp.'}</p>}
        {draftId && <form onSubmit={saveRights}>
          <h3>Quyền dùng phụ đề và bản dịch</h3>
          <p>{currentRights && state.rights.record
            ? `Đã ghi cho bản nháp này (${new Date(state.rights.record.approvedAt).toLocaleString('vi-VN')}).`
            : state.rights.required ? 'Cần ghi quyền cho đúng bản nháp này trước khi xuất bản. Mỗi lần lưu bản nháp mới phải ghi lại, nên hãy ghi sau khi sửa xong.'
              : 'Tập này không bắt buộc, chỉ ghi khi có giấy phép.'}
            {state.rights.record && !currentRights && ' Quyền đã ghi không thuộc bản nháp đang mở.'}</p>
          <p><label>Nguồn phụ đề <input name="transcriptSource" type="url" required placeholder="https://"
            defaultValue={state.rights.record?.transcriptSource} /></label></p>
          <p><label>Nguồn bản dịch <input name="translationSource" type="url" required placeholder="https://"
            defaultValue={state.rights.record?.translationSource} /></label></p>
          <p><label>Giấy phép <input name="permissionSource" type="url" required placeholder="https://"
            defaultValue={state.rights.record?.permissionSource} /></label></p>
          <p><button>Ghi quyền cho bản nháp này</button></p>
        </form>}
      </>}
    </fieldset>
  );
}
