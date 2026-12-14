'use client';

import { useCallback, useState, type FormEvent } from 'react';
import { YouTubePlayer } from '../../../figma-ui/components/YouTubePlayer';
import { describeError, EditorialError, send } from './editorial-api';
import { ImportPanel } from './import-panel';

type Episode = { id: string; title: string; visibility: 'SAMPLE' | 'MEMBER';
  publishedId: string | null; seriesId: string | null; episodeNumber: number | null; channelId: string | null;
  durationMs?: number | null; level?: string | null; genre?: string | null;
  animeStatus?: string | null; animeVerifiedUntil?: string | null; seasonNumber?: number; youtubeId?: string;
  animeEvidence?: { reason?: string; checkedAt?: string; method?: string; evidence?: { channelId?: string } };
  transcriptIngest?: { status: string; attempts: number; lastError: string | null } | null };
type EpisodePage = { episodes: Episode[]; page: number; hasMore: boolean };
type Channel = { id: string; name: string };
type Series = { id: string; title: string; slug: string; level: string | null; genre: string | null;
  channelId: string | null };
type Speaker = { id: string; name: string };
type Cue = { id: string; startMs: number; endMs: number; text: string; translation: string; speakerId?: string;
  grammarNote?: string; level?: string };
type CueEdit = Partial<Pick<Cue, 'startMs' | 'endMs' | 'text' | 'translation' | 'speakerId' | 'grammarNote' | 'level'>>;
const jlptLevels = ['N5', 'N4', 'N3', 'N2', 'N1'];
type Revision = { id: string; nlpStatus: string };
type Draft = Revision & { cues: Cue[]; approvedAt?: string | null; approvedById?: string | null };
type Format = 'srt' | 'vtt' | 'json';

function EmbedCheck({ videoId, evidence }: { videoId: string; evidence: Episode['animeEvidence'] }) {
  const [opened, setOpened] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState('');
  const [code, setCode] = useState<number>();
  return (
    <div className="my-3 space-y-2">
      <p>ID {videoId}{evidence?.evidence?.channelId && ` · Kênh ${evidence.evidence.channelId}`}</p>
      <a href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noreferrer">Kiểm tra phát trực tiếp trên YouTube</a>
      {evidence?.checkedAt && <p>Kiểm chứng đã lưu {new Date(evidence.checkedAt).toLocaleString('vi-VN')} · {evidence.reason}</p>}
      <button type="button" onClick={() => setOpened(!opened)}>{opened ? 'Đóng kiểm tra' : 'Kiểm tra IFrame'}</button>
      {opened && (
        <>
          <div className="relative aspect-video max-w-2xl">
            <YouTubePlayer videoId={videoId} autoplay={false} nativeControls
              onReady={(_, length) => setDuration(length)} onDuration={setDuration}
              onTime={setTime} onPlayingChange={() => undefined} onError={(message, playerCode) => {
                setError(message);
                setCode(playerCode);
              }} />
          </div>
          <p>Vị trí {Math.floor(time)} / {Math.round(duration)} giây. Ghi nhận kết quả từ trình duyệt tại Việt Nam.</p>
          {error && <p role="alert">{code && `IFrame ${code} · `}{error}
            {(code === 101 || code === 150) && ' Đối chiếu thông báo YouTube và thử phát trực tiếp để xác định nguyên nhân.'}</p>}
        </>
      )}
    </div>
  );
}
// Bản nháp gửi lại mà thiếu grammarNote/level sẽ bị xóa giá trị cũ, nên luôn giữ cả hai.
const isNewCue = (id: string) => id.startsWith('new:');
const editableCue = ({ id, startMs, endMs, text, translation, speakerId, grammarNote, level }: Cue) => ({
  ...(isNewCue(id) ? {} : { id }), startMs, endMs, text: text.trim(), translation: translation.trim(), speakerId,
  grammarNote: grammarNote?.trim() || undefined, level: level || undefined,
});
const sameCue = (left: Cue, right: Cue) => left.id === right.id && left.startMs === right.startMs &&
  left.endMs === right.endMs && left.text === right.text && left.translation === right.translation &&
  (left.speakerId ?? '') === (right.speakerId ?? '') && (left.grammarNote ?? '') === (right.grammarNote ?? '') &&
  (left.level ?? '') === (right.level ?? '');
let newCueCounter = 0;
const nlpLabels: Record<string, string> = {
  PENDING: 'Đang chờ xử lý', READY: 'Đã xử lý', FAILED: 'Xử lý thất bại', SUPERSEDED: 'Đã được thay thế',
};

function ChannelSelect({ channels, value, disabled }: {
  channels: Channel[]; value?: string | null; disabled?: boolean;
}) {
  return <select name="channelId" defaultValue={value ?? ''} disabled={disabled}>
    <option value="">Không gán</option>
    {channels.map((channel) => <option key={channel.id} value={channel.id}>{channel.name}</option>)}
  </select>;
}

/** Trình độ và thể loại riêng của tập lẻ; tập trong series kế thừa từ series. */
function EpisodeLabelFields({ item, disabled }: { item?: Episode; disabled: boolean }) {
  return <>
    <label>Trình độ của tập lẻ <select name="level" defaultValue={item?.level ?? ''} disabled={disabled}>
      <option value="">Chưa xác định</option>
      {jlptLevels.map((level) => <option key={level}>{level}</option>)}
    </select></label>{' '}
    <label>Thể loại của tập lẻ <input name="genre" maxLength={80} defaultValue={item?.genre ?? ''}
      disabled={disabled} /></label>{' '}
  </>;
}

function SeriesFields({ channels, item }: { channels: Channel[]; item?: Series }) {
  return <>
    <label>Trình độ <select name="level" defaultValue={item?.level ?? ''}>
      <option value="">Chưa xác định</option>
      {jlptLevels.map((level) => <option key={level}>{level}</option>)}
    </select></label>{' '}
    <label>Thể loại <input name="genre" maxLength={80} defaultValue={item?.genre ?? ''} /></label>{' '}
    <label>Kênh <ChannelSelect channels={channels} value={item?.channelId} /></label>{' '}
  </>;
}

async function readDraft(episodeId: string): Promise<Draft | null> {
  try {
    return await send<Draft>('/episodes/' + episodeId + '/draft');
  } catch (error) {
    if (error instanceof EditorialError && error.status === 404) return null;
    throw error;
  }
}

function CueTable({ cues, speakers, change, remove, split, add }: {
  cues: Cue[]; speakers: Speaker[] | null; change: (id: string, edit: CueEdit) => void;
  remove: (id: string) => void; split: (id: string) => void; add: (afterId: string | null) => void;
}) {
  const [missingIds, setMissingIds] = useState<Set<string> | null>(null);
  const [page, setPage] = useState(1);
  const rows = missingIds ? cues.filter((cue) => missingIds.has(cue.id)) : cues;
  const pageSize = 50;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * pageSize;
  const seconds = (value: string, fallback: number) => {
    const parsed = Number(value);
    return value.trim() && Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 1000) : fallback;
  };

  return <>
    <p><label><input type="checkbox" checked={missingIds !== null} onChange={(event) => {
      setMissingIds(event.target.checked ? new Set(cues.filter((cue) => !cue.translation.trim()).map(({ id }) => id)) : null);
      setPage(1);
    }} /> Chỉ hiện câu thiếu bản dịch</label>{' '}
    <button type="button" onClick={() => add(null)}>Thêm câu ở đầu</button></p>
    {rows.length === 0 ? <p>Không có câu thiếu bản dịch.</p> : <>
      <p>
        <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Trang câu trước</button>{' '}
        Trang câu {currentPage}/{pageCount}{' '}
        <button type="button" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Trang câu sau</button>
      </p>
      <table>
        <thead><tr><th>Thời gian (giây)</th><th>Câu gốc</th><th>Bản dịch tiếng Việt</th><th>Người nói</th>
          <th>Ngữ pháp và trình độ</th><th>Thao tác</th></tr></thead>
        <tbody>{rows.slice(start, start + pageSize).map((cue) => <tr key={cue.id}>
          <td>
            <input key={'s' + cue.startMs} type="number" min={0} step={0.001} aria-label={'Bắt đầu: ' + cue.text} style={{ width: '6.5em' }}
              defaultValue={(cue.startMs / 1000).toFixed(3)}
              onBlur={(event) => change(cue.id, { startMs: seconds(event.target.value, cue.startMs) })} />–
            <input key={'e' + cue.endMs} type="number" min={0} step={0.001} aria-label={'Kết thúc: ' + cue.text} style={{ width: '6.5em' }}
              defaultValue={(cue.endMs / 1000).toFixed(3)}
              onBlur={(event) => change(cue.id, { endMs: seconds(event.target.value, cue.endMs) })} />
            {cue.endMs <= cue.startMs && <p role="alert">Giờ kết thúc phải sau giờ bắt đầu.</p>}
          </td>
          <td><textarea id={'cue-text-' + cue.id} aria-label={'Câu gốc: ' + cue.text} rows={2} maxLength={1000}
            value={cue.text} onChange={(event) => change(cue.id, { text: event.target.value })} /></td>
          <td><textarea aria-label={'Bản dịch: ' + cue.text} rows={2} maxLength={1000}
            value={cue.translation} onChange={(event) => change(cue.id, { translation: event.target.value })} /></td>
          <td><select aria-label={'Người nói: ' + cue.text} value={cue.speakerId ?? ''} disabled={!speakers}
            onChange={(event) => change(cue.id, { speakerId: event.target.value || undefined })}>
            <option value="">Không gán</option>
            {speakers?.map((speaker) => <option key={speaker.id} value={speaker.id}>{speaker.name}</option>)}
          </select></td>
          <td>
            <textarea aria-label={'Ghi chú ngữ pháp: ' + cue.text} rows={2} maxLength={2000}
              placeholder="Ghi chú ngữ pháp" value={cue.grammarNote ?? ''}
              onChange={(event) => change(cue.id, { grammarNote: event.target.value })} />
            <select aria-label={'Trình độ câu: ' + cue.text} value={cue.level ?? ''}
              onChange={(event) => change(cue.id, { level: event.target.value || undefined })}>
              <option value="">Không gán trình độ</option>
              {jlptLevels.map((level) => <option key={level}>{level}</option>)}
            </select>
          </td>
          <td>
            <button type="button" onClick={() => add(cue.id)}>Thêm câu sau</button>{' '}
            <button type="button" onClick={() => split(cue.id)}>Tách tại con trỏ</button>{' '}
            <button type="button" onClick={() => remove(cue.id)}>Xóa câu</button>
          </td>
        </tr>)}</tbody>
      </table>
    </>}
  </>;
}

export function EpisodeEditor({ initialPage, initialSeries, initialChannels }: {
  initialPage: EpisodePage; initialSeries: Series[]; initialChannels: Channel[];
}) {
  const [episodePage, setEpisodePage] = useState(initialPage);
  const [search, setSearch] = useState('');
  const [series, setSeries] = useState(initialSeries);
  const [channels, setChannels] = useState(initialChannels);
  const [speakers, setSpeakers] = useState<Speaker[] | null>(null);
  const [current, setCurrent] = useState<Episode | null>(null);
  const [seriesToEdit, setSeriesToEdit] = useState('');
  const [newEpisodeSeries, setNewEpisodeSeries] = useState('');
  const [groupSeries, setGroupSeries] = useState('');
  const [draft, setDraft] = useState<Draft | null>();
  const [working, setWorking] = useState<Cue[] | null>(null);
  const [conflict, setConflict] = useState(false);
  const [format, setFormat] = useState<Format>('json');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const episodeId = current?.id ?? '';
  const path = '/episodes/' + episodeId;
  const items = current && !episodePage.episodes.some((item) => item.id === current.id)
    ? [current, ...episodePage.episodes] : episodePage.episodes;
  const editingSeries = series.find((item) => item.id === seriesToEdit);
  const cues = working ?? draft?.cues ?? [];
  const dirty = !!draft && !!working && (working.length !== draft.cues.length ||
    working.some((cue, index) => !sameCue(cue, draft.cues[index])));
  const missing = cues.filter(({ translation }) => !translation.trim()).length;
  const approved = !!draft?.approvedAt;
  const reportMessage = useCallback((text: string) => setMessage(text), []);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      if (error instanceof EditorialError && error.code === 'REVISION_CONFLICT') {
        setConflict(true);
        setMessage('Bản nháp đã được thay đổi ở phiên khác. Phần đang sửa vẫn còn trên màn hình. Hãy đối chiếu trước khi tải bản nháp mới.');
      } else {
        setMessage(describeError(error));
      }
    } finally {
      setBusy(false);
    }
  }

  function confirmDiscard() {
    return !dirty || window.confirm('Bỏ thay đổi chưa lưu trong bản nháp đang mở?');
  }

  function updateEpisode(changes: Partial<Episode>) {
    setCurrent((item) => item && { ...item, ...changes });
    setEpisodePage((previous) => ({ ...previous, episodes: previous.episodes.map((item) =>
      item.id === episodeId ? { ...item, ...changes } : item) }));
  }

  async function openEpisode(episode: Episode | null) {
    setCurrent(episode);
    setGroupSeries(episode?.seriesId ?? '');
    setDraft(undefined);
    setWorking(null);
    setConflict(false);
    setSpeakers(null);
    setFormat('json');
    if (!episode) return;
    const results = await Promise.allSettled([
      readDraft(episode.id).then(setDraft),
      send<Speaker[]>('/episodes/' + episode.id + '/speakers').then(setSpeakers),
    ]);
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
  }

  async function findEpisodes(q: string, page: number) {
    const params = new URLSearchParams({ q, page: String(page) });
    setEpisodePage(await send<EpisodePage>('/episodes?' + params));
    setSearch(q);
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmDiscard()) return;
    const form = new FormData(event.currentTarget);
    await run(async () => {
      const payload = Object.fromEntries(form);
      const episode = await send<Episode>('/episodes', 'POST', {
        ...payload, episodeNumber: payload.episodeNumber ? Number(payload.episodeNumber) : null,
      });
      await openEpisode({ ...episode, publishedId: null });
      setMessage('Đã tạo tập. Bạn có thể nhập phụ đề.');
    });
  }

  async function startImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmDiscard()) return;
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    await run(async () => {
      const result = await send<{ episode: Episode }>('/imports', 'POST', body);
      form.reset();
      await openEpisode({ ...result.episode, publishedId: null });
      setMessage('Đã tạo tập. Xem trạng thái phụ đề ở mục Nhập phụ đề bên dưới.');
    });
  }

  async function reloadDraft() {
    const loaded = await readDraft(episodeId);
    setDraft(loaded);
    setWorking(null);
    setConflict(false);
    setMessage(loaded ? 'Đã tải bản nháp.' : 'Tập chưa có bản nháp.');
  }

  async function refreshNlp() {
    if (!draft) return;
    const loaded = await readDraft(episodeId);
    if (loaded?.id !== draft.id) throw new EditorialError(409, 'REVISION_CONFLICT', 'Draft changed');
    setDraft({ ...draft, nlpStatus: loaded.nlpStatus });
    setMessage('Đã cập nhật trạng thái NLP.');
  }

  async function importSubtitles(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft === undefined || conflict) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get('file');
    const uploaded = file instanceof File && file.name ? file : null;
    const inputFormat = uploaded ? uploaded.name.split('.').at(-1)?.toLowerCase() : format;
    await run(async () => {
      if (inputFormat !== 'json' && inputFormat !== 'srt' && inputFormat !== 'vtt') {
        throw new Error('Chọn tệp SRT, VTT hoặc JSON.');
      }
      if (uploaded && uploaded.size > 1024 * 1024) throw new Error('Tệp lớn hơn 1 MB.');
      if (draft && !window.confirm('Thay toàn bộ bản nháp hiện tại?' + (inputFormat !== 'json'
        ? ' Nhập lại SRT/VTT tạo ID câu mới. Bookmark của các câu cũ có thể không còn mở được.'
        : ' Chỉ các câu giữ ID hợp lệ trong JSON mới giữ được liên kết bookmark.'))) return;
      const text = uploaded ? await uploaded.text() : String(data.get('content') ?? '');
      if (!text.trim()) throw new Error('Chọn tệp hoặc dán nội dung phụ đề trước khi nhập.');
      let content: unknown = text;
      if (inputFormat === 'json') {
        try { content = JSON.parse(text.replace(/^\uFEFF/, '')); }
        catch { throw new Error('Tệp hoặc nội dung JSON không hợp lệ.'); }
      }
      const revision = await send<Revision>(path + '/draft', 'PUT', {
        expectedDraftId: draft?.id ?? null, format: inputFormat, content,
      });
      form.reset();
      setDraft(undefined);
      setWorking(null);
      try {
        const loaded = await readDraft(episodeId);
        if (loaded?.id !== revision.id) throw new EditorialError(409, 'REVISION_CONFLICT', 'Draft changed');
        setDraft(loaded);
      } catch (error) {
        throw new Error('Đã nhập phụ đề, nhưng chưa mở được bản vừa lưu. Hãy tải lại bản nháp.' +
          (error instanceof Error ? ' ' + error.message : ''));
      }
      setMessage('Đã nhập phụ đề vào bản nháp.');
    });
  }

  async function saveEdits() {
    if (!draft || !dirty || conflict) return;
    const bad = cues.find((cue) => !cue.text.trim() || cue.endMs <= cue.startMs);
    if (bad) throw new Error(!bad.text.trim() ? 'Có câu chưa có nội dung tiếng Nhật.'
      : `Câu "${bad.text.slice(0, 20)}" có giờ kết thúc không sau giờ bắt đầu.`);
    const clean = [...cues].sort((left, right) => left.startMs - right.startMs).map(editableCue);
    const revision = await send<Revision>(path + '/draft', 'PUT', {
      expectedDraftId: draft.id, format: 'json', content: { cues: clean },
    });
    // Lưu tạo bản nháp mới nên mất trạng thái duyệt; tải lại để lấy ID thật của các câu mới.
    const loaded = await readDraft(episodeId);
    if (loaded?.id !== revision.id) throw new EditorialError(409, 'REVISION_CONFLICT', 'Draft changed');
    setDraft(loaded);
    setWorking(null);
    setMessage(approved ? 'Đã lưu bản nháp. Bản nháp mới cần được duyệt lại.' : 'Đã lưu bản nháp.');
  }

  function downloadDraft() {
    if (!draft) return;
    const json = JSON.stringify({ cues: draft.cues.map(editableCue) }, null, 2);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'phu-de-' + episodeId + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  function changeCue(id: string, edit: CueEdit) {
    if (!draft) return;
    setWorking((previous) => (previous ?? draft.cues).map((cue) => cue.id === id ? { ...cue, ...edit } : cue));
  }

  function removeCue(id: string) {
    if (!draft || !window.confirm('Xóa câu này khỏi bản nháp? Bookmark trỏ tới câu này có thể không còn mở được.')) return;
    setWorking((previous) => (previous ?? draft.cues).filter((cue) => cue.id !== id));
  }

  function addCue(afterId: string | null) {
    if (!draft) return;
    setWorking((previous) => {
      const list = previous ?? draft.cues;
      const index = afterId === null ? -1 : list.findIndex((cue) => cue.id === afterId);
      const before = index >= 0 ? list[index] : undefined;
      const next = list[index + 1];
      const startMs = before ? before.endMs : 0;
      const endMs = Math.max(startMs + 1000, Math.min(startMs + 2000, next ? next.startMs : startMs + 2000));
      newCueCounter += 1;
      const created: Cue = { id: 'new:' + newCueCounter, startMs, endMs, text: '', translation: '' };
      return [...list.slice(0, index + 1), created, ...list.slice(index + 1)];
    });
  }

  function splitCue(id: string) {
    if (!draft) return;
    const area = document.getElementById('cue-text-' + id);
    const at = area instanceof HTMLTextAreaElement ? area.selectionStart : 0;
    const list = working ?? draft.cues;
    const cue = list.find((item) => item.id === id);
    if (!cue) return;
    const first = cue.text.slice(0, at).trim();
    const second = cue.text.slice(at).trim();
    if (!first || !second) {
      setMessage('Đặt con trỏ vào giữa nội dung câu gốc rồi bấm Tách tại con trỏ.');
      return;
    }
    // Chia giờ theo tỷ lệ số ký tự; biên tập viên chỉnh lại sau nếu cần.
    const middle = Math.min(cue.endMs - 1, Math.max(cue.startMs + 1,
      Math.round(cue.startMs + (cue.endMs - cue.startMs) * first.length / (first.length + second.length))));
    newCueCounter += 1;
    const tail: Cue = { id: 'new:' + newCueCounter, startMs: middle, endMs: cue.endMs, text: second, translation: '',
      speakerId: cue.speakerId, level: cue.level };
    setWorking(list.flatMap((item) => item.id === id ? [{ ...cue, text: first, endMs: middle }, tail] : [item]));
  }

  async function approve() {
    if (!draft || dirty || missing || conflict || approved) return;
    if (!window.confirm('Xác nhận đã kiểm tra nội dung và bản dịch của tất cả các câu và duyệt bản nháp này?')) return;
    await run(async () => {
      const result = await send<{ approvedAt: string; approvedById: string }>(path + '/approval', 'POST', { draftId: draft.id });
      setDraft({ ...draft, approvedAt: result.approvedAt, approvedById: result.approvedById });
      setMessage('Đã duyệt bản nháp. Bây giờ có thể xuất bản.');
    });
  }

  async function revokeApproval() {
    if (!draft || !approved || !window.confirm('Rút lại việc duyệt bản nháp này?')) return;
    await run(async () => {
      await send(path + '/approval', 'DELETE', { draftId: draft.id });
      setDraft({ ...draft, approvedAt: null, approvedById: null });
      setMessage('Đã rút duyệt.');
    });
  }

  async function publish() {
    if (!draft || dirty || conflict || !approved) return;
    const warning = draft.nlpStatus === 'READY' ? '' :
      ' NLP chưa sẵn sàng. Các câu thiếu furigana sẽ hiển thị chữ gốc.';
    if (!window.confirm('Xuất bản bản nháp đã duyệt này cho người học?' + warning)) return;
    await run(async () => {
      const publication = await send<Revision>(path + '/publish', 'POST', { draftId: draft.id });
      updateEpisode({ publishedId: publication.id });
      setDraft({ ...draft, nlpStatus: publication.nlpStatus });
      setMessage('Đã xuất bản.');
    });
  }

  async function addMetadata(event: FormEvent<HTMLFormElement>, kind: 'channels' | 'series' | 'speakers') {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    await run(async () => {
      if (kind === 'channels') {
        setChannels([...channels, await send<Channel>('/channels', 'POST', body)]);
      } else if (kind === 'series') {
        setSeries([...series, await send<Series>('/series', 'POST', body)]);
      } else {
        const speaker = await send<Speaker>(path + '/speakers', 'POST', body);
        setSpeakers((previous) => [...(previous ?? []), speaker]);
      }
      form.reset();
      setMessage('Đã lưu.');
    });
  }

  async function group(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await run(async () => {
      const number = form.get('episodeNumber');
      const seconds = String(form.get('durationSeconds') ?? '');
      const grouping = await send<Pick<Episode,
        'seriesId' | 'episodeNumber' | 'channelId' | 'durationMs' | 'level' | 'genre'>>(path + '/grouping', 'PUT', {
        seriesId: form.get('seriesId'), episodeNumber: number ? Number(number) : null,
        ...(form.has('channelId') && { channelId: form.get('channelId') }),
        // Ô thời lượng để trống: xóa nếu trước đó có giá trị, ngược lại giữ nguyên.
        ...(seconds ? { durationMs: Math.round(Number(seconds) * 1000) }
          : current?.durationMs ? { durationMs: null } : {}),
        ...(form.has('level') && { level: form.get('level') || null }),
        ...(form.has('genre') && { genre: form.get('genre') || null }),
      });
      updateEpisode(grouping);
      setMessage('Đã cập nhật phân nhóm tập.');
    });
  }

  async function updateSeries(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    await run(async () => {
      const updated = await send<Series>('/series/' + seriesToEdit, 'PATCH', data);
      setSeries(series.map((item) => item.id === updated.id ? updated : item));
      setMessage('Đã cập nhật thông tin lọc của series.');
    });
  }

  return (
    <>
      <form onSubmit={(event) => void addMetadata(event, 'channels')}>
        <fieldset disabled={busy}>
          <legend>Tạo kênh</legend>
          <label>Tên kênh <input name="name" required maxLength={200} /></label>{' '}
          <button>Tạo kênh</button>
        </fieldset>
      </form>
      <form onSubmit={(event) => void addMetadata(event, 'series')}>
        <fieldset disabled={busy}>
          <legend>Tạo series</legend>
          <label>Tên <input name="title" required maxLength={200} /></label>{' '}
          <label>Slug <input name="slug" required maxLength={120} placeholder="vi-du-series" /></label>{' '}
          <SeriesFields channels={channels} />
          <button>Tạo series</button>
        </fieldset>
      </form>
      <form onSubmit={updateSeries}>
        <fieldset disabled={busy}>
          <legend>Cập nhật thông tin lọc của series</legend>
          <label>Series <select value={seriesToEdit} onChange={(event) => setSeriesToEdit(event.target.value)}>
            <option value="">Chọn series</option>
            {series.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select></label>{' '}
          {editingSeries && <>
            <SeriesFields key={editingSeries.id} channels={channels} item={editingSeries} />
            <button>Lưu thông tin</button>
          </>}
        </fieldset>
      </form>
      <form onSubmit={startImport}>
        <fieldset disabled={busy}>
          <legend>Nhập phụ đề từ liên kết YouTube</legend>
          <p><label>Liên kết YouTube <input name="youtubeUrl" type="url" required placeholder="https://www.youtube.com/watch?v=…" /></label></p>
          <p><label>Tên tập <input name="title" required maxLength={200} /></label></p>
          <button>Tạo tập và kiểm tra phụ đề</button>
        </fieldset>
      </form>
      <form onSubmit={create}>
        <fieldset disabled={busy}>
          <legend>Tạo tập</legend>
          <p><label>Tên tập <input name="title" required maxLength={200} /></label></p>
          <p><label>YouTube ID <input name="youtubeId" required pattern="[A-Za-z0-9_\-]{11}" /></label></p>
          <p><label>Series <select name="seriesId" value={newEpisodeSeries}
            onChange={(event) => setNewEpisodeSeries(event.target.value)}><option value="">Tập lẻ</option>
            {series.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select></label>{' '}
            <label>Số tập <input name="episodeNumber" type="number" min={1} step={1} disabled={!newEpisodeSeries} /></label>{' '}
            <label>Kênh của tập lẻ <ChannelSelect channels={channels} disabled={!!newEpisodeSeries} /></label></p>
          <p><EpisodeLabelFields disabled={!!newEpisodeSeries} /></p>
          <button>Tạo tập</button>
        </fieldset>
      </form>
      <fieldset disabled={busy}>
        <legend>Tìm và mở tập</legend>
        <form onSubmit={(event) => {
          event.preventDefault();
          const q = String(new FormData(event.currentTarget).get('q') ?? '').trim();
          void run(() => findEpisodes(q, 1));
        }}>
          <label>Tiêu đề tập <input name="q" type="search" maxLength={200} /></label>{' '}
          <button>Tìm tập</button>
        </form>
        <p>
          <button type="button" disabled={episodePage.page <= 1}
            onClick={() => void run(() => findEpisodes(search, episodePage.page - 1))}>Trang tập trước</button>{' '}
          Trang tập {episodePage.page}{' '}
          <button type="button" disabled={!episodePage.hasMore || episodePage.page >= 9999}
            onClick={() => void run(() => findEpisodes(search, episodePage.page + 1))}>Trang tập sau</button>
        </p>
        {episodePage.episodes.length === 0 && <p>Không có tập phù hợp với tìm kiếm.</p>}
        <label htmlFor="editorial-episode">Tập</label>{' '}
        <select id="editorial-episode" value={episodeId} onChange={(event) => {
          if (!confirmDiscard()) return;
          const episode = items.find((item) => item.id === event.target.value) ?? null;
          void run(() => openEpisode(episode));
        }}>
          <option value="">Chọn tập</option>
          {items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </fieldset>
      {current && (
        <fieldset key={episodeId} disabled={busy}>
          <legend>Biên tập {current.title}</legend>
          <form onSubmit={group}>
            <p>
              <label>Chuyển series <select name="seriesId" value={groupSeries}
                onChange={(event) => setGroupSeries(event.target.value)}>
                <option value="">Tập lẻ</option>
                {series.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select></label>{' '}
              <label>Số tập <input name="episodeNumber" type="number" min={1} step={1}
                defaultValue={current.episodeNumber ?? undefined} disabled={!groupSeries} /></label>{' '}
              <label>Kênh của tập lẻ <ChannelSelect channels={channels} value={current.channelId}
                disabled={!!groupSeries} /></label>{' '}
              <EpisodeLabelFields item={current} disabled={!!groupSeries} />
              <label>Thời lượng (giây) <input name="durationSeconds" type="number" min={1} max={86400} step="any"
                defaultValue={current.durationMs ? current.durationMs / 1000 : undefined} /></label>{' '}
              <button>Lưu phân nhóm</button>
            </p>
          </form>
          <form onSubmit={(event) => void addMetadata(event, 'speakers')}>
            <label>Tên người nói <input name="name" required maxLength={120} disabled={!speakers} /></label>{' '}
            <button disabled={!speakers}>Thêm người nói</button>{' '}
            {!speakers &&
              <button type="button" onClick={() => void run(async () => {
                setSpeakers(await send<Speaker[]>(path + '/speakers'));
              })}>Tải lại danh sách người nói</button>}
          </form>
          <p>
            <label>Quyền xem{' '}
              <select value={current.visibility} onChange={(event) => {
                const visibility = event.target.value as Episode['visibility'];
                void run(async () => {
                  await send(path + '/visibility', 'PUT', { visibility });
                  updateEpisode({ visibility });
                  setMessage('Đã cập nhật quyền xem.');
                });
              }}>
                <option value="MEMBER">Cần đăng nhập</option>
                <option value="SAMPLE">Tập mẫu công khai</option>
              </select>
            </label>
          </p>
          <h2>Nhập phụ đề</h2>
          {draft !== undefined && <ImportPanel key={'import-' + episodeId + '-' + (draft?.id ?? 'new')}
            episodeId={episodeId} draftId={draft?.id ?? null}
            hasPublishedOrDraft={!!draft || !!current.publishedId} report={reportMessage}
            onImported={() => void run(reloadDraft)} />}
          <h3>Nhập thủ công vào bản nháp</h3>
          <form onSubmit={importSubtitles}>
            <p><label>Tệp phụ đề <input name="file" type="file" accept=".json,.srt,.vtt" /></label></p>
            <details>
              <summary>Dán nội dung thay cho tệp</summary>
              <p><label>Định dạng nội dung <select value={format}
                onChange={(event) => setFormat(event.target.value as Format)}>
                <option value="json">JSON</option><option value="srt">SRT</option><option value="vtt">VTT</option>
              </select></label></p>
              <label>Nội dung phụ đề <textarea name="content" rows={5} /></label>
            </details>
            <p><button disabled={draft === undefined || conflict}>Nhập vào bản nháp</button></p>
          </form>
          <h2>Bản nháp và xuất bản</h2>
          <p>{current.publishedId ? 'Đã xuất bản.' : 'Chưa xuất bản.'}{' '}
            {current.publishedId && <a href={'/api/v1/preview?episode=' + episodeId}>Xem bản công khai</a>}
          </p>
          {current.animeStatus && (
            <p className="text-sm">
              Mùa {current.seasonNumber ?? 1} · Kiểm chứng anime {current.animeStatus}
              {current.animeVerifiedUntil && ` · Hiệu lực đến ${new Date(current.animeVerifiedUntil).toLocaleString('vi-VN')}`}
            </p>
          )}
          {current.youtubeId && /^[\w-]{11}$/.test(current.youtubeId) &&
            <EmbedCheck key={current.id} videoId={current.youtubeId} evidence={current.animeEvidence} />}
          <a href="/editorial/local-audio" className="underline">Thử ghi audio từ tệp local được cấp quyền</a>
          <p>
            <button type="button" onClick={() => { if (confirmDiscard()) void run(reloadDraft); }}>Tải lại bản nháp</button>{' '}
            <button type="button" disabled={!draft} onClick={downloadDraft}>Tải JSON bản đã lưu</button>{' '}
            <button type="button" disabled={!draft || conflict} onClick={() => void run(refreshNlp)}>Làm mới trạng thái NLP</button>{' '}
            <button type="button" disabled={!current.publishedId} onClick={() => {
              if (!window.confirm('Gỡ tập khỏi danh mục và dừng quyền xem?')) return;
              void run(async () => {
                await send(path + '/publication', 'DELETE');
                updateEpisode({ publishedId: null });
                setMessage('Đã gỡ xuất bản. Bản nháp vẫn còn.');
              });
            }}>Gỡ xuất bản</button>
          </p>
          {draft === undefined && <p>Chưa tải được bản nháp.</p>}
          {draft === null && <p>Tập chưa có bản nháp. Hãy nhập phụ đề.</p>}
          {draft && <>
            <p><strong>{approved ? 'Bản nháp đã duyệt' : 'Bản nháp chưa duyệt'}</strong>
              {approved && draft.approvedAt && ` · duyệt lúc ${new Date(draft.approvedAt).toLocaleString('vi-VN')}`}
              {' · '}Công khai: {current.publishedId ? 'đang có bản xuất bản' : 'chưa xuất bản'}.
              {!approved && ' Cần duyệt trước khi xuất bản.'}</p>
            <p>NLP: {nlpLabels[draft.nlpStatus] ?? draft.nlpStatus} · {missing}/{cues.length} câu thiếu bản dịch.
              {dirty && ' Có thay đổi chưa lưu.'}{conflict && ' Bản nháp đã thay đổi ở phiên khác.'}
            </p>
            <p>
              <button type="button" disabled={!dirty || conflict} onClick={() => void run(saveEdits)}>Lưu bản nháp</button>{' '}
              <button type="button" disabled={dirty || missing > 0 || conflict || !cues.length || approved}
                onClick={() => void approve()}>Duyệt bản nháp</button>{' '}
              <button type="button" disabled={!approved || dirty || conflict} onClick={() => void revokeApproval()}>Rút duyệt</button>{' '}
              <button type="button" className="md-btn md-btn--filled md-sl md-touch"
                disabled={!approved || dirty || conflict}
                onClick={() => void publish()}>Xuất bản</button>
            </p>
            <CueTable key={draft.id} cues={cues} speakers={speakers} change={changeCue}
              remove={removeCue} split={splitCue} add={addCue} />
          </>}
        </fieldset>
      )}
      <p role="status">{busy ? 'Đang xử lý…' : message}</p>
    </>
  );
}
