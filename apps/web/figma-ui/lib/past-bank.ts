import { buildBank, resolveExam, type PastBank, type RawExam } from "./past-papers";

const BASE = (process.env.NEXT_PUBLIC_JLPT_BASE || "/jlpt").replace(/\/$/, "");
const bankCache = new Map<string, Promise<PastBank | null>>();
const bankResolved = new Map<string, PastBank>();
const tagsCache = new Map<string, Promise<string[] | null>>();
const tagsResolved = new Map<string, string[]>();
const examCache = new Map<string, Promise<RawExam | null>>();
let levelsCache: Promise<string[]> | null = null;
let levelsResolved: string[] | null = null;

async function getJson<T>(url: string, retry = false): Promise<T | null> {
  try {
    const response = await fetch(url, retry ? { cache: "no-cache" } : undefined);
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

export function peekLevels(): string[] | null {
  return levelsResolved;
}

export function loadLevels() {
  levelsCache ??= getJson<{ levels: string[] }>(`${BASE}/index.json`).then((d) => {
    const levels = (d?.levels ?? []).map((l) => l.toUpperCase());
    if (levels.length) levelsResolved = levels;
    return levels;
  });
  return levelsCache;
}

export function peekLevelTags(level: string | undefined): string[] | null {
  if (!level) return null;
  return tagsResolved.get(level.toUpperCase()) ?? null;
}

/** Load only the list of exam tags (`exams/index.json`) so the JLPT screen renders immediately. */
export function loadLevelTags(level: string, retry = false): Promise<string[] | null> {
  const key = level.toUpperCase();
  const cached = tagsCache.get(key);
  if (cached && !retry) return cached;
  const lv = `${BASE}/${key.toLowerCase()}`;
  const request = getJson<{ tags: string[] }>(`${lv}/exams/index.json`, retry)
    .then((index) => {
      const tags = index?.tags?.length ? [...index.tags].sort() : null;
      if (tags) {
        tagsResolved.set(key, tags);
      } else if (tagsCache.get(key) === request) {
        tagsCache.delete(key);
      }
      return tags;
    })
    .catch(() => {
      if (tagsCache.get(key) === request) tagsCache.delete(key);
      return null;
    });
  tagsCache.set(key, request);
  return request;
}

function loadRawExam(level: string, tag: string, retry = false): Promise<RawExam | null> {
  const key = level.toUpperCase();
  const cacheKey = `${key}:${tag}`;
  const cached = examCache.get(cacheKey);
  if (cached && !retry) return cached;
  const lv = `${BASE}/${key.toLowerCase()}`;
  const request = getJson<RawExam>(`${lv}/exams/${tag}.json`, retry)
    .then((exam) => {
      if (exam?.tag === tag) return resolveExam(exam, lv);
      if (examCache.get(cacheKey) === request) examCache.delete(cacheKey);
      return null;
    })
    .catch(() => {
      if (examCache.get(cacheKey) === request) examCache.delete(cacheKey);
      return null;
    });
  examCache.set(cacheKey, request);
  return request;
}

/** Load a single JLPT exam on demand when the learner starts or resumes it. */
export async function loadExam(level: string, tag: string, retry = false): Promise<PastBank | null> {
  const key = level.toUpperCase();
  if (!retry) {
    const full = bankResolved.get(key);
    if (full?.exams[tag]) return full;
  }
  const exam = await loadRawExam(key, tag, retry);
  return exam ? buildBank(key, [exam]) : null;
}

const idTagRe = /^n[1-5]-(\d{4}-\d{2})-/i;

/** Load only the exam JSON files referenced by a session's question IDs. */
export async function loadExamsForIds(level: string, ids: string[], retry = false): Promise<PastBank | null> {
  const key = level.toUpperCase();
  if (!retry) {
    const full = bankResolved.get(key);
    if (full && ids.every((id) => Boolean(full.byId[id]))) return full;
  }
  const tags = [...new Set(ids.map((id) => idTagRe.exec(id)?.[1]).filter((t): t is string => Boolean(t)))];
  if (!tags.length) return loadBank(key, retry);
  const loaded = await Promise.all(tags.map((tag) => loadRawExam(key, tag, retry)));
  const available = loaded.filter((e): e is RawExam => Boolean(e));
  return available.length ? buildBank(key, available) : null;
}

async function fetchBank(key: string, retry: boolean) {
  const lv = `${BASE}/${key.toLowerCase()}`;
  const index = await getJson<{ tags: string[] }>(`${lv}/exams/index.json`, retry);
  if (!index?.tags?.length) return null;
  tagsResolved.set(key, [...index.tags].sort());
  const exams = await Promise.all(index.tags.map(async (tag) => {
    const exam = await getJson<RawExam>(`${lv}/exams/${tag}.json`, retry);
    return exam?.tag === tag ? exam : null;
  }));
  const available = exams.filter((e): e is RawExam => !!e);
  if (!available.length) return null;
  const resolved = available.map((exam) => resolveExam(exam, lv));
  for (const ex of resolved) {
    examCache.set(`${key}:${ex.tag}`, Promise.resolve(ex));
  }
  return {
    bank: buildBank(key, resolved),
    complete: available.length === index.tags.length,
  };
}

export function loadBank(level: string, retry = false) {
  const key = level.toUpperCase();
  const cached = bankCache.get(key);
  if (cached && !retry) return cached;
  // Keep other exams usable, but never pin a failed or partial response for the whole tab.
  const request: Promise<PastBank | null> = fetchBank(key, retry).catch(() => null).then((result) => {
    if (result?.complete) bankResolved.set(key, result.bank);
    if (!result?.complete && bankCache.get(key) === request) bankCache.delete(key);
    return result?.bank ?? null;
  });
  bankCache.set(key, request);
  return request;
}
