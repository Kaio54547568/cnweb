import { buildBank, resolveExam, type PastBank, type RawExam } from "./past-papers";

const BASE = (process.env.NEXT_PUBLIC_JLPT_BASE || "/jlpt").replace(/\/$/, "");
const bankCache = new Map<string, Promise<PastBank | null>>();
let levelsCache: Promise<string[]> | null = null;

async function getJson<T>(url: string, retry = false): Promise<T | null> {
  try {
    const response = await fetch(url, retry ? { cache: "no-cache" } : undefined);
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}
export function loadLevels() {
  levelsCache ??= getJson<{ levels: string[] }>(`${BASE}/index.json`).then((d) =>
    (d?.levels ?? []).map((l) => l.toUpperCase()),
  );
  return levelsCache;
}

async function fetchBank(key: string, retry: boolean) {
  const lv = `${BASE}/${key.toLowerCase()}`;
  const index = await getJson<{ tags: string[] }>(`${lv}/exams/index.json`, retry);
  if (!index?.tags?.length) return null;
  const exams = await Promise.all(index.tags.map(async (tag) => {
    const exam = await getJson<RawExam>(`${lv}/exams/${tag}.json`, retry);
    return exam?.tag === tag ? exam : null;
  }));
  const available = exams.filter((e): e is RawExam => !!e);
  if (!available.length) return null;
  return {
    bank: buildBank(key, available.map((exam) => resolveExam(exam, lv))),
    complete: available.length === index.tags.length,
  };
}

export function loadBank(level: string, retry = false) {
  const key = level.toUpperCase();
  const cached = bankCache.get(key);
  if (cached && !retry) return cached;
  // Keep other exams usable, but never pin a failed or partial response for the whole tab.
  const request: Promise<PastBank | null> = fetchBank(key, retry).catch(() => null).then((result) => {
    if (!result?.complete && bankCache.get(key) === request) bankCache.delete(key);
    return result?.bank ?? null;
  });
  bankCache.set(key, request);
  return request;
}
