import type { Cue } from '../subtitles/input';

export type Segment = { id: string; title: string; startSeconds: number; endSeconds: number | null; series?: { language: string } | null };

/** Kotoba stores time relative to a lesson clip. YouTube's clock is relative to the whole video. */
export function extensionDocument(segments: Map<string, Segment>, lines: { revisionId: string; cue: Cue }[]) {
  const seen = new Set<string>();
  const speakers = new Map<string, { name: string; display: string; color: string }>();
  const cues = lines.flatMap(({ revisionId, cue }) => {
    const segment = segments.get(revisionId);
    if (!segment) return [];
    const start = segment.startSeconds + cue.startMs / 1000;
    const end = Math.min(segment.endSeconds ?? Infinity, segment.startSeconds + cue.endMs / 1000);
    const key = JSON.stringify([start, end, cue.text]);
    if (end <= start || seen.has(key)) return [];
    seen.add(key);
    let speaker: string | undefined;
    if (cue.speaker) {
      speaker = cue.speaker.id;
      const { name, color } = cue.speaker;
      speakers.set(speaker, { name: speaker, display: name, color: color && /^#[a-f\d]{6}$/i.test(color) ? color : '#777777' });
    }
    const tokens = cue.words?.map(w => ({ surface: w.surface, lemma: w.lemma || w.surface,
      reading: w.reading, furigana: w.ruby, isWord: !!(w.lemma || w.reading) }))
      ?? (cue.ruby ? [{ surface: cue.text, lemma: cue.text, reading: null, furigana: cue.ruby, isWord: false }] : []);
    return [{ id: cue.id, start, end, text: cue.text, translation: cue.translation, type: 'speech',
      speaker, tokens, grammar: cue.grammarNote ? [{ pattern: '', meaning: cue.grammarNote }] : [] }];
  }).sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id));
  const first = segments.values().next().value;
  if (!first || !cues.length) return null;
  return { title: first.title, credit: 'Kotoba · Phụ đề công khai đã duyệt', source: 'kotoba',
    lang: first.series?.language?.split('-')[0] || 'ja', speakers: [...speakers.values()], cues };
}
