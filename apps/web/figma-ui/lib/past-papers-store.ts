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
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw) state = { ...empty, ...(JSON.parse(raw) as Partial<PastState>) };
  } catch {
    // Dữ liệu hỏng hoặc trình duyệt chặn localStorage: bắt đầu lại từ đầu.
  }
}

function set(patch: Partial<PastState>) {
  state = { ...state, ...patch };
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Bỏ qua khi bộ nhớ đầy hoặc bị chặn.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  load();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePastStore(): PastState {
  return useSyncExternalStore(
    subscribe,
    () => (load(), state),
    () => empty,
  );
}

export const pastActions = {
  start(s: Omit<PastSession, "id" | "answers" | "graded" | "timerEnd" | "startedAt">) {
    set({
      session: { ...s, id: crypto.randomUUID(), answers: {}, graded: false, timerEnd: null, startedAt: Date.now() },
    });
  },
  answer(id: string, choice: number, correct: number) {
    const s = state.session;
    if (!s || s.graded) return;
    if (s.mode === "instant") {
      if (s.answers[id] !== undefined) return; // chế độ hiện đáp án ngay khóa lựa chọn đầu tiên
      set({ progress: { ...state.progress, [id]: nextProgress(state.progress[id], choice === correct) } });
    }
    set({ session: { ...s, answers: { ...s.answers, [id]: choice } } });
  },
  setTab(tab: string) {
    if (state.session) set({ session: { ...state.session, tab } });
  },
  setTimer(end: number | null) {
    if (state.session) set({ session: { ...state.session, timerEnd: end } });
  },
  grade(byId: Record<string, { a: number }>) {
    const s = state.session;
    if (!s || s.graded) return;
    const progress = { ...state.progress };
    const now = Date.now();
    // Chế độ làm hết rồi chấm: ghi tiến độ lúc nộp (chế độ hiện ngay đã ghi từng câu).
    if (s.mode === "exam") {
      for (const id of s.ids) {
        if (s.answers[id] !== undefined && byId[id]) progress[id] = nextProgress(progress[id], s.answers[id] === byId[id].a, now);
      }
    }
    const results = { ...state.results };
    if (s.resultKey) {
      results[s.resultKey] = [s.ids.filter((id) => byId[id] && s.answers[id] === byId[id].a).length, s.ids.length, now];
    }
    set({ progress, results, session: { ...s, graded: true, timerEnd: null } });
  },
  quit() {
    set({ session: null });
  },
  setFilter(patch: Partial<CustomFilter>) {
    set({ filter: { ...state.filter, ...patch } });
  },
  setLevel(level: string) {
    set({ level });
  },
};
