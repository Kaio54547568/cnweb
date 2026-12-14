import { useSyncExternalStore } from "react";
import { DEFAULT_FILTER, nextProgress, type CustomFilter, type ProgressEntry } from "./past-papers";

/**
 * Tiến độ đề JLPT các năm, lưu trong trình duyệt (localStorage). Nội dung đề nằm ngoài repo và có bản quyền,
 * nên server không biết câu nào là câu nào; phần này vì vậy chưa đồng bộ theo tài khoản.
 */
export interface PastSession {
  id: string;
  level: string;
  title: string;
  sub: string;
  mode: "exam" | "instant";
  ids: string[];
  answers: Record<string, number>;
  graded: boolean;
  minutes?: number;
  timerEnd: number | null;
  resultKey?: string;
  tab?: string;
  startedAt: number;
}

export interface PastState {
  /** Theo id câu, xem ProgressEntry. */
  progress: Record<string, ProgressEntry>;
  /** "<level>|<tag>|<part>" -> [đúng, tổng, thời điểm] */
  results: Record<string, [number, number, number]>;
  session: PastSession | null;
  filter: CustomFilter;
  /** Cấp độ JLPT đang chọn ở mục Đề thi các năm (dùng chung cho luyện tùy chỉnh và câu sai). */
  level?: string;
}

const storageKey = "cnweb-jlpt-past-v1";
const empty: PastState = { progress: {}, results: {}, session: null, filter: DEFAULT_FILTER };
let state: PastState = empty;
let stored: string | null | undefined;
const listeners = new Set<() => void>();

// Compare the persisted snapshot, including data written by older versions without a version field.
function refresh() {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw === stored) return;
    state = raw ? { ...empty, ...(JSON.parse(raw) as Partial<PastState>) } : empty;
    stored = raw;
  } catch {
    // Keep the in-memory session if storage is blocked or malformed.
  }
}

function sync() {
  const previous = state;
  refresh();
  if (previous !== state) listeners.forEach((listener) => listener());
}

function onStorage(event: StorageEvent) {
  if (event.key === storageKey || event.key === null) sync();
}

function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  sync();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}

export function usePastStore(): PastState {
  return useSyncExternalStore(
    subscribe,
    () => {
      if (stored === undefined) refresh();
      return state;
    },
    () => empty,
  );
}

// Read and modify the latest snapshot inside the same cross-tab lock. The storage event
// alone may arrive after the next click, or after a background tab's timer has fired.
async function write(change: () => Partial<PastState> | null): Promise<boolean> {
  const commit = () => {
    const previous = state;
    refresh();
    const patch = change();
    if (patch) {
      state = { ...state, ...patch };
      try {
        const raw = JSON.stringify(state);
        window.localStorage.setItem(storageKey, raw);
        stored = raw;
      } catch {
        // The current tab can continue even when storage is full.
      }
    }
    if (state !== previous) listeners.forEach((listener) => listener());
    return !!patch;
  };
  const locks = window.navigator?.locks;
  return locks ? locks.request(storageKey, commit) : commit();
}

function editSession(sessionId: string, change: (session: PastSession) => Partial<PastState> | null) {
  return write(() => state.session?.id === sessionId ? change(state.session) : null);
}

type AnswerKey = Record<string, { a: number; o: string[] }>;

export function canGrade(ids: string[], byId: AnswerKey) {
  return ids.length > 0 && ids.every((id) => {
    const q = byId[id];
    return q && Number.isInteger(q.a) && q.a >= 1 && Array.isArray(q.o) && q.a <= q.o.length;
  });
}

export function currentPaper() {
  sync();
  return state.session;
}

export type NewPaper = Omit<PastSession, "id" | "answers" | "graded" | "timerEnd" | "startedAt">;

export const pastActions = {
  async start(s: NewPaper, { expectedId, confirmed }: { expectedId?: string; confirmed?: PastSession } = {}) {
    if (!s.ids.length) return false;
    const current = currentPaper();
    if (expectedId && current?.id !== expectedId) return false;
    // Only the exact draft shown in the dialog may be replaced, even across tabs.
    if (confirmed && current !== confirmed) return false;
    if (current && !current.graded && !confirmed) return false;
    return write(() => state.session === current ? {
      session: { ...s, id: crypto.randomUUID(), answers: {}, graded: false, timerEnd: null, startedAt: Date.now() },
    } : null);
  },
  answer(sessionId: string, id: string, choice: number, correct: number) {
    return editSession(sessionId, (s) => {
      if (s.graded || !s.ids.includes(id) || (s.mode === "instant" && s.answers[id] !== undefined)) return null;
      const session = { ...s, answers: { ...s.answers, [id]: choice } };
      if (s.mode === "exam") return { session };
      const entry = nextProgress(state.progress[id], choice === correct);
      return { session, progress: { ...state.progress, [id]: entry } };
    });
  },
  setTab(sessionId: string, tab: string) {
    return editSession(sessionId, (s) => ({ session: { ...s, tab } }));
  },
  setTimer(sessionId: string, end: number | null) {
    return editSession(sessionId, (s) => s.graded ? null : { session: { ...s, timerEnd: end } });
  },
  grade(sessionId: string, byId: AnswerKey, expiredAt?: number) {
    return editSession(sessionId, (s) => {
      if (s.graded || !canGrade(s.ids, byId)) return null;
      if (expiredAt !== undefined && (s.timerEnd !== expiredAt || Date.now() < expiredAt)) return null;
      const progress = { ...state.progress };
      const now = Date.now();
      // Chế độ làm hết rồi chấm: ghi tiến độ lúc nộp (chế độ hiện ngay đã ghi từng câu).
      if (s.mode === "exam") {
        for (const id of s.ids) {
          if (s.answers[id] !== undefined) progress[id] = nextProgress(progress[id], s.answers[id] === byId[id].a, now);
        }
      }
      const results = { ...state.results };
      if (s.resultKey) {
        results[s.resultKey] = [s.ids.filter((id) => s.answers[id] === byId[id].a).length, s.ids.length, now];
      }
      return { progress, results, session: { ...s, graded: true, timerEnd: null } };
    });
  },
  quit(sessionId: string) {
    return editSession(sessionId, () => ({ session: null }));
  },
  setFilter(patch: Partial<CustomFilter>) {
    return write(() => ({ filter: { ...state.filter, ...patch } }));
  },
  setLevel(level: string) {
    return write(() => ({ level }));
  },
};
