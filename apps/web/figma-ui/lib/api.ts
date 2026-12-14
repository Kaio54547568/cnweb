/** Client gọi API qua BFF cùng origin (`/api/v1/*`). Xem docs/guides/ban-giao-backend-frontend-mvp.md. */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

export interface ApiOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  cache?: RequestCache;
  expectedAccountId?: string;
  keepalive?: boolean;
}

const RETRYABLE_GET_STATUSES = new Set([502, 503, 504]);

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const method = options.method ?? "GET";
  const attempt = async (): Promise<Response> => {
    try {
      return await fetch("/api/v1" + path, {
        method,
        headers: {
          ...(options.body !== undefined && { "Content-Type": "application/json" }),
          ...(options.expectedAccountId && { "X-Expected-Account": options.expectedAccountId }),
        },
        keepalive: options.keepalive,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        cache: options.cache ?? "no-store",
        credentials: "same-origin",
        signal: options.signal,
      });
    } catch (error) {
      if ((error as Error).name === "AbortError") throw error;
      throw new ApiError(0, "NETWORK", "Không kết nối được máy chủ");
    }
  };

  let response: Response;
  try {
    response = await attempt();
    if (method === "GET" && RETRYABLE_GET_STATUSES.has(response.status) && !options.signal?.aborted) {
      await response.body?.cancel().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 450));
      if (!options.signal?.aborted) response = await attempt();
    }
  } catch (error) {
    if (method === "GET" && error instanceof ApiError && error.status === 0 && !options.signal?.aborted) {
      await new Promise((resolve) => setTimeout(resolve, 450));
      if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      response = await attempt();
    } else {
      throw error;
    }
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!response.ok) {
    const problem = (data as { error?: { code?: string; message?: string } } | undefined)?.error;
    const retry = Number(response.headers.get("retry-after"));
    throw new ApiError(
      response.status,
      problem?.code ?? "ERROR",
      problem?.message ?? response.statusText,
      Number.isFinite(retry) && retry > 0 ? retry : undefined,
    );
  }
  return data as T;
}

/** Thông báo tiếng Việt cho người dùng theo mã lỗi. */
export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "Có lỗi xảy ra. Vui lòng thử lại.";
  switch (error.status) {
    case 0:
      return "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.";
    case 400:
      return "Dữ liệu gửi lên không hợp lệ.";
    case 401:
      return "Bạn cần đăng nhập để thực hiện thao tác này.";
    case 403:
      return "Bạn không có quyền thực hiện thao tác này.";
    case 404:
      return "Nội dung không còn truy cập được.";
    case 409:
      return "Dữ liệu đã thay đổi ở nơi khác. Hãy tải lại rồi thử lại.";
    case 413:
      return "Nội dung quá lớn.";
    case 422:
      return "Chưa đủ điều kiện để thực hiện thao tác này.";
    case 429:
      return error.retryAfter
        ? `Bạn thao tác quá nhanh. Thử lại sau ${error.retryAfter} giây.`
        : "Bạn thao tác quá nhanh. Vui lòng thử lại sau.";
    case 503:
      return error.code === "UNAVAILABLE"
        ? "Dịch vụ tạm thời chưa sẵn sàng. Vui lòng thử lại sau."
        : "Máy chủ đang gặp sự cố. Vui lòng thử lại sau.";
    default:
      return error.status >= 500 ? "Máy chủ đang gặp sự cố. Vui lòng thử lại sau." : error.message;
  }
}

/* ---------------------------- Kiểu dữ liệu phản hồi ---------------------------- */

export type Visibility = "SAMPLE" | "MEMBER";

export interface ApiEpisode {
  id: string;
  youtubeId?: string | null;
  title: string;
  visibility: Visibility;
  episodeNumber: number | null;
  seasonNumber: number;
  sourceUrl: string | null;
  youtubeUrl: string | null;
  startSeconds: number;
  endSeconds: number | null;
  videoStatus: "VIDEO_PLAYABLE" | "VIDEO_EXTERNAL_ONLY" | "VIDEO_PENDING_VERIFICATION" | "VIDEO_UNAVAILABLE";
  releaseStatus?: string | null;
  subtitleStatus: "SUBTITLE_READY" | "SUBTITLE_PENDING" | "SUBTITLE_NOT_AVAILABLE";
  canReadTranscript: boolean;
  externalMedia?: { url: string; attribution: string; licenseUrl: string } | null;
  learningPriority?: "HIGH" | "MEDIUM" | "LOW";
  seriesTitle: string | null;
  seriesSlug: string | null;
  channelName: string | null;
  thumbnailUrl: string | null;
  durationMs: number | null;
  /** Đã kế thừa từ series; tập lẻ dùng giá trị gán trực tiếp. */
  level: string | null;
  genre: string | null;
}

export interface ApiSeries {
  youtubePlaylistId?: string | null;
  id: string;
  slug: string;
  title: string;
  titleRomaji: string | null;
  titleEn: string | null;
  animeNarrative: "SERIALIZED" | "EPISODIC" | "MIXED" | null;
  animeJlpt: string[];
  availability?: ApiEpisode["videoStatus"];
  sourceUrl: string | null;
  language: string;
  level: string | null;
  genre: string | null;
  channel: { id: string; name: string } | null;
  description: string | null;
  episodeCount: number;
  thumbnailUrl: string | null;
}

export interface ApiSeriesDetail extends ApiSeries {
  episodes: ApiEpisode[];
}

export interface ApiFilters {
  levels: string[];
  genres: string[];
  channels: { id: string; name: string }[];
}

export type ApiRuby = [surface: string, reading: string | null];
export interface ApiWord {
  surface: string;
  lemma: string | null;
  reading: string | null;
  ruby: ApiRuby[];
}
export interface ApiCue {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  translation: string | null;
  ruby?: ApiRuby[];
  words?: ApiWord[];
  speakerId?: string;
  speaker?: { id: string; name: string; color?: string | null; avatarUrl?: string | null };
  grammarNote?: string;
  level?: string;
}
export interface ApiEpisodeDetail extends ApiEpisode {
  youtubeId: string | null;
  revisionId: string | null;
  cues: ApiCue[];
}

export interface ApiGloss {
  lang: string;
  text: string;
  source?: string | null;
}
export interface ApiDictEntry {
  id: string;
  headword: string;
  readings: string[];
  glosses: ApiGloss[];
  /** Nhãn tiếng Anh theo JMdict; rỗng với kanji. */
  partsOfSpeech?: string[];
  /** Hiện luôn `null`: chưa có nguồn dữ liệu được cấp phép. */
  jlptLevel?: string | null;
}
export interface ApiDictionary {
  entries: ApiDictEntry[];
  kanji: ApiDictEntry[];
}

export interface ApiBookmarkSource {
  episodeId: string;
  episodeTitle: string;
  cueId: string;
  startMs: number;
}

export type ApiBookmarkItem =
  | { key: string; kind: "word"; available: true; entry: ApiDictEntry; source: ApiBookmarkSource | null }
  | { key: string; kind: "cue"; available: false }
  | {
      key: string;
      kind: "cue";
      available: true;
      episodeId: string;
      episodeTitle: string;
      cue: {
        id: string;
        text: string;
        translation: string | null;
        startMs: number;
        ruby?: ApiRuby[];
        words?: ApiWord[];
        grammarNote?: string;
        level?: string;
      };
    };

export interface ApiCheckpoint {
  episodeId: string;
  positionMs: number;
  updatedAt: string;
  title: string;
  durationMs: number | null;
  episodeNumber: number | null;
  seriesTitle: string | null;
  seriesSlug: string | null;
  thumbnailUrl: string | null;
}

export type ApiBookmarkBody =
  | { episodeId: string; cueId: string }
  | { entryId: string; sourceEpisodeId?: string; sourceCueId?: string };

export interface ApiBookmarkSummary {
  words: number;
  cues: number;
}

export interface ApiMe {
  id: string;
  role: "LEARNER" | "EDITOR";
  displayName: string | null;
  jlptLevel: string | null;
  learningLanguage: string;
}

/* ------------------------- Ôn tập, luyện thi, tiến độ (apps/api/src/study) ------------------------- */

export type ApiRating = "AGAIN" | "HARD" | "GOOD" | "EASY";
export type ApiCardStatus = "learning" | "reviewing" | "mastered";

export interface ApiDeck {
  id: string;
  name: string;
  description: string;
  sourceId: string | null;
  createdAt: string;
}
export interface ApiDeckListItem extends ApiDeck {
  cardCount: number;
  dueCount: number;
}
export interface ApiStudyStats {
  cards: number;
  due: number;
  learning: number;
  reviewing: number;
  mastered: number;
  reviews: number;
  accuracy: number;
}
export interface ApiCard {
  id: string;
  version: number;
  deckId: string;
  entryId: string | null;
  word: string;
  reading: string;
  meaning: string;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  dueAt: string;
  lastReviewedAt: string | null;
  createdAt: string;
  status: ApiCardStatus;
  /** Số ngày tới lần ôn sau cho từng mức đánh giá (AGAIN = 1 phút). */
  intervals: Record<ApiRating, number>;
}
export interface ApiDeckDetail extends ApiDeck {
  cards: ApiCard[];
}
export interface ApiStarterDeck {
  id: string;
  title: string;
  description: string;
  level: string;
  words: { word: string; reading: string; meaning: string }[];
}
export interface ApiCardInput {
  word: string;
  reading: string;
  meaning: string;
}

export type ApiExamSection = "vocabulary" | "grammar" | "reading";
export interface ApiExamListItem {
  id: string;
  level: string;
  durationSeconds: number;
  questionCount: number;
  attempts: number;
  best: number | null;
}
export interface ApiAttemptSummary {
  id: string;
  examId: string;
  level: string | null;
  correct: number;
  total: number;
  percent: number;
  durationSeconds: number;
  timedOut: boolean;
  completedAt: string;
}
export interface ApiExams {
  exams: ApiExamListItem[];
  attempts: ApiAttemptSummary[];
  stats: {
    taken: number;
    passed: number;
    average: number;
    best: number;
    latest: number | null;
    weakSections: { section: ApiExamSection; correct: number; total: number; percent: number }[];
  };
}
export interface ApiExam {
  id: string;
  level: string;
  durationSeconds: number;
  passPercent: number;
  questions: { id: string; section: ApiExamSection; prompt: string; options: string[] }[];
}
export interface ApiAttemptResult extends ApiAttemptSummary {
  passed: boolean;
  sections: Record<ApiExamSection, { correct: number; total: number }>;
  review: {
    id: string;
    section: ApiExamSection;
    prompt: string;
    options: string[];
    correct: number;
    explanation: string;
    answer: number | null;
  }[];
}

export interface ApiStudyDay {
  day: string;
  reviews: number;
  exams: number;
  watch: number;
}
export interface ApiDashboard {
  today: ApiStudyDay;
  streak: { current: number; longest: number; activeDays: number };
  heatmap: ApiStudyDay[];
  heatmapFrom: string;
  totals: {
    cards: number;
    due: number;
    mastered: number;
    reviews: number;
    exams: number;
    averageScore: number;
    savedWords: number;
    savedCues: number;
  };
}

/* ---------------------- Bộ nhớ đệm client (TTL + dedup in-flight) ---------------------- */
const CACHE_TTL_MS = 60_000;
const USER_CACHE_TTL_MS = 60_000;
const STARTER_CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX = 80;
const responseCache = new Map<string, { value: unknown; expiresAt: number }>();
const inflight = new Map<string, Promise<unknown>>();
const userCache = new Map<string, { value: unknown; expiresAt: number }>();
const userInflight = new Map<string, Promise<unknown>>();
let userCacheEpoch = 0;

function peekFrom<T>(store: Map<string, { value: unknown; expiresAt: number }>, key: string): T | null {
  const hit = store.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value as T;
  return null;
}

function cachedGet<T>(key: string, fetcher: () => Promise<T>, ttlMs = CACHE_TTL_MS): Promise<T> {
  const now = Date.now();
  const hit = responseCache.get(key);
  if (hit && hit.expiresAt > now) {
    return Promise.resolve(hit.value as T);
  }
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const promise = fetcher()
    .then((value) => {
      if (responseCache.size >= CACHE_MAX) {
        const oldest = responseCache.keys().next().value;
        if (oldest) responseCache.delete(oldest);
      }
      responseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, promise);
  return promise;
}

function cachedUserGet<T>(key: string, fetcher: () => Promise<T>, ttlMs = USER_CACHE_TTL_MS): Promise<T> {
  const now = Date.now();
  const hit = userCache.get(key);
  if (hit && hit.expiresAt > now) {
    return Promise.resolve(hit.value as T);
  }
  const running = userInflight.get(key);
  if (running) return running as Promise<T>;
  const epoch = userCacheEpoch;
  const promise = fetcher()
    .then((value) => {
      // Never write a stale response from a previous account or invalidated epoch.
      if (epoch === userCacheEpoch) {
        if (userCache.size >= CACHE_MAX) {
          const oldest = userCache.keys().next().value;
          if (oldest) userCache.delete(oldest);
        }
        userCache.set(key, { value, expiresAt: Date.now() + ttlMs });
      }
      return value;
    })
    .finally(() => {
      if (userInflight.get(key) === promise) userInflight.delete(key);
    });
  userInflight.set(key, promise);
  return promise;
}

/** Clear all account-scoped cached data (call on account switch or sign-out). */
export function clearUserCache() {
  userCacheEpoch += 1;
  userCache.clear();
  userInflight.clear();
}

function invalidateUserCache(...prefixes: string[]) {
  for (const key of [...userCache.keys()]) {
    if (prefixes.some((prefix) => key.startsWith(prefix))) userCache.delete(key);
  }
  for (const key of [...userInflight.keys()]) {
    if (prefixes.some((prefix) => key.startsWith(prefix))) userInflight.delete(key);
  }
}

function withAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  return promise.then((res) => {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    return res;
  });
}

function bookmarksPath(page: number, options?: { kind?: "word" | "cue"; limit?: number }) {
  const params = new URLSearchParams({ page: String(page) });
  if (options?.kind) params.set("kind", options.kind);
  if (options?.limit) params.set("limit", String(options.limit));
  return "/learning/bookmarks?" + params.toString();
}

export const endpoints = {
  episodes: (params: URLSearchParams, signal?: AbortSignal) => {
    const query = params.toString();
    const key = `/episodes?${query}`;
    return withAbort(
      cachedGet(
        key,
        () =>
          api<{ episodes: ApiEpisode[]; page: number; hasMore: boolean }>(key, {
            cache: "default",
          }),
        30_000,
      ),
      signal,
    );
  },
  series: (signal?: AbortSignal) =>
    withAbort(cachedGet("/series", () => api<ApiSeries[]>("/series", { cache: "default" }), 60_000), signal),
  peekSeries: () => peekFrom<ApiSeries[]>(responseCache, "/series"),
  seriesDetail: (slug: string, signal?: AbortSignal) => {
    const key = "/series/" + encodeURIComponent(slug);
    return withAbort(cachedGet(key, () => api<ApiSeriesDetail>(key, { cache: "default" }), 60_000), signal);
  },
  filters: (signal?: AbortSignal) =>
    withAbort(
      cachedGet("/episodes/filters", () => api<ApiFilters>("/episodes/filters", { cache: "default" }), 120_000),
      signal,
    ),
  peekFilters: () => peekFrom<ApiFilters>(responseCache, "/episodes/filters"),
  episode: (id: string, signal?: AbortSignal) => {
    const key = "/episodes/" + id;
    return withAbort(cachedGet(key, () => api<ApiEpisodeDetail>(key, { cache: "default" }), 120_000), signal);
  },
  episodePreview: (id: string, signal?: AbortSignal) => {
    const full = peekFrom<ApiEpisodeDetail>(responseCache, "/episodes/" + id);
    if (full) return Promise.resolve(full);
    const key = "/episodes/" + id + "?preview=1";
    return withAbort(cachedGet(key, () => api<ApiEpisodeDetail>(key, { cache: "default" }), 120_000), signal);
  },
  prefetchEpisode: (id: string) => {
    if (!id) return;
    void cachedGet("/episodes/" + id, () => api<ApiEpisodeDetail>("/episodes/" + id, { cache: "default" }), 120_000).catch(
      () => undefined,
    );
  },
  prefetchSeriesDetail: (slug: string) => {
    if (!slug) return;
    const key = "/series/" + encodeURIComponent(slug);
    void cachedGet(key, () => api<ApiSeriesDetail>(key, { cache: "default" }), 60_000).catch(() => undefined);
  },
  dictionary: (q: string, surface?: string, signal?: AbortSignal) => {
    const params = new URLSearchParams({ q });
    if (surface && surface !== q) params.set("surface", surface);
    const key = "/dictionary?" + params.toString();
    // Deduplicate hover + click lookups and cache read-only dictionary entries in memory.
    return withAbort(
      cachedGet(key, () => api<ApiDictionary>(key, { cache: "default" }), 10 * 60_000),
      signal,
    );
  },
  me: (signal?: AbortSignal) => api<ApiMe>("/identity/me", { signal }),
  updateMe: (body: { displayName?: string | null; jlptLevel?: string | null }) =>
    api<ApiMe>("/identity/me", { method: "PATCH", body }),
  deleteMe: async () => {
    await api<void>("/identity/me", { method: "DELETE" });
    clearUserCache();
  },
  bookmarkKeysForEpisode: (episodeId: string, signal?: AbortSignal) =>
    api<{ keys: string[] }>("/learning/bookmarks/status?episodeId=" + episodeId, { signal }),
  bookmarkKeysForEntries: (ids: string[], signal?: AbortSignal) => {
    const params = new URLSearchParams();
    ids.slice(0, 32).forEach((id) => params.append("entryId", id));
    return api<{ keys: string[] }>("/learning/bookmarks/status?" + params, { signal });
  },
  bookmarks: (page: number, signal?: AbortSignal, options?: { kind?: "word" | "cue"; limit?: number }) => {
    const key = bookmarksPath(page, options);
    return withAbort(
      cachedUserGet(key, () => api<{ items: ApiBookmarkItem[]; page: number; hasMore: boolean }>(key)),
      signal,
    );
  },
  peekBookmarks: (page: number, options?: { kind?: "word" | "cue"; limit?: number }) =>
    peekFrom<{ items: ApiBookmarkItem[]; page: number; hasMore: boolean }>(userCache, bookmarksPath(page, options)),
  prefetchBookmarks: (kind?: "word" | "cue", limit = 12) => {
    const key = bookmarksPath(1, { kind, limit });
    void cachedUserGet(key, () => api<{ items: ApiBookmarkItem[]; page: number; hasMore: boolean }>(key)).catch(
      () => undefined,
    );
  },
  bookmarkSummary: (signal?: AbortSignal) => api<ApiBookmarkSummary>("/learning/bookmarks/summary", { signal }),
  saveBookmark: async (body: ApiBookmarkBody, expectedAccountId: string) => {
    const res = await api<{ key: string }>("/learning/bookmarks", { method: "POST", body, expectedAccountId });
    invalidateUserCache("/learning/bookmarks", "/study/dashboard");
    return res;
  },
  removeBookmark: async (key: string, expectedAccountId: string) => {
    await api<void>("/learning/bookmarks/" + encodeURIComponent(key), { method: "DELETE", expectedAccountId });
    invalidateUserCache("/learning/bookmarks", "/study/dashboard");
  },
  /** Không truyền id: 5 tập xem gần nhất. Truyền id (tối đa 32): tiến độ của đúng các tập đó. */
  checkpoints: (signal?: AbortSignal, episodeIds?: string[]) => {
    const params = new URLSearchParams();
    episodeIds?.slice(0, 32).forEach((id) => params.append("episodeId", id));
    const query = params.toString();
    return api<{ items: ApiCheckpoint[] }>("/learning/checkpoints" + (query ? "?" + query : ""), { signal });
  },
  checkpoint: (episodeId: string, signal?: AbortSignal) =>
    api<{ checkpoint: { positionMs: number } | null }>("/learning/checkpoints/" + episodeId, { signal }),
  saveCheckpoint: async (episodeId: string, positionMs: number, expectedAccountId: string) => {
    const res = await api<unknown>("/learning/checkpoints/" + episodeId, {
      method: "PUT", body: { positionMs }, keepalive: true, expectedAccountId,
    });
    invalidateUserCache("/study/dashboard");
    return res;
  },

  /* Ôn tập (flashcard SM-2) */
  decks: (signal?: AbortSignal) =>
    withAbort(
      cachedUserGet("/study/decks", () => api<{ decks: ApiDeckListItem[]; stats: ApiStudyStats }>("/study/decks")),
      signal,
    ),
  peekDecks: () => peekFrom<{ decks: ApiDeckListItem[]; stats: ApiStudyStats }>(userCache, "/study/decks"),
  prefetchDecks: () => {
    void cachedUserGet("/study/decks", () => api<{ decks: ApiDeckListItem[]; stats: ApiStudyStats }>("/study/decks")).catch(
      () => undefined,
    );
  },
  createDeck: async (body: { name: string; description: string }) => {
    const res = await api<ApiDeck>("/study/decks", { method: "POST", body });
    invalidateUserCache("/study/decks", "/study/dashboard");
    return res;
  },
  deck: (id: string, signal?: AbortSignal) =>
    withAbort(
      cachedUserGet("/study/decks/" + id, () => api<ApiDeckDetail>("/study/decks/" + id)),
      signal,
    ),
  peekDeck: (id: string) => peekFrom<ApiDeckDetail>(userCache, "/study/decks/" + id),
  prefetchDeck: (id: string) => {
    if (!id) return;
    void cachedUserGet("/study/decks/" + id, () => api<ApiDeckDetail>("/study/decks/" + id)).catch(() => undefined);
  },
  updateDeck: async (id: string, body: { name: string; description: string }) => {
    const res = await api<ApiDeck>("/study/decks/" + id, { method: "PATCH", body });
    invalidateUserCache("/study/decks");
    return res;
  },
  deleteDeck: async (id: string) => {
    await api<void>("/study/decks/" + id, { method: "DELETE" });
    invalidateUserCache("/study/decks", "/study/dashboard");
  },
  starterDecks: (signal?: AbortSignal) =>
    withAbort(
      cachedUserGet(
        "/study/starter-decks",
        () => api<{ decks: ApiStarterDeck[] }>("/study/starter-decks"),
        STARTER_CACHE_TTL_MS,
      ),
      signal,
    ),
  peekStarterDecks: () => peekFrom<{ decks: ApiStarterDeck[] }>(userCache, "/study/starter-decks"),
  prefetchStarterDecks: () => {
    void cachedUserGet(
      "/study/starter-decks",
      () => api<{ decks: ApiStarterDeck[] }>("/study/starter-decks"),
      STARTER_CACHE_TTL_MS,
    ).catch(() => undefined);
  },
  importStarter: async (id: string) => {
    const res = await api<ApiDeck>("/study/starter-decks/" + encodeURIComponent(id) + "/import", {
      method: "POST", body: {},
    });
    invalidateUserCache("/study/decks", "/study/dashboard");
    return res;
  },
  addCard: async (deckId: string, body: ApiCardInput) => {
    const res = await api<ApiCard>("/study/decks/" + deckId + "/cards", { method: "POST", body });
    invalidateUserCache("/study/decks", "/study/dashboard");
    return res;
  },
  importBookmarks: async (deckId: string, entryIds?: string[]) => {
    const res = await api<{ added: number }>("/study/decks/" + deckId + "/bookmarks", {
      method: "POST",
      body: entryIds ? { entryIds } : {},
    });
    invalidateUserCache("/study/decks", "/study/dashboard");
    return res;
  },
  updateCard: async (id: string, body: ApiCardInput) => {
    const res = await api<ApiCard>("/study/cards/" + id, { method: "PATCH", body });
    invalidateUserCache("/study/decks");
    return res;
  },
  deleteCard: async (id: string) => {
    await api<void>("/study/cards/" + id, { method: "DELETE" });
    invalidateUserCache("/study/decks", "/study/dashboard");
  },
  /** Thẻ đến hạn (tối đa 100); truyền deckId để chỉ lấy một bộ. */
  due: (deckId?: string, signal?: AbortSignal) =>
    api<{ cards: ApiCard[]; total: number }>(deckId ? "/study/decks/" + deckId + "/due" : "/study/due", { signal }),
  review: async (card: ApiCard, rating: ApiRating, reviewId: string) => {
    const res = await api<ApiCard>("/study/cards/" + card.id + "/review", {
      method: "POST", body: { rating, reviewId, cardVersion: card.version },
    });
    invalidateUserCache("/study/decks", "/study/dashboard");
    return res;
  },

  /* Luyện thi JLPT (đề luyện ngắn, chấm trên server) */
  exams: (signal?: AbortSignal) =>
    withAbort(cachedUserGet("/study/exams", () => api<ApiExams>("/study/exams")), signal),
  peekExams: () => peekFrom<ApiExams>(userCache, "/study/exams"),
  exam: (id: string, signal?: AbortSignal) => api<ApiExam>("/study/exams/" + encodeURIComponent(id), { signal }),
  submitAttempt: async (id: string, body: { answers: Record<string, number>; durationSeconds: number; timedOut: boolean }) => {
    const res = await api<ApiAttemptResult>("/study/exams/" + encodeURIComponent(id) + "/attempts", {
      method: "POST", body,
    });
    invalidateUserCache("/study/exams", "/study/dashboard");
    return res;
  },
  attempt: (id: string, signal?: AbortSignal) => api<ApiAttemptResult>("/study/attempts/" + id, { signal }),

  /* Tiến độ: chuỗi ngày học, heatmap 91 ngày */
  dashboard: (signal?: AbortSignal) =>
    withAbort(cachedUserGet("/study/dashboard", () => api<ApiDashboard>("/study/dashboard")), signal),
  peekDashboard: () => peekFrom<ApiDashboard>(userCache, "/study/dashboard"),
  prefetchDashboard: () => {
    void cachedUserGet("/study/dashboard", () => api<ApiDashboard>("/study/dashboard")).catch(() => undefined);
  },
};
