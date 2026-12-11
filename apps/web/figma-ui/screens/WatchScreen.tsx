import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MessageCircle } from "lucide-react";
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassTabs,
} from "@/components/liquid-glass";
import { Switch as GlassSwitch } from "@/components/liquid-glass/controls/Switch";
import { TvIcons } from "./watch-icons";
import { EmptyState, Skeleton } from "../components/DesignSystem";
import type { AppState, WatchTarget } from "../components/appState";
import { PlayerControls, YouTubePlayer } from "../components/YouTubePlayer";
import { LicensedMediaPlayer } from "../components/LicensedMediaPlayer";
import type { RubySegment, TranscriptItem } from "../data/mockData";
import { ApiError, endpoints, errorMessage, type ApiDictionary } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { toRomaji } from "../lib/romaji";
import { cueKey, formatTime, glossText, toEpisode, toTranscript, toWordEntry, wordKey } from "../lib/mappers";
import { ErrorState, LoginPrompt, isNotFound, isUnauthorized } from "./common";

/*
 * Màn Xem tập theo giao diện tool transcript-video (apps/transcript/frontend/watch.html):
 * video + khung phụ đề + thanh công cụ ở cột trái; bảng Hội thoại / Phân tích / Tập ở cột phải.
 * Chế độ Xem / Đọc / Nói theo (shadowing), phụ đề nổi hoặc khung riêng, tra từ bằng hộp nổi cạnh từ.
 */

type ViewMode = "watch" | "read" | "shadow";
type SubMode = "overlay" | "box" | "off";
type Settings = {
  viewMode: ViewMode;
  subMode: SubMode;
  panel: boolean;
  rate: number;
  autoPause: "off" | "each";
  furigana: boolean;
  viOn: boolean;
  jaOn: boolean;
  jaSize: number;
  viSize: number;
  weight: number;
  bgOpacity: number;
  hoverLookup: boolean;
};
const DEFAULTS: Settings = {
  viewMode: "watch",
  subMode: "box",
  panel: true,
  rate: 1,
  autoPause: "off",
  furigana: true,
  viOn: true,
  jaOn: true,
  jaSize: 100,
  viSize: 100,
  weight: 600,
  bgOpacity: 55,
  hoverLookup: true,
};
const SETTINGS_KEY = "cnweb-watch-settings-v1";
const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];
const MODE_LABEL: Record<ViewMode, string> = { watch: "Xem", read: "Đọc", shadow: "Nói theo" };
const SPEAKER_FALLBACK = "#9aa0b4";
/** Bảng màu người nói của tool transcript-video (apps/transcript/backend/app/pipeline/build.py). */
const SPEAKER_COLORS = ["#F4A261", "#E76F51", "#2A9D8F", "#8AB17D", "#E9C46A", "#9B5DE5",
  "#F15BB5", "#00BBF9", "#00C49A", "#FF6B6B", "#6C8EBF", "#B5838D"];
const NONSPEECH_COLOR = "#c3c3cc";
/** Nhạc (♪) hoặc tiếng động trong ngoặc như （チャイム）: không phải lời thoại. */
const isNonSpeech = (text: string) => {
  const t = text.trim();
  return /^[♪～〜~\s]+$/.test(t) || /^♪|♪$/.test(t) || /^[（(［\[][^）)］\]]*[）)］\]]$/.test(t);
};
function speakerPaletteColor(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return SPEAKER_COLORS[hash % SPEAKER_COLORS.length];
}
const SYNC_COLORS = { ok: "#2fb170", warn: "#e3a21a", err: "#e53945", wait: "#9a9aa8" } as const;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}
function readNumber(key: string): number {
  try {
    return Number(window.localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

/** Gộp các đoạn ruby liền nhau của cùng một từ để tô sáng và tra cả từ. */
type WordGroup = { dictId?: string; segments: RubySegment[] };
function groupSegments(segments: RubySegment[]): WordGroup[] {
  const groups: WordGroup[] = [];
  for (const seg of segments) {
    const last = groups[groups.length - 1];
    if (last && seg.dictId && last.dictId === seg.dictId) last.segments.push(seg);
    else groups.push({ dictId: seg.dictId, segments: [seg] });
  }
  return groups;
}

type WordHandlers = {
  onWordClick: (dictId: string, el: HTMLElement) => void;
  onWordHover: (dictId: string, el: HTMLElement) => void;
  onWordLeave: () => void;
};

const CueText: React.FC<{ item: TranscriptItem; color?: string; handlers: WordHandlers; highlight?: string }> = React.memo(
  ({ item, color, handlers, highlight }) => (
    <>
      {item.speaker && (
        <span
          className="tv-spk"
          style={{ color: `color-mix(in srgb, var(--text-primary) 68%, ${color ?? SPEAKER_FALLBACK})` }}
        >
          ({item.speaker})
        </span>
      )}
      {groupSegments(item.segments).map((group, i) => {
        const inner = group.segments.map((seg, j) =>
          seg.furigana ? (
            <ruby key={j}>
              {seg.kanji}
              <rt>{seg.furigana}</rt>
            </ruby>
          ) : (
            <React.Fragment key={j}>{seg.kanji}</React.Fragment>
          ),
        );
        if (!group.dictId) return <React.Fragment key={i}>{inner}</React.Fragment>;
        const id = group.dictId;
        return (
          <span
            key={i}
            role="button"
            tabIndex={-1}
            className={`w${highlight === id ? " hl" : ""}`}
            onClick={(e) => {
              e.stopPropagation();
              handlers.onWordClick(id, e.currentTarget);
            }}
            onMouseEnter={(e) => handlers.onWordHover(id, e.currentTarget)}
            onMouseLeave={handlers.onWordLeave}
          >
            {inner}
          </span>
        );
      })}
    </>
  ),
);
CueText.displayName = "CueText";

const PlayIcon = () => <TvIcons.Play />;

const TranscriptCue = React.memo(function TranscriptCue({
  item, index, color, active, saved, handlers, highlight, onSeek, sourceLink, onSave, onAsk,
}: {
  item: TranscriptItem;
  index: number;
  color?: string;
  active: boolean;
  saved: boolean;
  handlers: WordHandlers;
  highlight?: string;
  onSeek?: (index: number) => void;
  sourceLink?: string;
  onSave: (item: TranscriptItem) => void;
  onAsk: (item: TranscriptItem) => void;
}) {
  return (
    <div
      data-cue={item.id}
      aria-current={active || undefined}
      className={`tv-cue${active ? " active" : ""}${color === NONSPEECH_COLOR ? " nonspeech" : ""}`}
    >
      {onSeek ? <button
        type="button"
        className="tv-play"
        style={{ backgroundColor: color ?? SPEAKER_FALLBACK }}
        onClick={() => onSeek(index)}
        title={`Phát từ ${item.startTime}`}
        aria-label={`Phát câu ${index + 1} từ ${item.startTime}`}
      >
        <PlayIcon />
      </button> : sourceLink ? (
        <a href={sourceLink} target="_blank" rel="noreferrer">{item.startTime}</a>
      ) : <span>{item.startTime}</span>}
      <div>
        <div className="ja"><CueText item={item} color={color} handlers={handlers} highlight={highlight} /></div>
        {item.vi && <div className="tr">{item.vi}</div>}
      </div>
      <div>
        <button
          type="button"
          className={`tv-heart w-full${saved ? " on" : ""}`}
          title={saved ? "Bỏ lưu câu" : "Lưu câu vào Sổ tay"}
          aria-pressed={saved}
          onClick={() => onSave(item)}
        >
          <TvIcons.Heart />
        </button>
        <button type="button" className="tv-heart w-full" title="Giải thích câu này"
          aria-label={`Giải thích câu ${index + 1} với Puku`} onClick={() => onAsk(item)}>
          <MessageCircle />
        </button>
      </div>
    </div>
  );
});

const TranscriptCues = React.memo(function TranscriptCues({
  transcript, episodeId, activeIndex, savedKeys, speakerColor, handlers, highlight, onSeek, externalTime, onSave, onAsk,
}: {
  transcript: TranscriptItem[];
  episodeId: string;
  activeIndex: number;
  savedKeys: ReadonlySet<string>;
  speakerColor: Record<string, string>;
  handlers: WordHandlers;
  highlight?: string;
  onSeek?: (index: number) => void;
  externalTime?: (seconds: number) => string | undefined;
  onSave: (item: TranscriptItem) => void;
  onAsk: (item: TranscriptItem) => void;
}) {
  return transcript.map((item, index) => (
    <TranscriptCue
      key={item.id}
      item={item}
      index={index}
      active={index === activeIndex}
      saved={savedKeys.has(cueKey(episodeId, item.id))}
      color={speakerColor[item.id]}
      handlers={handlers}
      highlight={highlight && item.words?.[highlight] ? highlight : undefined}
      onSeek={onSeek}
      sourceLink={externalTime?.(item.seconds)}
      onSave={onSave}
      onAsk={onAsk}
    />
  ));
});

type Popup =
  | { kind: "word"; key: string; term: string; surface?: string; cue?: TranscriptItem; rect: DOMRect; data?: ApiDictionary; error?: unknown }
  | null;

export const WatchScreen: React.FC<{ state: AppState; isMobile: boolean }> = ({ state, isMobile }) => {
  const target = state.watch;
  if (!target) {
    return (
      <div className="p-6">
        <EmptyState
          title="Chưa chọn tập nào"
          description="Chọn một tập trong Kho nội dung để bắt đầu học."
          actionLabel="Mở Kho nội dung"
          onAction={() => state.navigate("Library")}
        />
      </div>
    );
  }
  return <WatchInner key={target.nonce} state={state} target={target} isMobile={isMobile} />;
};

const WatchInner: React.FC<{ state: AppState; target: WatchTarget; isMobile: boolean }> = ({
  state,
  target,
  isMobile,
}) => {
  const ep = target.episode;
  const { isLoggedIn, mergeSavedKeys, refreshCheckpoints, fail, toggleCue, openPuku } = state;

  const detail = useAsync((signal) => endpoints.episode(ep.id, signal), [ep.id]);
  const needResume = target.startAt === undefined && isLoggedIn;
  const resume = useAsync((signal) => endpoints.checkpoint(ep.id, signal), [ep.id], needResume);
  const seriesSlug = ep.seriesSlug ?? detail.data?.seriesSlug ?? undefined;
  const seriesTitle = detail.data?.seriesTitle ?? ep.seriesTitle;
  const siblings = useAsync(
    (signal) => endpoints.seriesDetail(seriesSlug ?? "", signal),
    [seriesSlug],
    Boolean(seriesSlug),
  );
  const startSeconds = target.startAt ?? (resume.data?.checkpoint ? resume.data.checkpoint.positionMs / 1000 : 0);
  const ready = Boolean(detail.data) && (!needResume || !resume.loading);

  const transcript = useMemo<TranscriptItem[]>(
    () => (detail.data ? detail.data.cues.map(toTranscript) : []),
    [detail.data],
  );
  const externalMedia = detail.data?.externalMedia;
  const licensedPlayable = !!externalMedia && detail.data?.videoStatus === "VIDEO_PLAYABLE";
  const externalTime = (seconds: number) => externalMedia
    ? `${externalMedia.url}#t=${(detail.data?.startSeconds ?? 0) + seconds}`
    : detail.data?.youtubeUrl?.replace(/&t=\d+s$/, `&t=${Math.floor((detail.data.startSeconds ?? 0) + seconds)}s`);
  const speakerColor = useMemo(() => {
    const map: Record<string, string> = {};
    for (const cue of detail.data?.cues ?? []) {
      map[cue.id] = isNonSpeech(cue.text)
        ? NONSPEECH_COLOR
        : cue.speaker?.color || (cue.speaker ? speakerPaletteColor(cue.speaker.name) : SPEAKER_COLORS[0]);
    }
    return map;
  }, [detail.data]);

  /* ---- Cài đặt (lưu trên trình duyệt) ---- */
  const [S, setS] = useState<Settings>(DEFAULTS);
  useEffect(() => setS(readJson(SETTINGS_KEY, DEFAULTS)), []);
  const setSetting = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setS((prev) => {
      const next = { ...prev, [key]: value };
      try {
        window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        // Bỏ qua khi trình duyệt chặn localStorage
      }
      return next;
    });
  }, []);
  const offsetKey = `cnweb-watch-offset-${ep.id}`;
  const [offset, setOffset] = useState(0);
  useEffect(() => setOffset(readNumber(offsetKey)), [offsetKey]);

  /* ---- Trình phát ---- */
  const controlsRef = useRef<PlayerControls | null>(null);
  const [time, setTime] = useState(startSeconds);
  const [playing, setPlaying] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [playerDuration, setPlayerDuration] = useState(0);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const timeRef = useRef(0);
  timeRef.current = time;

  useEffect(() => {
    if (playerReady) controlsRef.current?.setRate(S.rate);
  }, [S.rate, playerReady]);

  /* ---- Câu đang phát (theo thời gian + chỉnh lệch) ---- */
  const t = time + offset;
  const activeIdx = useMemo(() => {
    let lo = 0;
    let hi = transcript.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (transcript[mid].seconds <= t) {
        ans = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return ans;
  }, [t, transcript]);
  const active = activeIdx >= 0 ? transcript[activeIdx] : undefined;
  const showUntil = active ? Math.max(active.endSeconds + 0.25, active.seconds + 1) : 0;
  const shown = active && t < showUntil ? active : undefined;

  /* ---- Tự dừng cuối câu, chế độ Đọc / Nói theo ---- */
  const [hint, setHint] = useState("");
  const pausedFor = useRef<string | null>(null);
  const shadowTimer = useRef<number | null>(null);
  const lastT = useRef(0);
  const clearShadow = useCallback(() => {
    if (shadowTimer.current) window.clearTimeout(shadowTimer.current);
    shadowTimer.current = null;
    setHint("");
  }, []);
  const play = useCallback(() => {
    clearShadow();
    controlsRef.current?.play();
  }, [clearShadow]);

  useEffect(() => {
    if (Math.abs(t - lastT.current) > 1.5) pausedFor.current = null;
    lastT.current = t;
    if (!active || !playing) return;
    const shouldPause = S.viewMode !== "watch" || S.autoPause === "each";
    if (!shouldPause || pausedFor.current === active.id) return;
    if (t >= active.endSeconds - 0.15 && t < active.endSeconds + 0.6) {
      pausedFor.current = active.id;
      controlsRef.current?.pause();
      if (S.viewMode === "shadow") {
        const wait = Math.max(1.5, ((active.endSeconds - active.seconds) * 1.3) / (S.rate || 1) + 0.5);
        const until = Date.now() + wait * 1000;
        const step = () => {
          const left = (until - Date.now()) / 1000;
          if (left <= 0) {
            shadowTimer.current = null;
            setHint("");
            controlsRef.current?.play();
            return;
          }
          setHint(`🎙 Nhại lại câu này… ${left.toFixed(1)}s (Space: tiếp ngay, R: nghe lại)`);
          shadowTimer.current = window.setTimeout(step, 100);
        };
        step();
      } else if (S.viewMode === "read") setHint("Nhấn Space hoặc → để đọc tiếp");
      else setHint("Đã tự dừng cuối câu – nhấn Space để tiếp tục");
    }
  }, [t, active, playing, S.viewMode, S.autoPause, S.rate]);
  useEffect(() => {
    if (playing && !shadowTimer.current) setHint("");
  }, [playing]);
  useEffect(() => () => clearShadow(), [clearShadow]);

  const seekToCue = useCallback(
    (index: number) => {
      clearShadow();
      pausedFor.current = null;
      const controls = controlsRef.current;
      if (!controls || index >= transcript.length) return;
      const seconds = index < 0 ? 0 : Math.max(0, transcript[index].seconds - offset + 0.01);
      controls.seek(seconds);
      setTime(seconds);
      controls.play();
    },
    [clearShadow, offset, transcript],
  );
  const saveCue = useCallback((item: TranscriptItem) => toggleCue(ep.id, item), [ep.id, toggleCue]);
  const askCue = useCallback((item: TranscriptItem) => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    openPuku({
      context: { episodeId: ep.id, cueId: item.id },
      label: item.jpPlain,
      question: "Giải thích câu phụ đề này giúp mình.",
    });
  }, [ep.id, openPuku]);

  /* ---- Lưu câu: trạng thái của tập này ---- */
  useEffect(() => {
    if (!isLoggedIn || !detail.data) return;
    const controller = new AbortController();
    endpoints
      .bookmarkKeysForEpisode(ep.id, controller.signal)
      .then(({ keys }) => mergeSavedKeys(keys, `cue:${ep.id}:`))
      .catch(() => undefined);
    return () => controller.abort();
  }, [isLoggedIn, detail.data, ep.id, mergeSavedKeys]);

  /* ---- Lưu vị trí xem ~15 giây một lần, khi tạm dừng và khi rời trang ---- */
  const saveCheckpoint = useCallback((): Promise<void> => {
    if (!isLoggedIn || timeRef.current < 1) return Promise.resolve();
    return endpoints
      .saveCheckpoint(ep.id, Math.round(timeRef.current * 1000))
      .then(() => undefined, () => undefined);
  }, [ep.id, isLoggedIn]);
  useEffect(() => {
    if (!isLoggedIn || !playing) return;
    const id = window.setInterval(saveCheckpoint, 15_000);
    return () => window.clearInterval(id);
  }, [isLoggedIn, playing, saveCheckpoint]);
  useEffect(() => {
    if (!playing) saveCheckpoint();
  }, [playing, saveCheckpoint]);
  const unmountSaveRef = useRef({ saveCheckpoint, refreshCheckpoints });
  unmountSaveRef.current = { saveCheckpoint, refreshCheckpoints };
  useEffect(
    () => () => {
      void unmountSaveRef.current.saveCheckpoint().then(() => unmountSaveRef.current.refreshCheckpoints());
    },
    [],
  );

  /* ---- Tra từ: hộp nổi cạnh từ ---- */
  const [popup, setPopup] = useState<Popup>(null);
  const cache = useRef(new Map<string, ApiDictionary>());
  const hoverTimer = useRef<number | null>(null);
  const hideTimer = useRef<number | null>(null);
  const lookupAbort = useRef<AbortController | null>(null);

  const openLookup = useCallback(
    (key: string, term: string, rect: DOMRect, surface?: string, cue?: TranscriptItem) => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
      lookupAbort.current?.abort();
      const cacheKey = `${term}|${surface ?? ""}`;
      const cached = cache.current.get(cacheKey);
      setPopup({ kind: "word", key, term, surface, cue, rect, data: cached });
      if (cached) return;
      const controller = new AbortController();
      lookupAbort.current = controller;
      endpoints
        .dictionary(term, surface, controller.signal)
        .then((data) => {
          cache.current.set(cacheKey, data);
          setPopup((p) => (p && p.key === key ? { ...p, data } : p));
          const first = data.entries[0] ?? data.kanji[0];
          if (first && isLoggedIn) {
            endpoints
              .bookmarkKeysForEntries([first.id], controller.signal)
              .then(({ keys }) => mergeSavedKeys(keys, wordKey(first.id)))
              .catch(() => undefined);
          }
        })
        .catch((error) => {
          if (controller.signal.aborted || (error as Error).name === "AbortError") return;
          setPopup((p) => (p && p.key === key ? { ...p, error } : p));
          if (error instanceof ApiError && error.status === 429) fail(error);
        });
    },
    [fail, isLoggedIn, mergeSavedKeys],
  );
  const closePopup = useCallback(() => {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    lookupAbort.current?.abort();
    setPopup(null);
  }, []);
  const lookupWord = useCallback(
    (dictId: string, el: HTMLElement) => {
      const cue = transcript.find((item) => item.id === dictId.split(":")[0]);
      const word = cue?.words?.[dictId];
      if (cue && word) openLookup(dictId, word.lemma, el.getBoundingClientRect(), word.surface, cue);
    },
    [openLookup, transcript],
  );
  const handlers = useMemo<WordHandlers>(
    () => ({
      onWordClick: (dictId, el) => {
        if (playing) controlsRef.current?.pause();
        lookupWord(dictId, el);
      },
      onWordHover: (dictId, el) => {
        if (!S.hoverLookup || isMobile) return;
        if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
        if (hideTimer.current) window.clearTimeout(hideTimer.current);
        hoverTimer.current = window.setTimeout(() => lookupWord(dictId, el), 250);
      },
      onWordLeave: () => {
        if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
        if (!S.hoverLookup || isMobile) return;
        hideTimer.current = window.setTimeout(() => setPopup(null), 300);
      },
    }),
    [S.hoverLookup, isMobile, lookupWord, playing],
  );
  useEffect(() => {
    if (!popup) return;
    const close = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(".tv-pop, .w, .tv-item")) closePopup();
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [popup, closePopup]);

  /* ---- Bảng bên phải ---- */
  const [tab, setTab] = useState<"dialog" | "analysis" | "episodes">("dialog");
  const [anaSub, setAnaSub] = useState<"vocab" | "kanji" | "grammar">("vocab");
  const [menu, setMenu] = useState<"mode" | "sub" | null>(null);
  const [modal, setModal] = useState<"settings" | "help" | null>(null);
  const [syncOpen, setSyncOpen] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const lastUserScroll = useRef(0);
  const programmatic = useRef(false);
  const activeId = active?.id;
  useEffect(() => {
    const box = listRef.current;
    if (!box || !activeId || tab !== "dialog" || Date.now() - lastUserScroll.current < 3000) return;
    const row = box.querySelector<HTMLElement>(`[data-cue="${CSS.escape(activeId)}"]`);
    if (!row) return;
    programmatic.current = true;
    box.scrollTo({
      top: row.offsetTop - box.clientHeight / 2 + row.offsetHeight / 2,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
    const id = window.setTimeout(() => (programmatic.current = false), 600);
    return () => {
      window.clearTimeout(id);
      programmatic.current = false;
    };
  }, [activeId, tab]);

  /* ---- Toàn màn hình ---- */
  const mainRef = useRef<HTMLElement>(null);
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void mainRef.current?.requestFullscreen?.().catch(() => undefined);
  }, []);

  /* ---- Phím tắt (giống tool transcript-video) ---- */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const el = event.target as HTMLElement | null;
      if (el?.matches("input, textarea, select") || event.ctrlKey || event.metaKey || event.altKey) return;
      const k = event.key;
      if (k === " ") {
        event.preventDefault();
        if (shadowTimer.current || !playing) play();
        else controlsRef.current?.pause();
      } else if (k === "ArrowRight") {
        if (!transcript.length) return;
        event.preventDefault();
        seekToCue(Math.min(transcript.length - 1, activeIdx + 1));
      } else if (k === "ArrowLeft") {
        if (!transcript.length) return;
        event.preventDefault();
        const back = active && timeRef.current + offset - active.seconds > 1 ? activeIdx : activeIdx - 1;
        seekToCue(Math.max(0, back));
      } else if (k === "r" || k === "R") {
        if (activeIdx >= 0) seekToCue(activeIdx);
      } else if (k === "[" || k === "]") {
        const i = RATES.indexOf(S.rate) + (k === "]" ? 1 : -1);
        if (i >= 0 && i < RATES.length) setSetting("rate", RATES[i]);
      } else if (k === "t" || k === "T") setSetting("viOn", !S.viOn);
      else if (k === "f" || k === "F") setSetting("furigana", !S.furigana);
      else if (k === "p" || k === "P") setSetting("panel", !S.panel);
      else if (k === "Escape") {
        closePopup();
        setMenu(null);
        setModal(null);
        setSyncOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [S, active, activeIdx, closePopup, offset, play, playing, seekToCue, setSetting, transcript.length]);

  /* ---- Lỗi tải tập ---- */
  const back = (
    <GlassButton
      material="tinted"
      size="sm"
      onClick={() => state.navigate("Library")}
      className="mb-2 bg-surface text-fg"
    >
      ← Kho nội dung
    </GlassButton>
  );
  if (detail.error) {
    return (
      <div className="tv p-6 flex flex-col gap-4">
        {back}
        {isUnauthorized(detail.error) ? (
          <LoginPrompt description="Tập này dành cho thành viên. Đăng nhập bằng Google để xem." onLogin={state.login} />
        ) : isNotFound(detail.error) ? (
          <EmptyState
            title="Tập không còn truy cập được"
            description="Tập này đã được gỡ hoặc chưa xuất bản."
            actionLabel="Về Kho nội dung"
            onAction={() => state.navigate("Library")}
          />
        ) : (
          <ErrorState error={detail.error} onRetry={detail.reload} />
        )}
      </div>
    );
  }

  /* ---- Trạng thái khớp video ↔ phụ đề ---- */
  const lastEnd = transcript.length ? transcript[transcript.length - 1].endSeconds : 0;
  const metaDuration = (detail.data?.durationMs ?? 0) / 1000;
  const sync = playerError
    ? { level: "err", text: playerError }
    : !playerReady
      ? { level: "wait", text: "Video chưa sẵn sàng – chưa khớp được với bảng phụ đề" }
      : metaDuration && playerDuration && Math.abs(playerDuration - metaDuration) > 2
        ? { level: "warn", text: `Thời lượng video (${formatTime(playerDuration)}) khác dữ liệu tập (${formatTime(metaDuration)}) – phụ đề có thể lệch` }
        : playerDuration && lastEnd > playerDuration + 2
          ? { level: "warn", text: "Phụ đề dài hơn video – có thể sai tập" }
          : { level: "ok", text: "Đang khớp với video" };
  const syncColor = SYNC_COLORS[sync.level as keyof typeof SYNC_COLORS];

  const title = detail.data?.title ?? ep.title;
  const credit = [detail.data?.channelName, seriesTitle, detail.data?.level ?? ep.level].filter(Boolean).join(" · ");
  const rootClass = ["tv", isMobile ? "p-4 pb-24" : "p-6", !S.furigana && "hide-furi", !S.viOn && "hide-vi", !S.jaOn && "hide-ja"]
    .filter(Boolean)
    .join(" ");
  const rootStyle = {
    "--tv-ja-scale": S.jaSize / 100,
    "--tv-vi-scale": S.viSize / 100,
    "--tv-weight": S.weight,
    "--tv-bg-opacity": S.bgOpacity / 100,
  } as React.CSSProperties;

  const lineFor = (item: TranscriptItem) => (
    <div className="tv-line">
      <div className="ja">
        <CueText item={item} color={speakerColor[item.id]} handlers={handlers} highlight={popup?.key} />
      </div>
      {item.vi && <div className="vi">{item.vi}</div>}
    </div>
  );
  const subtitle = shown ? (
    lineFor(shown)
  ) : activeIdx < 0 ? (
    <div className="tv-line tv-credit">
      <div className="ja">{title}</div>
      <div className="vi">{credit}</div>
    </div>
  ) : (
    <div className="tv-line">
      <div className="vi">&nbsp;</div>
    </div>
  );

  const episodes = siblings.data?.episodes.filter((item) => item.videoStatus === "VIDEO_PLAYABLE") ?? [];
  const episodeCount = seriesSlug ? episodes.length || 1 : 1;
  const analysis = active ?? transcript[0];

  return (
    <div className={rootClass} style={rootStyle}>
      {back}
      {/* Như tool transcript-video: không có dòng tiêu đề; tên tập nằm ở dòng đầu bảng Hội thoại. */}
      <h1 className="sr-only">{title}</h1>

      <div className={`tv-grid${S.panel ? "" : " panel-off"}`}>
        <section className="tv-main" ref={mainRef}>
          <div className="tv-player">
            {ready && detail.data?.youtubeId ? (
              <YouTubePlayer
                videoId={detail.data.youtubeId}
                startSeconds={startSeconds}
                segmentStart={detail.data.startSeconds}
                segmentEnd={detail.data.endSeconds}
                nativeControls
                onReady={(controls, duration) => {
                  controlsRef.current = controls;
                  setPlayerReady(true);
                  if (duration) setPlayerDuration(duration);
                }}
                onDuration={setPlayerDuration}
                onTime={setTime}
                onPlayingChange={setPlaying}
                onError={setPlayerError}
              />
            ) : ready && detail.data && externalMedia && licensedPlayable ? (
              <LicensedMediaPlayer url={externalMedia.url} startSeconds={startSeconds}
                segmentStart={detail.data.startSeconds} segmentEnd={detail.data.endSeconds}
                onReady={(controls, duration) => {
                  controlsRef.current = controls;
                  setPlayerReady(true);
                  setPlayerDuration(duration);
                }}
                onTime={setTime} onPlayingChange={setPlaying} onError={setPlayerError} />
            ) : detail.data && !detail.data.youtubeId ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white">
                <p>Chế độ đọc phụ đề. Không có đồng bộ video tự động.</p>
                {detail.data.youtubeUrl &&
                  <a href={detail.data.youtubeUrl} target="_blank" rel="noreferrer">Mở video trên YouTube</a>}
                {externalMedia && (
                  <>
                    <a className="underline" href={externalTime(0)} target="_blank" rel="noreferrer">Mở video nguồn</a>
                    <p className="max-w-lg px-4 text-center text-xs">{externalMedia.attribution}{" "}
                      <a className="underline" href={externalMedia.licenseUrl}>Giấy phép Creative Commons</a>
                    </p>
                  </>
                )}
              </div>
            ) : (
              <Skeleton className="absolute inset-0 h-full w-full rounded-none" />
            )}
            {playerError && (
              <p role="alert" className="tv-player-error">
                {playerError}
                {detail.data?.youtubeUrl && <> <a href={detail.data.youtubeUrl}>Mở trên YouTube</a></>}
              </p>
            )}
            {S.subMode === "overlay" && shown && <div className="tv-overlay">{lineFor(shown)}</div>}
          </div>
          {externalMedia && licensedPlayable && (
            <p className="py-2 text-xs text-muted">{externalMedia.attribution}{" "}
              <a className="underline" href={externalMedia.licenseUrl}>Giấy phép Creative Commons</a>
            </p>
          )}
          {detail.data?.subtitleStatus !== "SUBTITLE_READY" && detail.data && (
            <p className="text-sm text-muted py-2">
              {detail.data.subtitleStatus === "SUBTITLE_PENDING" ? "Đang chuẩn bị phụ đề học tập." : "Chưa có phụ đề học tập."}
            </p>
          )}

          {(S.subMode === "box" || hint) && (
            <div className="tv-subbox">
              {detail.loading ? (
                <Skeleton className="h-16 w-2/3" />
              ) : transcript.length ? (
                S.subMode === "box" && subtitle
              ) : (
                <p className="text-sm text-muted">Tập này chưa có phụ đề.</p>
              )}
              {hint && <div className="tv-hint">{hint}</div>}
            </div>
          )}

          <div className="tv-toolbar gap-2">
            <div className="tv-dd">
              <GlassButton
                material="tinted"
                size="md"
                title={`Chế độ: ${MODE_LABEL[S.viewMode]}`}
                aria-label={`Chế độ xem: ${MODE_LABEL[S.viewMode]}`}
                aria-expanded={menu === "mode"}
                onClick={() => setMenu(menu === "mode" ? null : "mode")}
                icon={<TvIcons.Mode />}
                iconPosition="start"
                className="bg-elevated text-fg !px-3"
              >
                <span className="caret">▾</span>
              </GlassButton>
              {menu === "mode" && (
                <div className="tv-menu" role="menu">
                  {(
                    [
                      ["watch", "Xem", "Phát liên tục, transcript chạy theo"],
                      ["read", "Đọc", "Dừng sau mỗi câu, Space để đọc tiếp"],
                      ["shadow", "Nói theo", "Dừng sau mỗi câu để bạn nhại lại, rồi tự phát tiếp"],
                    ] as const
                  ).map(([value, label, desc]) => (
                    <button
                      key={value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={S.viewMode === value}
                      className={S.viewMode === value ? "sel" : ""}
                      onClick={() => {
                        setSetting("viewMode", value);
                        setMenu(null);
                      }}
                    >
                      {label}
                      <small>{desc}</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="tv-dd">
              <GlassButton
                material="tinted"
                size="md"
                title="Kiểu phụ đề"
                aria-label="Kiểu phụ đề"
                aria-expanded={menu === "sub"}
                onClick={() => setMenu(menu === "sub" ? null : "sub")}
                icon={<TvIcons.Sub />}
                iconPosition="start"
                className="bg-elevated text-fg !px-3"
              >
                <span className="caret">▾</span>
              </GlassButton>
              {menu === "sub" && (
                <div className="tv-menu" role="menu">
                  {(
                    [
                      ["overlay", "Nổi trên video"],
                      ["box", "Khung riêng dưới video"],
                      ["off", "Tắt phụ đề"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={S.subMode === value}
                      className={S.subMode === value ? "sel" : ""}
                      onClick={() => {
                        setSetting("subMode", value);
                        setMenu(null);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <GlassButton
              material="tinted"
              size="md"
              title="Bật/tắt bảng transcript (P)"
              aria-label="Bật/tắt bảng transcript"
              aria-pressed={S.panel}
              onClick={() => setSetting("panel", !S.panel)}
              icon={<TvIcons.Panel />}
              iconPosition="start"
              className={`w-10 !px-0 ${S.panel ? "bg-[var(--tv-accent-fill)] text-white" : "text-fg"}`}
            />
            <GlassButton
              material="tinted"
              size="md"
              title="Tốc độ phát ([ và ])"
              onClick={() => setSetting("rate", RATES[(RATES.indexOf(S.rate) + 1) % RATES.length])}
              className="bg-elevated text-fg !px-3 font-mono text-xs"
            >
              {S.rate}x
            </GlassButton>
            <span className="spacer" />
            <GlassButtonGroup
              aria-label="Công cụ màn xem"
              size="md"
              material="tinted"
              className="bg-elevated text-fg"
            >
              <GlassButtonGroupItem reveal="Sổ tay" aria-label="Mở Sổ tay" onClick={() => state.navigate("Notebook")}>
                <TvIcons.Book />
              </GlassButtonGroupItem>
              <GlassButtonGroupItem reveal="Cài đặt" aria-label="Cài đặt" onClick={() => setModal("settings")}>
                <TvIcons.Gear />
              </GlassButtonGroupItem>
              <GlassButtonGroupItem reveal="Trợ giúp" aria-label="Trợ giúp" onClick={() => setModal("help")}>
                <TvIcons.Help />
              </GlassButtonGroupItem>
              <GlassButtonGroupSeparator />
              <GlassButtonGroupItem reveal="Toàn màn hình" aria-label="Toàn màn hình" onClick={toggleFullscreen}>
                <TvIcons.Full />
              </GlassButtonGroupItem>
            </GlassButtonGroup>
          </div>
        </section>

        <aside className="tv-side">
          <div className="tv-tabs gap-2 py-2">
            <GlassTabs
              aria-label="Bảng phụ đề và phân tích"
              size="md"
              value={tab}
              onValueChange={(value) => {
                setTab(value);
                if (value === "dialog") lastUserScroll.current = 0;
              }}
              highlightClassName="bg-[var(--glass-elevated)]"
              className="flex-1 justify-between"
              options={[
                { value: "dialog", label: "Hội thoại" },
                { value: "analysis", label: "Phân tích" },
                { value: "episodes", label: `Tập (${episodeCount})` },
              ]}
            />
            <GlassButton
              material="tinted"
              size="md"
              className="tv-info w-10 !px-0 text-fg relative"
              title="Trạng thái đồng bộ"
              aria-label="Trạng thái đồng bộ"
              aria-expanded={syncOpen}
              onClick={(e) => {
                e.stopPropagation();
                setSyncOpen((v) => !v);
              }}
            >
              <TvIcons.Info width={20} height={20} />
              <span className="dot" style={{ background: syncColor }} />
            </GlassButton>
          </div>

          {tab === "dialog" && (
            <div
              className="tv-body"
              ref={listRef}
              onScroll={() => {
                if (!programmatic.current) lastUserScroll.current = Date.now();
              }}
            >
              <div className="tv-cue credit">
                <button type="button" className="tv-play" style={{ backgroundColor: "var(--tv-accent-fill)" }} onClick={() => seekToCue(-1)} aria-label="Phát từ đầu">
                  <PlayIcon />
                </button>
                <div>
                  <div className="ja">{title}</div>
                  {credit && <div className="tr" style={{ color: "var(--tv-active-tr)" }}>{credit}</div>}
                </div>
                <span />
              </div>
              {detail.loading ? (
                <>
                  <Skeleton className="h-16 w-full mb-2" />
                  <Skeleton className="h-16 w-full" />
                </>
              ) : transcript.length ? (
                <TranscriptCues
                  transcript={transcript}
                  episodeId={ep.id}
                  activeIndex={activeIdx}
                  savedKeys={state.savedKeys}
                  speakerColor={speakerColor}
                  handlers={handlers}
                  highlight={popup?.key}
                  onSeek={detail.data?.youtubeId || licensedPlayable ? seekToCue : undefined}
                  externalTime={detail.data?.youtubeId || licensedPlayable ? undefined : externalTime}
                  onSave={saveCue}
                  onAsk={askCue}
                />
              ) : (
                <div className="tv-empty">Transcript trống</div>
              )}
            </div>
          )}

          {tab === "analysis" && (
            <div className="tv-body">
              {analysis ? (
                <AnalysisPanel
                  item={analysis}
                  index={transcript.indexOf(analysis)}
                  total={transcript.length}
                  color={speakerColor[analysis.id]}
                  handlers={handlers}
                  highlight={popup?.key}
                  sub={anaSub}
                  setSub={setAnaSub}
                  onLookup={(key, term, el, surface) => openLookup(key, term, el.getBoundingClientRect(), surface, analysis)}
                />
              ) : (
                <div className="tv-empty">Phát video hoặc bấm một câu để xem phân tích.</div>
              )}
            </div>
          )}

          {tab === "episodes" && (
            <div className="tv-body">
              {!seriesSlug ? (
                <>
                  <button type="button" className="tv-ep current" aria-current="true">
                    <span className="tv-ep-num">–</span>
                    <span>
                      <div>{title}</div>
                      <div className="text-xs text-muted">{transcript.length} câu · Tập lẻ</div>
                    </span>
                  </button>
                  <div className="tv-empty">Tập này không thuộc series nào.</div>
                </>
              ) : siblings.loading ? (
                <Skeleton className="h-14 w-full" />
              ) : (
                <>
                  <div className="text-xs text-muted mx-1.5 mb-2">{seriesTitle}</div>
                  {episodes.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`tv-ep${item.id === ep.id ? " current" : ""}`}
                      aria-current={item.id === ep.id || undefined}
                      onClick={() => item.id !== ep.id && state.openEpisode(toEpisode(item), { startAt: 0 })}
                    >
                      <span className="tv-ep-num">{item.episodeNumber ?? "–"}</span>
                      <span>
                        <div>{item.title}</div>
                        <div className="text-xs text-muted">
                          {[item.level, item.durationMs ? formatTime(item.durationMs / 1000) : ""].filter(Boolean).join(" · ")}
                        </div>
                      </span>
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </aside>
      </div>

      {popup && (
        <WordPopup
          popup={popup}
          saved={(id) => state.savedKeys.has(wordKey(id))}
          onSave={(entry) => state.toggleWord(entry)}
          onAsk={() => {
            const label = popup.surface ?? popup.term;
            if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
            openPuku({
              context: { term: popup.term, ...(popup.cue ? { episodeId: ep.id, cueId: popup.cue.id } : {}) },
              label,
              question: `Giải thích từ “${label}” giúp mình.`,
            });
            setPopup(null);
          }}
          episodeTitle={title}
          episodeId={ep.id}
          onEnter={() => hideTimer.current && window.clearTimeout(hideTimer.current)}
          onLeave={() => {
            if (S.hoverLookup && !isMobile) hideTimer.current = window.setTimeout(() => setPopup(null), 300);
          }}
          onRetry={() => openLookup(popup.key, popup.term, popup.rect, popup.surface, popup.cue)}
        />
      )}

      {syncOpen && (
        <SyncPopup
          color={syncColor}
          text={sync.text}
          time={time}
          index={activeIdx}
          total={transcript.length}
          offset={offset}
          onOffset={(value) => {
            setOffset(value);
            try {
              window.localStorage.setItem(offsetKey, String(value));
            } catch {
              // Bỏ qua
            }
          }}
          onClose={() => setSyncOpen(false)}
        />
      )}

      {menu && <div className="fixed inset-0 z-30" onClick={() => setMenu(null)} aria-hidden />}

      {modal === "settings" && (
        <SettingsModal
          S={S}
          set={setSetting}
          reset={() => {
            for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
              if (key !== "panel" && key !== "viewMode") setSetting(key, DEFAULTS[key]);
            }
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal === "help" && <HelpModal onClose={() => setModal(null)} />}
    </div>
  );
};

/* ------------------------------------------------------------------ Phân tích */
const AnalysisPanel: React.FC<{
  item: TranscriptItem;
  index: number;
  total: number;
  color?: string;
  handlers: WordHandlers;
  highlight?: string;
  sub: "vocab" | "kanji" | "grammar";
  setSub: (value: "vocab" | "kanji" | "grammar") => void;
  onLookup: (key: string, term: string, el: HTMLElement, surface?: string) => void;
}> = ({ item, index, total, color, handlers, highlight, sub, setSub, onLookup }) => {
  const vocab = useMemo(() => {
    const seen = new Set<string>();
    const list: { key: string; lemma: string; surface: string; reading: string }[] = [];
    for (const group of groupSegments(item.segments)) {
      const word = group.dictId ? item.words?.[group.dictId] : undefined;
      if (!word || seen.has(word.lemma)) continue;
      seen.add(word.lemma);
      const reading = group.segments.map((s) => s.furigana ?? s.kanji).join("");
      list.push({ key: group.dictId!, lemma: word.lemma, surface: word.surface, reading: reading !== word.surface ? reading : "" });
    }
    return list;
  }, [item]);
  const kanji = useMemo(() => Array.from(new Set(item.jpPlain.match(/[一-鿿々]/g) ?? [])), [item]);
  const grammarCount = item.grammarNote ? 1 : 0;

  return (
    <>
      <div className="tv-now">
        <div className="meta">
          CÂU THOẠI ĐANG PHÁT · {formatTime(item.seconds)} – {formatTime(item.endSeconds)} · #{index + 1}/{total}
        </div>
        <div className="ja">
          <CueText item={item} color={color} handlers={handlers} highlight={highlight} />
        </div>
        {item.vi && <div className="tr text-sm text-muted">{item.vi}</div>}
      </div>
      <div className="mb-3">
        <GlassTabs
          aria-label="Phân tích câu"
          size="sm"
          value={sub}
          onValueChange={setSub}
          highlightClassName="bg-[#e53945] text-white"
          className="w-full justify-between"
          options={[
            { value: "vocab", label: `Từ vựng (${vocab.length})` },
            { value: "kanji", label: `Kanji (${kanji.length})` },
            { value: "grammar", label: `Ngữ pháp (${grammarCount})` },
          ]}
        />
      </div>
      {sub === "vocab" &&
        (vocab.length ? (
          vocab.map((w) => (
            <button key={w.key} type="button" className="tv-item" onClick={(e) => onLookup(w.key, w.lemma, e.currentTarget, w.surface)}>
              <span className="big">{w.lemma}</span>
              {w.reading && <span className="reading">{w.reading}</span>}
              <span className="go">Tra nghĩa ›</span>
            </button>
          ))
        ) : (
          <div className="tv-empty">Không có từ tra được trong câu này.</div>
        ))}
      {sub === "kanji" &&
        (kanji.length ? (
          kanji.map((char) => (
            <button key={char} type="button" className="tv-item" onClick={(e) => onLookup(`kanji:${char}`, char, e.currentTarget)}>
              <span className="big kanji-big">{char}</span>
              <span className="go">Tra kanji ›</span>
            </button>
          ))
        ) : (
          <div className="tv-empty">Câu này không có kanji.</div>
        ))}
      {sub === "grammar" &&
        (item.grammarNote ? (
          <div className="tv-item" style={{ display: "block" }}>
            {item.level && <span className="tv-jlpt">{item.level}</span>}
            <p className="whitespace-pre-line text-sm mt-1">{item.grammarNote}</p>
          </div>
        ) : (
          <div className="tv-empty">Chưa có ghi chú ngữ pháp cho câu này.</div>
        ))}
    </>
  );
};

/* ------------------------------------------------------------------ Hộp tra từ */
const WordPopup: React.FC<{
  popup: NonNullable<Popup>;
  saved: (entryId: string) => boolean;
  onSave: (entry: ReturnType<typeof toWordEntry>) => void;
  onAsk: () => void;
  episodeTitle: string;
  episodeId: string;
  onEnter: () => void;
  onLeave: () => void;
  onRetry: () => void;
}> = ({ popup, saved, onSave, onAsk, episodeTitle, episodeId, onEnter, onLeave, onRetry }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: -9999, top: -9999 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { rect } = popup;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = Math.max(8, Math.min(rect.left + rect.width / 2 - w / 2, window.innerWidth - w - 8));
    const top = rect.bottom + h + 12 > window.innerHeight ? Math.max(8, rect.top - h - 6) : rect.bottom + 6;
    setPos({ left, top });
  }, [popup]);

  const first = popup.data ? popup.data.entries[0] ?? popup.data.kanji[0] : undefined;
  const extra = popup.data ? Math.max(0, popup.data.entries.length - 1) : 0;
  const isSaved = first ? saved(first.id) : false;
  return (
    <div ref={ref} className="tv-pop" style={pos} role="dialog" aria-label="Nghĩa của từ" onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <div className="surface">{popup.surface ?? popup.term}</div>
      {popup.error ? (
        <div className="meaning flex items-center gap-2">
          <span>{errorMessage(popup.error)}</span>
          <GlassButton material="tinted" size="sm" className="bg-elevated text-fg" onClick={onRetry}>
            Thử lại
          </GlassButton>
        </div>
      ) : !popup.data ? (
        <div className="meaning text-muted">Đang tra…</div>
      ) : !first ? (
        <div className="meaning text-muted">Không tìm thấy “{popup.term}” trong từ điển.</div>
      ) : (
        <>
          <div className="reading">
            {first.readings[0]} <span className="romaji">{first.readings[0] ? toRomaji(first.readings[0]) : ""}</span>
            {first.readings.length > 1 && <span className="romaji"> · {first.readings.slice(1, 3).join("、")}</span>}
          </div>
          {popup.surface && popup.term !== popup.surface && (
            <div className="row">
              Dạng từ điển: <b style={{ color: "var(--text-primary)" }}>{popup.term}</b>
            </div>
          )}
          <div className="meaning">{glossText(first)}</div>
          <div className="row">
            {first.partsOfSpeech?.[0] && <span className="tv-badge" title={first.partsOfSpeech[0]}>{first.partsOfSpeech[0].split(" (")[0]}</span>}
            {first.jlptLevel && <span className="tv-jlpt">{first.jlptLevel}</span>}
            {extra > 0 && <span>+{extra} nghĩa khác</span>}
            <span style={{ flex: 1 }} />
            <GlassButton
              material="tinted"
              size="sm"
              aria-pressed={isSaved}
              className={isSaved ? "bg-brand-tint text-on-brand-tint" : "bg-[var(--tv-accent-fill)] text-white"}
              onClick={() => onSave(toWordEntry(first, { cue: popup.cue, episodeTitle, episodeId }))}
            >
              {isSaved ? "✓ Đã lưu" : "Lưu vào sổ tay"}
            </GlassButton>
          </div>
        </>
      )}
      <button type="button" className="mt-3 text-sm underline" onClick={onAsk}>Giải thích từ này với Puku</button>
    </div>
  );
};

/* ------------------------------------------------------------------ Trạng thái đồng bộ */
const SyncPopup: React.FC<{
  color: string;
  text: string;
  time: number;
  index: number;
  total: number;
  offset: number;
  onOffset: (value: number) => void;
  onClose: () => void;
}> = ({ color, text, time, index, total, offset, onOffset, onClose }) => {
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(".tv-sync, .tv-info")) onClose();
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [onClose]);
  return (
    <div className="tv-pop tv-sync" style={{ top: 140, right: 32 }} role="dialog" aria-label="Trạng thái đồng bộ">
      <div className="state">
        <i style={{ background: color }} />
        {text}
      </div>
      <div className="text-muted">
        Thời gian: {formatTime(time)} · Câu: {index >= 0 ? `#${index + 1}` : "–"}/{total}
      </div>
      <div style={{ margin: "10px 0 4px", fontWeight: 600 }}>
        Chỉnh lệch phụ đề: {offset >= 0 ? "+" : ""}
        {offset.toFixed(1)}s
      </div>
      <GlassButtonGroup aria-label="Chỉnh lệch phụ đề" size="sm" material="tinted" className="bg-elevated text-fg">
        {[-0.5, -0.1, 0.1, 0.5].map((d) => (
          <GlassButtonGroupItem key={d} onClick={() => onOffset(Math.round((offset + d) * 10) / 10)}>
            {d > 0 ? "+" : ""}
            {d}s
          </GlassButtonGroupItem>
        ))}
        <GlassButtonGroupSeparator />
        <GlassButtonGroupItem onClick={() => onOffset(0)}>Đặt lại</GlassButtonGroupItem>
      </GlassButtonGroup>
      <p className="text-muted" style={{ fontSize: 12, margin: "8px 0 0" }}>
        Phụ đề hiện sớm → bấm số âm; hiện trễ → bấm số dương.
      </p>
      <div style={{ marginTop: 8, fontSize: 12 }} className="text-muted">
        <span style={{ color: "#2fb170" }}>●</span> khớp &nbsp;<span style={{ color: "#e3a21a" }}>●</span> có thể lệch &nbsp;
        <span style={{ color: "#e53945" }}>●</span> lỗi video &nbsp;<span style={{ color: "#9a9aa8" }}>●</span> đang tải
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ Cài đặt & trợ giúp */
const ModalShell: React.FC<{ label: string; onClose: () => void; children: React.ReactNode }> = ({ label, onClose, children }) => (
  <div className="tv-modal-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
    <div className="tv-modal" role="dialog" aria-modal="true" aria-label={label}>
      {children}
    </div>
  </div>
);

const Switch: React.FC<{ checked: boolean; onChange: (value: boolean) => void; label: string }> = ({ checked, onChange }) => (
  <GlassSwitch checked={checked} onChange={onChange} label="" size="sm" color="#e53945" />
);

function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <GlassTabs
      aria-label="Lựa chọn"
      size="sm"
      value={String(value)}
      onValueChange={(next) => {
        const match = options.find(([v]) => String(v) === next);
        if (match) onChange(match[0]);
      }}
      highlightClassName="bg-surface dark:bg-elevated"
      options={options.map(([v, label]) => ({ value: String(v), label }))}
    />
  );
}

const SettingsModal: React.FC<{
  S: Settings;
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  reset: () => void;
  onClose: () => void;
}> = ({ S, set, reset, onClose }) => {
  const range = (key: "jaSize" | "viSize" | "bgOpacity", min: number, max: number, step: number, unit: string) => (
    <span className="flex items-center gap-2">
      <input type="range" min={min} max={max} step={step} value={S[key]} onChange={(e) => set(key, Number(e.target.value))} />
      <span className="text-muted text-xs w-10">
        {S[key]}
        {unit}
      </span>
    </span>
  );
  return (
    <ModalShell label="Cài đặt" onClose={onClose}>
      <div className="flex items-center gap-2">
        <h3>Cài đặt</h3>
        <span className="flex-1" />
        <GlassButton material="tinted" size="sm" className="bg-elevated text-fg" onClick={reset}>
          Mặc định
        </GlassButton>
        <GlassButton size="sm" className="bg-[var(--tv-accent-fill)] text-white" onClick={onClose}>
          Xong
        </GlassButton>
      </div>
      <p className="text-muted" style={{ margin: "0 0 8px", fontSize: 13 }}>
        Tự lưu trên trình duyệt này.
      </p>
      <div className="tv-set">
        <h4>Tiếng Việt</h4>
        <div className="tv-row">
          Hiện bản dịch <Switch label="Hiện bản dịch" checked={S.viOn} onChange={(v) => set("viOn", v)} />
        </div>
        <div className="tv-row">Cỡ chữ {range("viSize", 60, 200, 5, "%")}</div>
      </div>
      <div className="tv-set">
        <h4>Tiếng Nhật</h4>
        <div className="tv-row">
          Hiện câu gốc <Switch label="Hiện câu gốc" checked={S.jaOn} onChange={(v) => set("jaOn", v)} />
        </div>
        <div className="tv-row">Cỡ chữ {range("jaSize", 60, 200, 5, "%")}</div>
        <div className="tv-row">
          Furigana <Switch label="Furigana" checked={S.furigana} onChange={(v) => set("furigana", v)} />
        </div>
      </div>
      <div className="tv-set">
        <h4>Phụ đề hiển thị</h4>
        <div className="tv-row">
          Vị trí{" "}
          <Seg<SubMode> value={S.subMode} options={[["overlay", "Nổi"], ["box", "Khung"], ["off", "Tắt"]]} onChange={(v) => set("subMode", v)} />
        </div>
        <div className="tv-row">Độ mờ nền (khi nổi) {range("bgOpacity", 0, 100, 5, "%")}</div>
        <div className="tv-row">
          Độ dày nét{" "}
          <Seg<number> value={S.weight} options={[[400, "Thường"], [500, "Vừa"], [600, "Đậm"], [800, "Rất đậm"]]} onChange={(v) => set("weight", v)} />
        </div>
      </div>
      <div className="tv-set">
        <h4>Phát video</h4>
        <div className="tv-row">
          Tốc độ <Seg<number> value={S.rate} options={RATES.map((r) => [r, `${r}x`])} onChange={(v) => set("rate", v)} />
        </div>
        <div className="tv-row">
          Tự dừng cuối câu{" "}
          <Seg<"off" | "each"> value={S.autoPause} options={[["off", "Tắt"], ["each", "Mỗi câu"]]} onChange={(v) => set("autoPause", v)} />
        </div>
      </div>
      <div className="tv-set">
        <h4>Tra từ</h4>
        <div className="tv-row">
          Di chuột vào từ để hiện nghĩa{" "}
          <Switch label="Di chuột để tra từ" checked={S.hoverLookup} onChange={(v) => set("hoverLookup", v)} />
        </div>
      </div>
    </ModalShell>
  );
};

const HelpModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <ModalShell label="Trợ giúp" onClose={onClose}>
    <h3>Trợ giúp</h3>
    <div className="tv-set">
      <h4>Phím tắt</h4>
      <div className="tv-row">
        <span>
          <kbd>Space</kbd> Phát / dừng (tiếp tục sau khi tự dừng)
        </span>
      </div>
      <div className="tv-row">
        <span>
          <kbd>←</kbd> / <kbd>→</kbd> Câu trước / câu sau
        </span>
      </div>
      <div className="tv-row">
        <span>
          <kbd>R</kbd> Nghe lại câu hiện tại
        </span>
      </div>
      <div className="tv-row">
        <span>
          <kbd>[</kbd> / <kbd>]</kbd> Giảm / tăng tốc độ
        </span>
      </div>
      <div className="tv-row">
        <span>
          <kbd>T</kbd> Ẩn/hiện bản dịch · <kbd>F</kbd> Furigana · <kbd>P</kbd> Bảng transcript
        </span>
      </div>
    </div>
    <div className="tv-set">
      <h4>Chế độ</h4>
      <p className="text-sm">
        <b>Xem</b>: phát liên tục. <b>Đọc</b>: dừng sau mỗi câu để đọc kỹ. <b>Nói theo</b>: dừng sau mỗi câu, chờ bạn nhại lại rồi tự
        phát tiếp.
      </p>
      <p className="text-sm mt-2">
        Rê chuột (hoặc chạm) vào từ để xem nghĩa và lưu vào Sổ tay. Bấm nút ▶ ở mỗi câu để tua tới câu đó, bấm ♡ để lưu câu.
      </p>
    </div>
    <div className="text-right mt-3">
      <GlassButton size="sm" className="bg-[var(--tv-accent-fill)] text-white" onClick={onClose}>
        Đóng
      </GlassButton>
    </div>
  </ModalShell>
);
