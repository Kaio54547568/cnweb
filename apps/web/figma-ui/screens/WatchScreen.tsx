import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, MessageCircle } from "lucide-react";
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassTabs,
} from "@/components/liquid-glass";
import { Switch as GlassSwitch } from "@/components/liquid-glass/controls/Switch";
import { TvIcons } from "./watch-icons";
import { Badge, EmptyState, Skeleton } from "../components/DesignSystem";
import type { AppState, WatchTarget } from "../components/appState";
import { PlayerControls, YouTubePlayer, preloadYouTubeApi } from "../components/YouTubePlayer";
import { LicensedMediaPlayer } from "../components/LicensedMediaPlayer";
import { ListeningDictation, type DictationDifficulty } from "../components/ListeningDictation";
import { dictationCharacters, dictationCueAt, dictationCueEnded, dictationCueStart } from "../lib/listening-dictation";
import type { RubySegment, TranscriptItem } from "../data/mockData";
import { ApiError, endpoints, errorMessage, type ApiDictionary } from "../lib/api";
import { useSession } from "next-auth/react";
import { createCheckpointWriter } from "../lib/checkpoint-writer";
import { useAsync } from "../lib/hooks";
import { createCueClock, visibleCueRows } from "../lib/cue-timing";
import { followTranscript } from "../lib/transcript-follow";
import { toRomaji } from "../lib/romaji";
import { cueKey, formatTime, glossText, toEpisode, toTranscript, toWordEntry, wordKey } from "../lib/mappers";
import { ErrorState, LoginPrompt, isNotFound, isUnauthorized } from "./common";

/*
 * Màn Xem tập Kotoba — tối ưu tốc độ tải video (phát YouTube ngay lập tức từ metadata tập,
 * tách tick thời gian khỏi re-render React) và giao diện Liquid Glass gọn gàng, rõ ràng.
 */

type ViewMode = "watch" | "read" | "shadow" | "listening";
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
  bgOpacity: 68,
  hoverLookup: true,
};
const SETTINGS_KEY = "cnweb-watch-settings-v1";
const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];
const MODE_LABEL: Record<ViewMode, string> = { watch: "Xem", read: "Đọc", shadow: "Nói theo", listening: "Luyện nghe" };
const SUB_LABEL: Record<SubMode, string> = { box: "Khung", overlay: "Nổi", off: "Tắt" };
const SPEAKER_FALLBACK = "#6c8ebf";
const SPEAKER_COLORS = [
  "#E07A5F", "#2A9D8F", "#3D7EA6", "#8B5CF6", "#D97706", "#DB2777",
  "#0EA5E9", "#10B981", "#EF4444", "#6366F1", "#14B8A6", "#B45309",
];
const NONSPEECH_COLOR = "#94a3b8";

const isNonSpeech = (text: string) => {
  const t = text.trim();
  return /^[♪～〜~\s]+$/.test(t) || /^♪|♪$/.test(t) || /^[（(［\[][^）)］\]]*[）)］\]]$/.test(t);
};
function speakerPaletteColor(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return SPEAKER_COLORS[hash % SPEAKER_COLORS.length];
}
const SYNC_COLORS = { ok: "#22c55e", warn: "#eab308", err: "#ef4444", wait: "#94a3b8" } as const;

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
  ({ item, color, handlers, highlight }) => {
    const groups = useMemo(() => groupSegments(item.segments), [item.segments]);
    return (
      <>
        {item.speaker && (
          <span
            className="tv-spk"
            style={{ color: `color-mix(in srgb, var(--text-primary) 55%, ${color ?? SPEAKER_FALLBACK})` }}
          >
            ({item.speaker})
          </span>
        )}
        {groups.map((group, i) => {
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
    );
  },
);
CueText.displayName = "CueText";

const PlayIcon = () => <TvIcons.Play />;
const HEART_SPARK_ANGLES = [0, 60, 120, 180, 240, 300];

const TranscriptCue = React.memo(function TranscriptCue({
  item, index, color, active, concurrent, playing, saved, handlers, highlight, onSeek, sourceLink, onSave, onAsk,
}: {
  item: TranscriptItem;
  index: number;
  color?: string;
  active: boolean;
  concurrent: boolean;
  playing: boolean;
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
      className={`tv-cue${active || concurrent ? " active" : ""}${color === NONSPEECH_COLOR ? " nonspeech" : ""}`}
    >
      {onSeek ? (
        <button
          type="button"
          className="tv-play"
          style={{ backgroundColor: color ?? SPEAKER_FALLBACK }}
          onClick={() => onSeek(index)}
          title={`Phát từ ${item.startTime}`}
          aria-label={`Phát câu ${index + 1} từ ${item.startTime}`}
        >
          {active ? (
            <span className={`kotoba-eq${playing ? "" : " paused"}`} aria-hidden="true">
              <i /><i /><i />
            </span>
          ) : (
            <PlayIcon />
          )}
        </button>
      ) : sourceLink ? (
        <a href={sourceLink} target="_blank" rel="noreferrer" className="text-xs font-mono text-focus hover:underline">
          {item.startTime}
        </a>
      ) : (
        <span className="text-xs font-mono text-muted">{item.startTime}</span>
      )}
      <div className="min-w-0">
        <div className="ja">
          <CueText item={item} color={color} handlers={handlers} highlight={highlight} />
        </div>
        {item.vi && <div className="tr">{item.vi}</div>}
      </div>
      <div className="tv-cue-actions">
        <button
          type="button"
          className={`tv-heart${saved ? " on" : ""}`}
          title={saved ? "Bỏ lưu câu" : "Lưu câu vào Sổ tay"}
          aria-pressed={saved}
          onClick={() => onSave(item)}
        >
          <TvIcons.Heart />
          {saved && (
            <span className="kotoba-heart-sparks" aria-hidden="true">
              {HEART_SPARK_ANGLES.map((deg) => (
                <i key={deg} style={{ "--spark-a": `${deg}deg` } as React.CSSProperties} />
              ))}
            </span>
          )}
        </button>
        <button
          type="button"
          className="tv-heart"
          title="Giải thích câu này với Puku"
          aria-label={`Giải thích câu ${index + 1} với Puku`}
          onClick={() => onAsk(item)}
        >
          <MessageCircle />
        </button>
      </div>
    </div>
  );
});

type TranscriptProps = {
  transcript: TranscriptItem[];
  episodeId: string;
  activeIndex: number;
  concurrent?: ReadonlySet<number>;
  playing: boolean;
  savedKeys: ReadonlySet<string>;
  speakerColor: Record<string, string>;
  handlers: WordHandlers;
  highlight?: string;
  onSeek?: (index: number) => void;
  externalTime?: (seconds: number) => string | undefined;
  onSave: (item: TranscriptItem) => void;
  onAsk: (item: TranscriptItem) => void;
};

const CUES_PER_BLOCK = 32;

// Keep every cue in the DOM for search, scrolling and keyboard navigation.
// Only blocks containing the previous or current cue update during playback.
const TranscriptCues = React.memo(function TranscriptCues(props: TranscriptProps) {
  const { transcript, activeIndex, playing } = props;
  const blocks = useMemo(() => {
    const groups: TranscriptItem[][] = [];
    for (let i = 0; i < transcript.length; i += CUES_PER_BLOCK) {
      groups.push(transcript.slice(i, i + CUES_PER_BLOCK));
    }
    return groups;
  }, [transcript]);

  return blocks.map((block, index) => {
    const start = index * CUES_PER_BLOCK;
    const active = activeIndex >= start && activeIndex < start + block.length;
    return (
      <TranscriptBlock
        key={start}
        {...props}
        transcript={block}
        start={start}
        activeIndex={active ? activeIndex - start : -1}
        playing={active && playing}
      />
    );
  });
});

const TranscriptBlock = React.memo(function TranscriptBlock({
  start, transcript, episodeId, activeIndex, concurrent, playing, savedKeys, speakerColor, handlers, highlight, onSeek, externalTime, onSave, onAsk,
}: TranscriptProps & { start: number }) {
  return transcript.map((item, index) => (
    <TranscriptCue
      key={item.id}
      item={item}
      index={start + index}
      active={index === activeIndex}
      concurrent={concurrent?.has(start + index) ?? false}
      playing={playing && index === activeIndex}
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
  const { data: session } = useSession();
  const account = state.isLoggedIn ? session?.accountId : undefined;
  const target = state.watch;
  if (!target) {
    return (
      <div className="p-6 max-w-[1280px] mx-auto">
        <EmptyState
          title="Chưa chọn tập nào"
          description="Chọn một tập trong Kho nội dung để bắt đầu học."
          actionLabel="Mở Kho nội dung"
          onAction={() => state.navigate("Library")}
        />
      </div>
    );
  }
  return <WatchInner key={JSON.stringify([target.nonce, account])} account={account} state={state} target={target} isMobile={isMobile} />;
};

const WatchInner: React.FC<{ account?: string; state: AppState; target: WatchTarget; isMobile: boolean }> = ({
  account,
  state,
  target,
  isMobile,
}) => {
  const ep = target.episode;
  const { isLoggedIn, mergeSavedKeys, refreshCheckpoints, saveCheckpoint: persistPosition, fail, toggleCue, openPuku } = state;

  /* Nạp trước YouTube IFrame API ngay lập tức */
  useEffect(() => {
    void preloadYouTubeApi().catch(() => undefined);
  }, []);

  /* Tải song song: chi tiết tập + tiến độ + danh sách tập cùng series + trạng thái bookmark */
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

  /* Tải bookmark song song ngay khi vào màn, không chờ detail.data */
  useEffect(() => {
    if (!isLoggedIn) return;
    const controller = new AbortController();
    endpoints
      .bookmarkKeysForEpisode(ep.id, controller.signal)
      .then(({ keys }) => mergeSavedKeys(keys, `cue:${ep.id}:`))
      .catch(() => undefined);
    return () => controller.abort();
  }, [isLoggedIn, ep.id, mergeSavedKeys]);

  const transcript = useMemo<TranscriptItem[]>(
    () => (detail.data ? detail.data.cues.map(toTranscript).sort((a, b) => a.seconds - b.seconds) : []),
    [detail.data],
  );
  const cueById = useMemo(
    () => new Map(transcript.map((item) => [item.id, item] as const)),
    [transcript],
  );

  const externalMedia = detail.data?.externalMedia;
  const licensedPlayable = !!externalMedia && detail.data?.videoStatus === "VIDEO_PLAYABLE";
  const youtubeId = detail.data ? detail.data.youtubeId : ep.youtubeId ?? null;
  const hasPlayablePlayer = Boolean(youtubeId) || licensedPlayable;
  const segmentStart = detail.data?.startSeconds ?? ep.startSeconds ?? 0;
  const segmentEnd = detail.data ? detail.data.endSeconds : ep.endSeconds ?? null;
  const initialStartSeconds = target.startAt ?? (ep.lastWatchedSecond > 0 ? ep.lastWatchedSecond : 0);

  const externalTime = useCallback(
    (seconds: number) =>
      externalMedia
        ? `${externalMedia.url}#t=${(detail.data?.startSeconds ?? 0) + seconds}`
        : detail.data?.youtubeUrl?.replace(/&t=\d+s$/, `&t=${Math.floor((detail.data.startSeconds ?? 0) + seconds)}s`),
    [detail.data?.startSeconds, detail.data?.youtubeUrl, externalMedia],
  );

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
        // Bỏ qua
      }
      return next;
    });
  }, []);
  const offsetKey = `cnweb-watch-offset-${ep.id}`;
  const [offset, setOffset] = useState(0);
  useEffect(() => setOffset(readNumber(offsetKey)), [offsetKey]);

  /* ---- Trình phát (giữ thời gian trong ref, chỉ cập nhật giao diện khi đổi câu) ---- */
  const controlsRef = useRef<PlayerControls | null>(null);
  const timeRef = useRef(initialStartSeconds);
  const resumeClosed = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [playerDuration, setPlayerDuration] = useState(0);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [visibleRows, setVisibleRows] = useState<number[]>([]);
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncTime, setSyncTime] = useState(initialStartSeconds);
  const [hint, setHint] = useState("");
  const [shadowProgress, setShadowProgress] = useState<number | null>(null);
  const listening = S.viewMode === "listening";
  const dictationRows = useMemo(() => transcript.flatMap((item, index) =>
    item.endSeconds > item.seconds && !isNonSpeech(item.jpPlain) && dictationCharacters(item.jpPlain).length ? [index] : []), [transcript]);
  const dictationRowsRef = useRef(dictationRows);
  dictationRowsRef.current = dictationRows;
  const [dictationIndex, setDictationIndex] = useState(-1);
  const dictationIndexRef = useRef(-1);
  const dictationStopped = useRef(false);
  const [dictationDifficulty, setDictationDifficulty] = useState<DictationDifficulty>("normal");
  const selectDictationCue = useCallback((index: number) => {
    dictationIndexRef.current = index;
    dictationStopped.current = false;
    setDictationIndex(index);
  }, []);

  /* Refs đồng bộ cho callback onTime không bị stale */
  const transcriptRef = useRef(transcript);
  transcriptRef.current = transcript;
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  const settingsRef = useRef(S);
  settingsRef.current = S;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const activeIdxRef = useRef(activeIdx);
  activeIdxRef.current = activeIdx;
  const visibleRowsRef = useRef(visibleRows);
  visibleRowsRef.current = visibleRows;
  const syncOpenRef = useRef(syncOpen);
  syncOpenRef.current = syncOpen;

  const [sampleCue] = useState(createCueClock);
  const shadowTimer = useRef<number | null>(null);

  const clearShadow = useCallback(() => {
    if (shadowTimer.current) window.clearTimeout(shadowTimer.current);
    shadowTimer.current = null;
    setShadowProgress(null);
    setHint("");
  }, []);

  useEffect(() => {
    if (playerReady) controlsRef.current?.setRate(S.rate);
  }, [S.rate, playerReady]);

  // Resume is a one-shot startup hint. An in-flight response must never
  // override playback, a native scrub, or an explicit choice in the transcript.
  const applyResume = useCallback((controls: PlayerControls) => {
    if (!needResume || resumeClosed.current || !resume.data) return;
    resumeClosed.current = true;
    const posSec = (resume.data.checkpoint?.positionMs ?? 0) / 1000;
    if (posSec > 1 && Math.abs(posSec - initialStartSeconds) > 2) {
      controls.seek(posSec);
      timeRef.current = posSec;
    }
  }, [needResume, resume.data, initialStartSeconds]);

  useEffect(() => {
    if (playerReady && controlsRef.current) applyResume(controlsRef.current);
  }, [playerReady, applyResume]);

  const syncCueAtTime = useCallback(function sync(seconds: number, discontinuity = false, action?: "resume" | "ended") {
    timeRef.current = seconds;
    const list = transcriptRef.current;
    const t = seconds + offsetRef.current;
    if (syncOpenRef.current) setSyncTime(seconds);

    const curSettings = settingsRef.current;
    if (curSettings.viewMode === "listening") {
      const selected = list[dictationIndexRef.current];
      // A native scrub can start a different exercise. A normal time update,
      // even inside an overlapping cue, never changes the current answer.
      if (!selected || (discontinuity && !action && (t < selected.seconds - 0.06 || t >= selected.endSeconds + 0.06))) {
        selectDictationCue(dictationCueAt(list, dictationRowsRef.current, t));
      } else if (!action && !discontinuity && playingRef.current && !dictationStopped.current
        && dictationCueEnded(selected, offsetRef.current, seconds)) {
        dictationStopped.current = true;
        controlsRef.current?.pause();
      }
    }
    const autoPause = curSettings.viewMode !== "listening"
      && (curSettings.viewMode !== "watch" || curSettings.autoPause === "each");
    const playback = action === "resume" ? "resume" : action === "ended" || playingRef.current;
    const sample = sampleCue(list, t, playback, autoPause, curSettings.rate, discontinuity);
    const { index: idx, pause } = sample;
    if (discontinuity) clearShadow();
    const cue = idx >= 0 ? list[idx] : undefined;
    // Keep the last started index for keyboard navigation across silent gaps.
    const nextRows = visibleCueRows(list, t, sample);

    if (idx !== activeIdxRef.current) {
      activeIdxRef.current = idx;
      setActiveIdx(idx);
    }
    const prior = visibleRowsRef.current;
    if (prior.length !== nextRows.length || nextRows.some((index, i) => prior[i] !== index)) {
      visibleRowsRef.current = nextRows;
      setVisibleRows(nextRows);
    }

    /* Tự dừng cuối câu cho chế độ Đọc / Nói theo / Tự dừng */
    if (pause && cue) {
      if (!action) controlsRef.current?.pause();
      if (curSettings.viewMode === "shadow") {
        const wait = Math.max(1.5, ((cue.endSeconds - cue.seconds) * 1.3) / (curSettings.rate || 1) + 0.5);
        const until = Date.now() + wait * 1000;
        const step = () => {
          const left = (until - Date.now()) / 1000;
          if (left <= 0) {
            shadowTimer.current = null;
            setShadowProgress(null);
            setHint("");
            sync(timeRef.current, false, "resume");
            return;
          }
          setShadowProgress(Math.max(0, Math.min(1, left / wait)));
          setHint(`Nhại lại câu này… ${left.toFixed(1)}s (Space: tiếp ngay, R: nghe lại)`);
          shadowTimer.current = window.setTimeout(step, 100);
        };
        step();
      } else if (curSettings.viewMode === "read") {
        setHint("Nhấn Space hoặc → để đọc tiếp");
      } else {
        setHint("Đã tự dừng cuối câu – nhấn Space để tiếp tục");
      }
    } else if (action === "resume") {
      controlsRef.current?.play();
    }
  }, [sampleCue, clearShadow, selectDictationCue]);

  const play = useCallback(() => {
    clearShadow();
    syncCueAtTime(timeRef.current, false, "resume");
  }, [clearShadow, syncCueAtTime]);

  /* Cập nhật lại câu đang khớp khi transcript tải xong hoặc người dùng chỉnh offset */
  useEffect(() => {
    syncCueAtTime(timeRef.current, true);
  }, [transcript, offset, S.autoPause, S.viewMode, syncCueAtTime]);

  useEffect(() => {
    if (playing && !shadowTimer.current) setHint("");
  }, [playing]);
  useEffect(() => () => clearShadow(), [clearShadow]);

  const handlePlayerReady = useCallback((controls: PlayerControls, duration: number) => {
    controlsRef.current = controls;
    setPlayerReady(true);
    if (duration) setPlayerDuration(duration);
    applyResume(controls);
  }, [applyResume]);

  const handlePlayingChange = useCallback((next: boolean) => {
    if (next) {
      resumeClosed.current = true;
      // Native player Play at a practice stop should replay the chosen cue,
      // just like the panel, rather than leaking audio from the following one.
      if (settingsRef.current.viewMode === "listening" && dictationStopped.current) {
        dictationStopped.current = false;
        const selected = transcriptRef.current[dictationIndexRef.current];
        if (selected) controlsRef.current?.seek(dictationCueStart(selected, offsetRef.current));
      }
    }
    playingRef.current = next;
    setPlaying(next);
  }, []);

  const handlePlayerTime = useCallback((seconds: number, discontinuity = false, action?: "ended") => {
    // Initial metadata seeks can report the starting position while paused.
    // Only actual movement should disqualify a still-pending resume.
    if (Math.abs(seconds - initialStartSeconds) > (discontinuity ? 0.01 : 1)) resumeClosed.current = true;
    if (discontinuity) follower.current?.resume();
    syncCueAtTime(seconds, discontinuity, action);
  }, [initialStartSeconds, syncCueAtTime]);

  const seekToCue = useCallback(
    (index: number) => {
      resumeClosed.current = true;
      clearShadow();
      const controls = controlsRef.current;
      const list = transcriptRef.current;
      if (!controls || index >= list.length) return;
      const seconds = index < 0 ? 0 : Math.max(0, list[index].seconds - offsetRef.current + 0.01);
      follower.current?.resume();
      controls.seek(seconds);
      syncCueAtTime(seconds, true);
      controls.play();
    },
    [clearShadow, syncCueAtTime],
  );

  const playDictationCue = useCallback((index: number, restart = true) => {
    const controls = controlsRef.current;
    const item = transcriptRef.current[index];
    if (!controls || !item || !dictationRowsRef.current.includes(index)) return;
    resumeClosed.current = true;
    const t = timeRef.current + offsetRef.current;
    selectDictationCue(index);
    if (restart || t < item.seconds || t >= item.endSeconds) controls.seek(dictationCueStart(item, offsetRef.current));
    controls.play();
  }, [selectDictationCue]);

  const advanceDictation = useCallback((direction: -1 | 1) => {
    const rows = dictationRowsRef.current;
    const position = rows.indexOf(dictationIndexRef.current);
    const index = rows[position + direction];
    if (index !== undefined) playDictationCue(index);
  }, [playDictationCue]);

  const toggleDictation = useCallback(() => {
    if (playingRef.current) controlsRef.current?.pause();
    else playDictationCue(dictationIndexRef.current, false);
  }, [playDictationCue]);

  const saveCue = useCallback((item: TranscriptItem) => toggleCue(ep.id, item), [ep.id, toggleCue]);
  const askCue = useCallback(
    (item: TranscriptItem) => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      openPuku({
        context: { episodeId: ep.id, cueId: item.id },
        label: item.jpPlain,
        question: "Giải thích câu phụ đề này giúp mình.",
      });
    },
    [ep.id, openPuku],
  );

  /* ---- Lưu vị trí xem: gộp các lần tự dừng ngắn, ghi ngay khi rời màn hình ---- */
  const writer = useMemo(() => account
    ? createCheckpointWriter((ms) => persistPosition(ep.id, ms))
    : null, [account, ep.id, persistPosition]);
  const started = useRef(false);
  useEffect(() => {
    if (!writer) return;
    if (playing) {
      started.current = true;
      return;
    }
    // A paused mount (including Strict Mode) is not evidence of playback.
    if (!started.current) return;
    const id = window.setTimeout(() => void writer.save(timeRef.current), 1_200);
    return () => window.clearTimeout(id);
  }, [playing, writer]);
  useEffect(() => {
    if (!writer) return;
    const flush = () => started.current ? writer.save(timeRef.current) : undefined;
    // Keep the cadence across short shadow/replay pauses.
    const id = window.setInterval(() => {
      if (playingRef.current) void flush();
    }, 15_000);
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("pagehide", flush);
      if (!started.current) return;
      void Promise.resolve(flush()).then(() => {
        if (writer.hasSaved()) refreshCheckpoints();
      });
    };
  }, [writer, refreshCheckpoints]);

  /* ---- Tra từ: hộp nổi cạnh từ ---- */
  const [popup, setPopup] = useState<Popup>(null);
  const cache = useRef(new Map<string, ApiDictionary>());
  const hoverTimer = useRef<number | null>(null);
  const hideTimer = useRef<number | null>(null);
  const lookupAbort = useRef<AbortController | null>(null);
  const activeLookupRef = useRef<string | null>(null);

  const openLookup = useCallback(
    (key: string, term: string, rect: DOMRect, surface?: string, cue?: TranscriptItem) => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
      if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
      const cacheKey = `${term}|${surface ?? ""}`;
      const requestKey = `${key}|${cacheKey}`;
      // Nếu vừa rê chuột rồi bấm nhanh đúng từ đang tra, giữ nguyên request đang chạy thay vì hủy rồi gọi lại.
      if (activeLookupRef.current === requestKey && lookupAbort.current && !lookupAbort.current.signal.aborted) {
        setPopup((p) => (p && p.key === key ? { ...p, rect } : { kind: "word", key, term, surface, cue, rect }));
        return;
      }
      lookupAbort.current?.abort();
      activeLookupRef.current = null;
      const cached = cache.current.get(cacheKey);
      setPopup({ kind: "word", key, term, surface, cue, rect, data: cached });
      if (cached) return;
      const controller = new AbortController();
      lookupAbort.current = controller;
      activeLookupRef.current = requestKey;
      endpoints
        .dictionary(term, surface, controller.signal)
        .then((data) => {
          if (activeLookupRef.current === requestKey) activeLookupRef.current = null;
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
          if (activeLookupRef.current === requestKey) activeLookupRef.current = null;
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
    activeLookupRef.current = null;
    setPopup(null);
  }, []);
  const lookupWord = useCallback(
    (dictId: string, el: HTMLElement) => {
      const cue = cueById.get(dictId.split(":")[0]);
      const word = cue?.words?.[dictId];
      if (cue && word) openLookup(dictId, word.lemma, el.getBoundingClientRect(), word.surface, cue);
    },
    [cueById, openLookup],
  );
  const handlers = useMemo<WordHandlers>(
    () => ({
      onWordClick: (dictId, el) => {
        if (playingRef.current) controlsRef.current?.pause();
        lookupWord(dictId, el);
      },
      onWordHover: (dictId, el) => {
        if (!settingsRef.current.hoverLookup || isMobile) return;
        if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
        if (hideTimer.current) window.clearTimeout(hideTimer.current);
        hoverTimer.current = window.setTimeout(() => lookupWord(dictId, el), 220);
      },
      onWordLeave: () => {
        if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
        if (!settingsRef.current.hoverLookup || isMobile) return;
        hideTimer.current = window.setTimeout(() => setPopup(null), 280);
      },
    }),
    [isMobile, lookupWord],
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

  // Show all simultaneous lines without losing a single focus target for
  // keyboard navigation, the analysis tab, and screen readers.
  const visibleIdx = visibleRows.at(-1) ?? -1;
  const shown = transcript[visibleIdx];
  const concurrent = useMemo(() => visibleRows.length > 1
    ? new Set(visibleRows.slice(0, -1)) : undefined, [visibleRows]);

  const listRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const follower = useRef<ReturnType<typeof followTranscript> | null>(null);
  const dialogOpen = !listening && S.panel && tab === "dialog" && !detail.loading && transcript.length > 0;
  // Keep a gap anchor only for reopening the panel, not for continuous scrolling.
  const followId = shown?.id ?? transcript[activeIdx]?.id;
  useLayoutEffect(() => {
    if (!dialogOpen || !listRef.current || !rowsRef.current) return;
    const controller = followTranscript(listRef.current, rowsRef.current);
    follower.current = controller;
    return () => {
      controller.dispose();
      follower.current = null;
    };
  }, [dialogOpen]);

  useLayoutEffect(() => {
    if (!dialogOpen) return;
    const row = followId ? rowsRef.current?.querySelector<HTMLElement>(`[data-cue="${CSS.escape(followId)}"]`) : null;
    follower.current?.show(shown ? row ?? undefined : undefined, playing, row ?? undefined);
  }, [dialogOpen, followId, playing, shown]);

  /* ---- Toàn màn hình ---- */
  const mainRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    // Listening keeps the exercise beside the video, so the whole grid goes fullscreen.
    else void (settingsRef.current.viewMode === "listening" ? gridRef : mainRef).current?.requestFullscreen?.().catch(() => undefined);
  }, []);

  /* ---- Phím tắt ---- */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const el = event.target as HTMLElement | null;
      if (event.defaultPrevented || event.isComposing || el?.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])")
        || (event.key === " " && el?.closest("button, a[href]"))
        || event.ctrlKey || event.metaKey || event.altKey) return;
      const k = event.key;
      if (settingsRef.current.viewMode === "listening") {
        if (k === " " || k === "ArrowLeft" || k === "ArrowRight" || k.toLowerCase() === "r") {
          event.preventDefault();
          if (k === " ") toggleDictation();
          else if (k === "ArrowLeft") advanceDictation(-1);
          else if (k === "ArrowRight") advanceDictation(1);
          else playDictationCue(dictationIndexRef.current);
          return;
        }
      }
      if (k === " ") {
        event.preventDefault();
        if (shadowTimer.current || !playingRef.current) play();
        else controlsRef.current?.pause();
      } else if (k === "ArrowRight") {
        const list = transcriptRef.current;
        if (!list.length) return;
        event.preventDefault();
        seekToCue(Math.min(list.length - 1, activeIdxRef.current + 1));
      } else if (k === "ArrowLeft") {
        const list = transcriptRef.current;
        if (!list.length) return;
        event.preventDefault();
        const cur = activeIdxRef.current >= 0 ? list[activeIdxRef.current] : undefined;
        const back = cur && timeRef.current + offsetRef.current - cur.seconds > 1 ? activeIdxRef.current : activeIdxRef.current - 1;
        seekToCue(Math.max(0, back));
      } else if (k === "r" || k === "R") {
        if (activeIdxRef.current >= 0) seekToCue(activeIdxRef.current);
      } else if (k === "[" || k === "]") {
        const i = RATES.indexOf(settingsRef.current.rate) + (k === "]" ? 1 : -1);
        if (i >= 0 && i < RATES.length) setSetting("rate", RATES[i]);
      } else if (k === "t" || k === "T") setSetting("viOn", !settingsRef.current.viOn);
      else if (k === "f" || k === "F") setSetting("furigana", !settingsRef.current.furigana);
      else if (k === "p" || k === "P") setSetting("panel", !settingsRef.current.panel);
      else if (k === "Escape") {
        closePopup();
        setMenu(null);
        setModal(null);
        setSyncOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advanceDictation, closePopup, play, playDictationCue, seekToCue, setSetting, toggleDictation]);

  const title = detail.data?.title ?? ep.title;
  const level = detail.data?.level ?? ep.level;
  const channelName = detail.data?.channelName;
  const credit = [channelName, seriesTitle, level].filter(Boolean).join(" · ");

  const episodes = useMemo(
    () =>
      siblings.data?.episodes.filter((item) => !item.videoStatus || item.videoStatus === "VIDEO_PLAYABLE") ?? [],
    [siblings.data],
  );

  // Keep measuring the original overlay even while a long cue is displayed below
  // the player. Returning to a shorter cue must restore the saved display mode.
  const overlayRef = useRef<HTMLDivElement>(null);
  const [overlayTooTall, setOverlayTooTall] = useState(false);
  const overlayActive = !listening && !detail.error && S.subMode === "overlay" && !!shown;
  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    const player = overlay?.parentElement;
    if (!overlay || !player) return;
    const measure = () => setOverlayTooTall(overlay.offsetTop < 0);
    const observer = new ResizeObserver(measure);
    observer.observe(player);
    observer.observe(overlay);
    measure();
    return () => observer.disconnect();
  }, [overlayActive]);
  const showSubtitleBox = !listening && (S.subMode === "box" || (overlayActive && overlayTooTall));

  if (detail.error) {
    return (
      <div className="tv p-6 max-w-[1280px] mx-auto flex flex-col gap-4">
        <GlassButton
          material="clear"
          size="md"
          icon={<ArrowLeft />}
          iconPosition="start"
          onClick={() => state.navigate("Library")}
          className="self-start text-fg"
        >
          Kho nội dung
        </GlassButton>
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
    ? { level: "err", short: "Lỗi video", text: playerError }
    : !playerReady
      ? { level: "wait", short: "Đang tải", text: "Video đang sẵn sàng – chờ khớp với bảng phụ đề" }
      : metaDuration && playerDuration && Math.abs(playerDuration - metaDuration) > 2
        ? { level: "warn", short: "Có thể lệch", text: `Thời lượng video (${formatTime(playerDuration)}) khác dữ liệu tập (${formatTime(metaDuration)}) – phụ đề có thể lệch` }
        : playerDuration && lastEnd > playerDuration + 2
          ? { level: "warn", short: "Có thể lệch", text: "Phụ đề dài hơn video – có thể sai tập" }
          : { level: "ok", short: "Đã khớp", text: "Phụ đề đang khớp với video" };
  const syncColor = SYNC_COLORS[sync.level as keyof typeof SYNC_COLORS];

  const rootClass = [
    "tv max-w-[1440px] mx-auto w-full flex flex-col gap-4",
    isMobile ? "p-4 pb-24" : "p-6",
    !S.furigana && "hide-furi",
    !S.viOn && "hide-vi",
    !S.jaOn && "hide-ja",
  ]
    .filter(Boolean)
    .join(" ");

  const rootStyle = {
    "--tv-ja-scale": S.jaSize / 100,
    "--tv-vi-scale": S.viSize / 100,
    "--tv-weight": S.weight,
    "--tv-bg-opacity": S.bgOpacity / 100,
  } as React.CSSProperties;

  const lineFor = (item: TranscriptItem) => (
    <div key={item.id} className="tv-line">
      <div className="ja">
        <CueText item={item} color={speakerColor[item.id]} handlers={handlers} highlight={popup?.key} />
      </div>
      {item.vi && <div className="vi">{item.vi}</div>}
    </div>
  );

  const subtitle = shown ? (
    visibleRows.map(index => transcript[index] && lineFor(transcript[index]))
  ) : activeIdx < 0 ? (
    <div className="tv-line tv-credit">
      <div className="ja">{title}</div>
      {credit && <div className="vi">{credit}</div>}
    </div>
  ) : (
    <div className="tv-line">
      <div className="vi">&nbsp;</div>
    </div>
  );

  const dictationItem = transcript[dictationIndex];
  const dictationPosition = dictationRows.indexOf(dictationIndex);
  const changeRate = () => setSetting("rate", RATES[(RATES.indexOf(S.rate) + 1) % RATES.length]);
  const pickMode = (mode: ViewMode) => {
    if (mode !== S.viewMode && (listening || mode === "listening")) {
      clearShadow();
      controlsRef.current?.pause();
      closePopup();
      setSyncOpen(false);
      if (mode === "listening") selectDictationCue(dictationCueAt(transcript, dictationRows, timeRef.current + offsetRef.current));
    }
    setSetting("viewMode", mode);
    setMenu(null);
  };
  const episodeCount = seriesSlug ? episodes.length || 1 : 1;
  const analysis = shown ?? (activeIdx < 0 ? transcript[0] : undefined);

  return (
    <div className={rootClass} style={rootStyle}>
      {/* ---- Thanh tiêu đề màn Xem tập rõ ràng, không rối ---- */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-wrap">
          <GlassButton
            material="clear"
            size="md"
            icon={<ArrowLeft />}
            iconPosition="start"
            onClick={() => state.navigate("Library")}
            className="text-fg shrink-0"
          >
            Kho nội dung
          </GlassButton>
          <div className="min-w-0 flex flex-col gap-0.5">
            <h1 className="md-headline-small md-em text-ink truncate">{title}</h1>
            <div className="flex items-center gap-2 flex-wrap text-sm text-muted">
              {seriesTitle && <span className="font-semibold text-fg">{seriesTitle}</span>}
              {level && <Badge tone="brand">{level}</Badge>}
              {channelName && <span>· {channelName}</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <GlassButton
            material="clear"
            size="md"
            className="tv-info text-fg"
            title={sync.text}
            aria-label="Trạng thái đồng bộ phụ đề"
            aria-expanded={syncOpen}
            onClick={(e) => {
              e.stopPropagation();
              setSyncTime(timeRef.current);
              setSyncOpen((v) => !v);
            }}
          >
            <span className="dot" style={{ background: syncColor }} />
            <span>{sync.short}</span>
          </GlassButton>
          {!listening && <GlassButton
            material={S.panel ? "tinted" : "clear"}
            size="md"
            title="Bật/tắt bảng transcript (P)"
            aria-label="Bật/tắt bảng transcript"
            aria-pressed={S.panel}
            onClick={() => setSetting("panel", !S.panel)}
            icon={<TvIcons.Panel />}
            iconPosition="start"
            className={S.panel ? "bg-tonal text-on-tonal" : "text-fg"}
          >
            {isMobile ? "" : S.panel ? "Ẩn bảng" : "Hiện bảng"}
          </GlassButton>}
        </div>
      </header>

      <div ref={gridRef} className={`tv-grid${listening ? " listening" : S.panel ? "" : " panel-off"}`}>
        {/* ---- Cột trái: Video + Khung phụ đề + Thanh điều khiển gọn ---- */}
        <section className="tv-main" ref={mainRef}>
          <div className="tv-player">
            {youtubeId ? (
              <YouTubePlayer
                videoId={youtubeId}
                startSeconds={initialStartSeconds}
                segmentStart={segmentStart}
                segmentEnd={segmentEnd}
                nativeControls
                onReady={handlePlayerReady}
                onDuration={setPlayerDuration}
                onTime={handlePlayerTime}
                onPlayingChange={handlePlayingChange}
                onError={setPlayerError}
              />
            ) : detail.data && externalMedia && licensedPlayable ? (
              <LicensedMediaPlayer
                url={externalMedia.url}
                startSeconds={initialStartSeconds}
                segmentStart={detail.data.startSeconds}
                segmentEnd={detail.data.endSeconds}
                onReady={handlePlayerReady}
                onTime={handlePlayerTime}
                onPlayingChange={handlePlayingChange}
                onError={setPlayerError}
              />
            ) : detail.data && !detail.data.youtubeId ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-white">
                <p className="text-base font-medium">Chế độ đọc phụ đề. Không có đồng bộ video tự động.</p>
                {detail.data.youtubeUrl && (
                  <a href={detail.data.youtubeUrl} target="_blank" rel="noreferrer" className="underline text-sky-300">
                    Mở video trên YouTube
                  </a>
                )}
                {externalMedia && (
                  <>
                    <a className="underline text-sky-300" href={externalTime(0)} target="_blank" rel="noreferrer">
                      Mở video nguồn
                    </a>
                    <p className="max-w-lg text-xs text-slate-300">
                      {externalMedia.attribution}{" "}
                      <a className="underline" href={externalMedia.licenseUrl}>
                        Giấy phép Creative Commons
                      </a>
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
                {detail.data?.youtubeUrl && (
                  <>
                    {" "}
                    <a href={detail.data.youtubeUrl} target="_blank" rel="noreferrer" className="underline">
                      Mở trên YouTube
                    </a>
                  </>
                )}
              </p>
            )}
            {overlayActive && shown && (
              <div ref={overlayRef} className="tv-overlay" style={{ visibility: overlayTooTall ? "hidden" : undefined }}>
                {subtitle}
              </div>
            )}
          </div>

          {externalMedia && licensedPlayable && (
            <p className="px-1 text-xs text-muted">
              {externalMedia.attribution}{" "}
              <a className="underline text-focus" href={externalMedia.licenseUrl}>
                Giấy phép Creative Commons
              </a>
            </p>
          )}
          {detail.data && detail.data.subtitleStatus && detail.data.subtitleStatus !== "SUBTITLE_READY" && transcript.length === 0 && (
            <p className="px-1 text-sm font-medium text-muted">
              {detail.data.subtitleStatus === "SUBTITLE_PENDING"
                ? "Đang chuẩn bị phụ đề học tập."
                : "Chưa có phụ đề học tập."}
            </p>
          )}

          {(!listening && (showSubtitleBox || hint)) && (
            <div className="tv-subbox">
              {detail.loading ? (
                <Skeleton className="h-16 w-2/3" />
              ) : transcript.length ? (
                showSubtitleBox && subtitle
              ) : (
                <p className="text-base text-muted">Tập này chưa có phụ đề.</p>
              )}
              {hint && (
                <div className="tv-hint">
                  {shadowProgress !== null && (
                    <svg className="tv-shadow-ring" viewBox="0 0 24 24" aria-hidden="true">
                      <circle className="track" cx="12" cy="12" r="9.5" />
                      <circle
                        className="fill"
                        cx="12"
                        cy="12"
                        r="9.5"
                        strokeDasharray={59.69}
                        strokeDashoffset={59.69 * (1 - shadowProgress)}
                      />
                    </svg>
                  )}
                  <span>{hint}</span>
                  <button type="button" className="shrink-0 underline py-2" onClick={play}>Tiếp tục</button>
                </div>
              )}
            </div>
          )}

          <div className="tv-toolbar">
            <div className="tv-dd">
              <GlassButton
                material="clear"
                size="sm"
                title={`Chế độ: ${MODE_LABEL[S.viewMode]}`}
                aria-label={`Chế độ xem: ${MODE_LABEL[S.viewMode]}`}
                aria-expanded={menu === "mode"}
                onClick={() => setMenu(menu === "mode" ? null : "mode")}
                icon={<TvIcons.Mode />}
                iconPosition="start"
                className="text-fg"
              >
                <span>{MODE_LABEL[S.viewMode]}</span>
                <span className="caret">▾</span>
              </GlassButton>
              {menu === "mode" && (
                <div className="tv-menu" role="menu">
                  {(
                    [
                      ["watch", "Xem", "Phát liên tục, transcript chạy theo"],
                      ["read", "Đọc", "Dừng sau mỗi câu, Space để đọc tiếp"],
                      ["shadow", "Nói theo", "Dừng sau mỗi câu để bạn nhại lại, rồi tự phát tiếp"],
                      ["listening", "Luyện nghe", "Nghe, chép lại và đối chiếu với câu gốc"],
                    ] as const
                  ).map(([value, label, desc]) => (
                    <button
                      key={value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={S.viewMode === value}
                      className={S.viewMode === value ? "sel" : ""}
                      onClick={() => pickMode(value)}
                    >
                      {label}
                      <small>{desc}</small>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!listening && <div className="tv-dd">
              <GlassButton
                material="clear"
                size="sm"
                title="Kiểu hiển thị phụ đề"
                aria-label="Kiểu hiển thị phụ đề"
                aria-expanded={menu === "sub"}
                onClick={() => setMenu(menu === "sub" ? null : "sub")}
                icon={<TvIcons.Sub />}
                iconPosition="start"
                className="text-fg"
              >
                <span>{SUB_LABEL[S.subMode]}</span>
                <span className="caret">▾</span>
              </GlassButton>
              {menu === "sub" && (
                <div className="tv-menu" role="menu">
                  {(
                    [
                      ["box", "Khung riêng dưới video"],
                      ["overlay", "Nổi trên video"],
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
            </div>}

            {!listening && <GlassButton
              material="clear"
              size="sm"
              title="Tốc độ phát ([ và ])"
              onClick={changeRate}
              className="text-fg font-mono"
            >
              {S.rate}x
            </GlassButton>}

            <span className="spacer" />

            <GlassButtonGroup
              aria-label="Công cụ màn xem"
              size="sm"
              material="clear"
              className="text-fg"
            >
              <GlassButtonGroupItem reveal="Sổ tay" aria-label="Mở Sổ tay" onClick={() => state.navigate("Notebook")}>
                <TvIcons.Book />
              </GlassButtonGroupItem>
              <GlassButtonGroupItem reveal="Cài đặt" aria-label="Cài đặt" onClick={() => setModal("settings")}>
                <TvIcons.Gear />
              </GlassButtonGroupItem>
              <GlassButtonGroupItem reveal="Phím tắt" aria-label="Trợ giúp & phím tắt" onClick={() => setModal("help")}>
                <TvIcons.Help />
              </GlassButtonGroupItem>
              <GlassButtonGroupSeparator />
              <GlassButtonGroupItem reveal="Toàn màn hình" aria-label="Toàn màn hình" onClick={toggleFullscreen}>
                <TvIcons.Full />
              </GlassButtonGroupItem>
            </GlassButtonGroup>
          </div>
        </section>

        {/* ---- Cột phải khi luyện nghe: bài nghe nằm cạnh video để luôn nhìn thấy video ---- */}
        {listening && <aside className="tv-dictation-side">
          {(
            dictationItem && dictationPosition >= 0 && hasPlayablePlayer && !playerError ? (
              <ListeningDictation
                key={`${ep.id}:${dictationItem.id}:${dictationIndex}:${dictationDifficulty}`}
                cueId={dictationItem.id}
                original={dictationItem.jpPlain}
                ruby={dictationItem.segments}
                number={dictationPosition + 1}
                total={dictationRows.length}
                difficulty={dictationDifficulty}
                onDifficulty={setDictationDifficulty}
                playable={playerReady}
                playing={playing}
                rate={S.rate}
                onRate={changeRate}
                onPrevious={dictationPosition > 0 ? () => advanceDictation(-1) : undefined}
                onReplay={() => playDictationCue(dictationIndex)}
                onPlayPause={toggleDictation}
                onNext={dictationPosition + 1 < dictationRows.length ? () => advanceDictation(1) : undefined}
                onSettings={() => setModal("settings")}
                onHelp={() => setModal("help")}
              />
            ) : (
              <p className="tv-subbox" role="status">{detail.loading ? "Đang tải bài luyện nghe…" : "Tập này cần video phát được và phụ đề hội thoại để luyện nghe."}</p>
            )
          )}
        </aside>}

        {/* ---- Cột phải: Bảng Hội thoại / Phân tích / Danh sách tập ---- */}
        {!listening && <aside className="tv-side">
          <div className="tv-tabs">
            <GlassTabs
              aria-label="Bảng phụ đề và phân tích"
              size="md"
              value={tab}
              onValueChange={setTab}
              highlightClassName="bg-tonal text-on-tonal"
              className="flex-1 justify-between"
              options={[
                { value: "dialog", label: "Hội thoại" },
                { value: "analysis", label: "Phân tích" },
                { value: "episodes", label: `Tập (${episodeCount})` },
              ]}
            />
          </div>

          {tab === "dialog" && (
            <div className="tv-body tv-dialog" ref={listRef}>
              {detail.loading ? (
                <>
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-20 w-full" />
                </>
              ) : transcript.length ? (
                <div ref={rowsRef} className="tv-cue-list">
                  <TranscriptCues
                    transcript={transcript}
                    episodeId={ep.id}
                    activeIndex={visibleIdx}
                    concurrent={concurrent}
                    playing={playing}
                    savedKeys={state.savedKeys}
                    speakerColor={speakerColor}
                    handlers={handlers}
                    highlight={popup?.key}
                    onSeek={hasPlayablePlayer ? seekToCue : undefined}
                    externalTime={hasPlayablePlayer ? undefined : externalTime}
                    onSave={saveCue}
                    onAsk={askCue}
                  />
                </div>
              ) : (
                <div className="tv-empty">Tập này chưa có phụ đề hội thoại.</div>
              )}
            </div>
          )}

          {tab === "analysis" && (
            <div className="tv-body">
              {analysis ? (
                <AnalysisPanel
                  item={analysis}
                  index={Math.max(0, visibleIdx)}
                  total={transcript.length}
                  color={speakerColor[analysis.id]}
                  handlers={handlers}
                  highlight={popup?.key}
                  sub={anaSub}
                  setSub={setAnaSub}
                  onLookup={(key, term, el, surface) =>
                    openLookup(key, term, el.getBoundingClientRect(), surface, analysis)
                  }
                />
              ) : (
                <div className="tv-empty">Phát video hoặc bấm một câu để xem phân tích từ vựng & kanji.</div>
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
                <>
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                </>
              ) : (
                <>
                  {seriesTitle && <div className="text-sm font-bold text-ink px-1 pb-1">{seriesTitle}</div>}
                  {episodes.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`tv-ep${item.id === ep.id ? " current" : ""}`}
                      aria-current={item.id === ep.id || undefined}
                      onMouseEnter={() => {
                        if (item.id !== ep.id) endpoints.prefetchEpisode(item.id);
                      }}
                      onClick={() => item.id !== ep.id && state.openEpisode(toEpisode(item), { startAt: 0 })}
                    >
                      <span className="tv-ep-num">{item.episodeNumber ?? "–"}</span>
                      <span className="min-w-0 flex-1">
                        <div className="truncate font-semibold">{item.title}</div>
                        <div className="text-xs text-muted">
                          {[item.level, item.durationMs ? formatTime(item.durationMs / 1000) : ""]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </span>
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </aside>}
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
            if (S.hoverLookup && !isMobile) hideTimer.current = window.setTimeout(() => setPopup(null), 280);
          }}
          onRetry={() => openLookup(popup.key, popup.term, popup.rect, popup.surface, popup.cue)}
        />
      )}

      {syncOpen && (
        <SyncPopup
          color={syncColor}
          text={sync.text}
          time={syncTime}
          index={visibleIdx}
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
        {item.vi && <div className="tr text-sm text-muted mt-1">{item.vi}</div>}
      </div>
      <div>
        <GlassTabs
          aria-label="Phân tích câu"
          size="sm"
          value={sub}
          onValueChange={setSub}
          highlightClassName="bg-tonal text-on-tonal"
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
            <p className="whitespace-pre-line text-sm mt-1.5 leading-relaxed">{item.grammarNote}</p>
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
    const position = () => {
      const { rect } = popup;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const left = Math.max(8, Math.min(rect.left + rect.width / 2 - w / 2, window.innerWidth - w - 8));
      const below = rect.bottom + 6;
      const preferred = below + h + 8 > window.innerHeight ? rect.top - h - 6 : below;
      const top = Math.max(8, Math.min(preferred, window.innerHeight - h - 8));
      setPos({ left, top });
    };
    const observer = new ResizeObserver(position);
    observer.observe(el);
    window.addEventListener("resize", position);
    position();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
    };
  }, [popup]);

  const first = popup.data ? popup.data.entries[0] ?? popup.data.kanji[0] : undefined;
  const extra = popup.data ? Math.max(0, popup.data.entries.length - 1) : 0;
  const isSaved = first ? saved(first.id) : false;
  const node = (
    <div
      ref={ref}
      data-glass-skip=""
      className="tv-pop kotoba-pop-enter"
      style={pos}
      role="dialog"
      aria-label="Nghĩa của từ"
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      <div className="surface">{popup.surface ?? popup.term}</div>
      {popup.error ? (
        <div className="meaning flex items-center gap-2">
          <span>{errorMessage(popup.error)}</span>
          <GlassButton material="clear" size="sm" className="text-fg" onClick={onRetry}>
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
              Dạng từ điển: <b className="text-fg">{popup.term}</b>
            </div>
          )}
          <div className="meaning">{glossText(first)}</div>
          <div className="row">
            {first.partsOfSpeech?.[0] && (
              <span className="tv-badge" title={first.partsOfSpeech[0]}>
                {first.partsOfSpeech[0].split(" (")[0]}
              </span>
            )}
            {first.jlptLevel && <span className="tv-jlpt">{first.jlptLevel}</span>}
            {extra > 0 && <span>+{extra} nghĩa khác</span>}
            <span className="flex-1" />
            <GlassButton
              material="tinted"
              size="sm"
              aria-pressed={isSaved}
              className={isSaved ? "bg-brand-tint text-on-brand-tint" : "bg-brand text-on-brand"}
              onClick={() => onSave(toWordEntry(first, { cue: popup.cue, episodeTitle, episodeId }))}
            >
              {isSaved ? "✓ Đã lưu" : "Lưu từ"}
            </GlassButton>
          </div>
        </>
      )}
      <button type="button" className="mt-3 text-sm font-semibold text-focus hover:underline" onClick={onAsk}>
        Giải thích từ này với Puku
      </button>
    </div>
  );
  return typeof document !== "undefined" ? createPortal(node, document.body) : node;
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
    <div data-glass-skip="" className="tv-pop tv-sync" role="dialog" aria-label="Trạng thái đồng bộ">
      <div className="state">
        <i style={{ background: color }} />
        {text}
      </div>
      <div className="text-muted text-sm">
        Thời gian: {formatTime(time)} · Câu: {index >= 0 ? `#${index + 1}` : "–"}/{total}
      </div>
      <div className="mt-3 mb-1.5 font-semibold text-fg">
        Chỉnh lệch phụ đề: {offset >= 0 ? "+" : ""}
        {offset.toFixed(1)}s
      </div>
      <GlassButtonGroup aria-label="Chỉnh lệch phụ đề" size="sm" material="clear" className="text-fg">
        {[-0.5, -0.1, 0.1, 0.5].map((d) => (
          <GlassButtonGroupItem key={d} onClick={() => onOffset(Math.round((offset + d) * 10) / 10)}>
            {d > 0 ? "+" : ""}
            {d}s
          </GlassButtonGroupItem>
        ))}
        <GlassButtonGroupSeparator />
        <GlassButtonGroupItem onClick={() => onOffset(0)}>Đặt lại</GlassButtonGroupItem>
      </GlassButtonGroup>
      <p className="text-muted text-xs mt-2">
        Phụ đề hiện sớm → bấm số âm; hiện trễ → bấm số dương.
      </p>
    </div>
  );
};

/* ------------------------------------------------------------------ Cài đặt & trợ giúp */
const ModalShell: React.FC<{ label: string; onClose: () => void; children: React.ReactNode }> = ({ label, onClose, children }) => (
  <div data-glass-skip="" className="tv-modal-back kotoba-animate-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
    <div className="tv-modal kotoba-animate-modal" role="dialog" aria-modal="true" aria-label={label}>
      {children}
    </div>
  </div>
);

const Switch: React.FC<{ checked: boolean; onChange: (value: boolean) => void; label: string }> = ({ checked, onChange }) => (
  <GlassSwitch checked={checked} onChange={onChange} label="" size="sm" color="#d41511" />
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
      highlightClassName="bg-tonal text-on-tonal"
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
      <span className="text-muted text-sm w-11 tabular-nums">
        {S[key]}
        {unit}
      </span>
    </span>
  );
  return (
    <ModalShell label="Cài đặt" onClose={onClose}>
      <div className="flex items-center gap-2">
        <h3>Cài đặt phụ đề & phát</h3>
        <span className="flex-1" />
        <GlassButton material="clear" size="sm" className="text-fg" onClick={reset}>
          Mặc định
        </GlassButton>
        <GlassButton material="tinted" size="sm" className="bg-brand text-on-brand" onClick={onClose}>
          Xong
        </GlassButton>
      </div>
      <p className="text-muted text-sm mt-1 mb-3">Tự lưu trên trình duyệt này.</p>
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
          <Seg<SubMode> value={S.subMode} options={[["box", "Khung"], ["overlay", "Nổi"], ["off", "Tắt"]]} onChange={(v) => set("subMode", v)} />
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
    <h3>Phím tắt & hướng dẫn</h3>
    <div className="tv-set">
      <h4>Phím tắt</h4>
      <div className="tv-row">
        <span><kbd>Space</kbd> Phát / dừng (tiếp tục sau khi tự dừng)</span>
      </div>
      <div className="tv-row">
        <span><kbd>←</kbd> / <kbd>→</kbd> Câu trước / câu sau</span>
      </div>
      <div className="tv-row">
        <span><kbd>R</kbd> Nghe lại câu hiện tại</span>
      </div>
      <div className="tv-row">
        <span><kbd>[</kbd> / <kbd>]</kbd> Giảm / tăng tốc độ</span>
      </div>
      <div className="tv-row">
        <span><kbd>T</kbd> Ẩn/hiện bản dịch · <kbd>F</kbd> Furigana · <kbd>P</kbd> Bảng transcript</span>
      </div>
    </div>
    <div className="tv-set">
      <h4>Chế độ học</h4>
      <p className="text-sm leading-relaxed">
        <b>Xem</b>: phát liên tục. <b>Đọc</b>: dừng sau mỗi câu để đọc kỹ. <b>Nói theo</b>: dừng sau mỗi câu, chờ bạn nhại lại rồi tự phát tiếp.
        {" "}<b>Luyện nghe</b>: phát từng câu, chép lại rồi bấm So sánh hoặc dùng Ctrl/⌘ + Enter trong ô nhập.
      </p>
      <p className="text-sm mt-2 leading-relaxed">
        Rê chuột hoặc chạm vào từ tiếng Nhật để tra nghĩa và lưu vào Sổ tay. Bấm ▶ ở mỗi câu để tua tới câu đó, bấm ♡ để lưu câu.
      </p>
    </div>
    <div className="text-right mt-4">
      <GlassButton material="tinted" size="md" className="bg-brand text-on-brand" onClick={onClose}>
        Đóng
      </GlassButton>
    </div>
  </ModalShell>
);
