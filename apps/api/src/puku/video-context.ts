import type { Prisma } from '@prisma/client';
import { approvedRevision, demoEpisodes, demoMode, readableEpisodes } from '../catalog/access';
import { nativeKinds } from '../catalog/views';
import type { Database } from '../database';
import notes from './video-summaries.json';

const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replaceAll('đ', 'd').replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function videoQuestion(question: string) {
  const text = normalize(question);
  if (/^(lam sao|lam the nao|cach|huong dan) (de )?(xem|mo|tat|bat|tua|luu|an) /u.test(text)) return;
  const named = notes.series.filter(({ title, titleJa }) => [title, titleJa].some((label) =>
    text.includes(normalize(label)))).sort((a, b) => b.title.length - a.title.length)[0];
  const anime = /\banime\b|hoat hinh|アニメ/u.test(text);
  const subject = named || anime || /\b(video|clip|phim|series|podcast|vlog|kho noi dung|tap nay)\b/u.test(text);
  if (!subject || !/\b(tim|goi y|de xuat|gioi thieu|chon|xem|rcm\w*|recommend\w*|shadowing|shading|luyen nghe|tap \d+|nao|tom tat|noi dung|ke ve|noi ve|co gi)\b|おすすめ|あらすじ/u.test(text)) {
    return;
  }
  const number = Number(text.match(/\btap (\d{1,6})\b/)?.[1] ?? 0);
  return { text, anime, named, number };
}

type Question = NonNullable<ReturnType<typeof videoQuestion>>;

// Never send source IDs, publication IDs, editorial evidence or subtitle bodies to the model here.
export const videoSelect = {
  title: true, youtubeId: true, startSeconds: true, endSeconds: true, episodeNumber: true,
  genre: true, level: true, durationMs: true,
  series: { select: { slug: true, title: true, description: true, genre: true, level: true } },
} satisfies Prisma.EpisodeSelect;

type Video = Prisma.EpisodeGetPayload<{ select: typeof videoSelect }>;
export function describeVideo(row: Video) {
  // One source may represent several episodes. Never apply a note after a source/segment change.
  const note = notes.videos.find((v) => v.series === row.series?.slug && v.youtubeId === row.youtubeId &&
    v.startSeconds === row.startSeconds && v.endSeconds === row.endSeconds);
  const series = notes.series.find((s) => s.slug === row.series?.slug);
  return {
    title: row.title.slice(0, 150), episode: row.episodeNumber,
    series: row.series?.title.slice(0, 110), alias: series?.title,
    seriesOverview: (row.series?.description.trim() || series?.summaryVi)?.slice(0, 210),
    summary: note?.summaryVi, basis: note?.basis,
    genre: (row.series?.genre ?? row.genre)?.slice(0, 70),
    estimatedLevel: (row.series?.level ?? row.level)?.slice(0, 10), durationMs: row.durationMs,
  };
}

export type Suggestion = ReturnType<typeof describeVideo> & { hasSubtitles: boolean };

export async function recommendations(db: Database, { text, anime, named, number }: Question) {
  const now = new Date();
  const filters: Prisma.EpisodeWhereInput[] = [readableEpisodes(true, now)];
  if (demoMode()) filters.push(demoEpisodes(now));
  if (named) filters.push({ series: { is: { slug: named.slug } } });
  if (number) filters.push({ episodeNumber: number });
  if (anime) filters.push({ series: { is: { animeNarrative: { not: null },
    OR: [{ genre: null }, { genre: { notIn: [...nativeKinds], mode: 'insensitive' } }] } } });
  const rows = await db.episode.findMany({
    where: { AND: filters }, take: 60,
    orderBy: [{ durationMs: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
    select: { ...videoSelect, published: { where: approvedRevision, select: {
      _count: { select: { lines: { where: { text: { not: '' } } } } },
    } } },
  });
  const terms = new Set(text.split(' ').filter((word) => word.length > 2));
  const ranked = rows.map((row) => {
    const video = { ...describeVideo(row), hasSubtitles: !!row.published?._count.lines };
    const words = normalize([video.title, video.series, video.genre, video.summary, video.seriesOverview].join(' '));
    let score = video.hasSubtitles ? 3 : 0;
    if (video.estimatedLevel && text.includes(normalize(video.estimatedLevel))) score += 6;
    for (const term of terms) if (words.includes(term)) score += 2;
    if (/shadowing|shading|luyen nghe/u.test(text) && video.summary?.includes('lời dẫn')) score += 2;
    return { video, score };
  }).sort((a, b) => b.score - a.score);
  const limit = /\b(mot|1) (bo|phim|video|anime|clip)\b/u.test(text) ? 1 : 3;
  const result: Suggestion[] = [];
  for (const { video } of ranked) {
    if (!named && video.series && result.some((option) => option.series === video.series)) continue;
    result.push(video);
    if (result.length === limit) break;
  }
  return result;
}

function learningTip(text: string) {
  const shadow = /shadowing|shading|luyen nghe/u.test(text);
  const scenery = /khung canh|canh dep|hinh anh|phong canh/u.test(text);
  return (scenery ? '\n\nMình chưa có dữ liệu để đánh giá hình ảnh.' : '') +
    (shadow ? '\n\nNếu bạn muốn luyện **shadowing**, chọn một câu ngắn, nghe một lần rồi nói đuổi theo nhịp của người nói.' : '');
}

export function catalogUnavailable({ named, text, anime }: Question) {
  // These are public series notes, not evidence of availability. Do not return a link or a clip.
  const sample = named ?? (anime ? notes.series.find((s) => s.slug === 'rilakkuma-2026') : undefined);
  return 'Mình chưa đọc được Kho nội dung nên chưa xác nhận được video nào đang phát được.' +
    (sample ? '\n\nTheo ghi chú về bộ **' + sample.title + '**: ' + sample.summaryVi : '') + learningTip(text);
}

export function localSuggestions(options: Suggestion[], { text }: Question) {
  if (!options.length) return 'Mình chưa tìm được video phù hợp có thể phát ngay trong Kho nội dung. Bạn muốn thử một chủ đề khác không?';
  return options.map((v) => {
    const label = [v.alias ?? v.series, v.title].filter(Boolean).join(' · ').replace(/[*_<>[\]\r\n]/g, ' ');
    const summary = v.summary ? (v.basis === 'title' ? 'Theo tiêu đề: ' : '') + v.summary :
      v.seriesOverview ? 'Về cả bộ: ' + v.seriesOverview.replace(/[*_<>[\]\r\n]/g, ' ') : '';
    return '- **' + label + '**. ' + summary + (v.hasSubtitles ? ' Có phụ đề học tập.' : '');
  }).join('\n') + learningTip(text);
}

export function mentionsOption(answer: string, options: Suggestion[]) {
  const text = normalize(answer);
  return options.some((v) => [v.title, v.series, v.alias].some((name) => name && normalize(name) && text.includes(normalize(name))));
}
