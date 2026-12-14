import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassSelect, GlassTabs } from "@/components/liquid-glass";
import {
  ArrowLeft, ArrowRight, BarChart3, Check, CheckCircle2, ChevronRight, ClipboardCheck, Clock3, Headphones, History,
  ListChecks, Pause, Play, RotateCcw, Search, SlidersHorizontal, Target, Trophy,
} from "lucide-react";
import { Badge, Button, EmptyState, ProgressBar, Skeleton } from "../components/DesignSystem";
import { HankoStamp, JLPT_KANJI_META, JlptKanjiWatermark } from "../components/kotoba-visuals";
import { formatTime } from "../lib/mappers";
import {
  PAST_SECTIONS, PAST_SECTION_JP, PAST_TYPES, buildSessionIds, chunkAt, examHtml, examIds,
  filterPool, imagesOf, instrOf, passageOf, pastMinutes, scoreSession, tabKeyOf, tabsFor, tagLabel, typeMeta,
  type PastBank, type PastQuestion, type PastSection, type PastType, type RawExam, type StatusFilter,
} from "../lib/past-papers";
import {
  loadBank,
  loadExam,
  loadExamsForIds,
  loadLevelTags,
  loadLevels,
  peekLevelTags,
  peekLevels,
} from "../lib/past-bank";
import { canGrade, currentPaper, type NewPaper, pastActions, usePastStore, type PastSession as Session } from "../lib/past-papers-store";
import {
  BackButton, LevelBadge, Modal, PageHeading, Panel, SectionTitle, StatTile, formatDateTime, inputClass,
} from "./study-ui";

/*
 * Đề JLPT các năm (port từ HackKanji src/features/study/past-papers.tsx).
 * Nội dung đề có bản quyền nên KHÔNG nằm trong repo: tạo bằng scripts/jlpt/n2build.py vào apps/web/public/jlpt
 * (gitignore), hoặc đặt NEXT_PUBLIC_JLPT_BASE trỏ tới CDN riêng. Xem docs/guides/jlpt-past-papers.md.
 */

export type PastView = "past-session" | "past-custom" | "past-review";
type Go = (view: { kind: "library" } | { kind: PastView }) => void;

const typeLabel: Record<PastType, string> = {
  yomi: "Cách đọc kanji", hyouki: "Viết kanji", gokeisei: "Cấu tạo từ", bunmyaku: "Từ theo ngữ cảnh",
  iikae: "Từ đồng nghĩa", youhou: "Cách dùng từ", keishiki: "Chọn mẫu ngữ pháp", narabe: "Sắp xếp câu ★",
  bunshou: "Ngữ pháp đoạn văn", tanbun: "Đoạn ngắn", chuubun: "Đoạn vừa", choubun: "Đoạn dài (nội dung)", tougou: "So sánh A và B",
  shuchou: "Đoạn dài", jouhou: "Tìm thông tin", kadai: "Hiểu nhiệm vụ", point: "Nắm điểm chính",
  gaiyou: "Hiểu khái quát", hatsuwa: "Chọn câu nói hợp cảnh", sokuji: "Phản hồi nhanh", ltougou: "Nghe tổng hợp",
};
const missingTitle = "Chưa có dữ liệu đề thi";
const missingHint =
  "Nội dung đề không nằm trong mã nguồn. Chạy scripts/jlpt/n2build.py để tạo apps/web/public/jlpt (xem docs/guides/jlpt-past-papers.md), rồi tải lại trang.";
const partLabel = (p: PastSection | "all") => (p === "all" ? "Cả đề" : SECTION_META[p].vi);
const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");

const SECTION_META: Record<PastSection, { vi: string; dot: string; pill: string; tileHover: string }> = {
  goi: {
    vi: "Từ vựng",
    dot: "bg-sky-500",
    pill: "bg-sky-500/14 text-sky-800 border-sky-400/35 dark:bg-sky-400/18 dark:text-sky-200",
    tileHover: "hover:border-sky-400/55",
  },
  bun: {
    vi: "Ngữ pháp",
    dot: "bg-violet-500",
    pill: "bg-violet-500/14 text-violet-800 border-violet-400/35 dark:bg-violet-400/18 dark:text-violet-200",
    tileHover: "hover:border-violet-400/55",
  },
  dok: {
    vi: "Đọc hiểu",
    dot: "bg-emerald-500",
    pill: "bg-emerald-500/14 text-emerald-800 border-emerald-400/35 dark:bg-emerald-400/18 dark:text-emerald-200",
    tileHover: "hover:border-emerald-400/55",
  },
  cho: {
    vi: "Nghe hiểu",
    dot: "bg-amber-500",
    pill: "bg-amber-500/16 text-amber-800 border-amber-400/40 dark:bg-amber-400/18 dark:text-amber-200",
    tileHover: "hover:border-amber-400/55",
  },
};

const LEVEL_CARD_STYLE: Record<string, { selected: string; number: string; dot: string }> = {
  N5: {
    selected: "border-emerald-500/60 bg-emerald-500/14 dark:bg-emerald-400/16 ring-1 ring-emerald-400/40",
    number: "text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  N4: {
    selected: "border-sky-500/60 bg-sky-500/14 dark:bg-sky-400/16 ring-1 ring-sky-400/40",
    number: "text-sky-700 dark:text-sky-300",
    dot: "bg-sky-500",
  },
  N3: {
    selected: "border-amber-500/60 bg-amber-500/14 dark:bg-amber-400/16 ring-1 ring-amber-400/40",
    number: "text-amber-700 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  N2: {
    selected: "border-rose-500/60 bg-rose-500/14 dark:bg-rose-400/16 ring-1 ring-rose-400/40",
    number: "text-rose-700 dark:text-rose-300",
    dot: "bg-rose-500",
  },
  N1: {
    selected: "border-violet-500/60 bg-violet-500/14 dark:bg-violet-400/16 ring-1 ring-violet-400/40",
    number: "text-violet-700 dark:text-violet-300",
    dot: "bg-violet-500",
  },
};

/* ------------------------------------------------------------------ tải dữ liệu */

type BankState = { status: "loading" } | { status: "missing" } | { status: "ready"; bank: PastBank };
function usePastBank(level: string | undefined, attempt = 0): BankState {
  const [result, setResult] = useState<{ level: string; attempt: number; bank: PastBank | null }>();
  useEffect(() => {
    if (!level) return;
    let live = true;
    loadBank(level, attempt > 0).then((bank) => {
      if (live) setResult({ level, attempt, bank });
    });
    return () => { live = false; };
  }, [level, attempt]);
  if (!level) return { status: "missing" };
  if (result?.level !== level || result.attempt !== attempt) return { status: "loading" };
  return result.bank ? { status: "ready", bank: result.bank } : { status: "missing" };
}
type TagsState = { status: "loading" } | { status: "missing" } | { status: "ready"; tags: string[] };
function useLevelTags(level: string | undefined): TagsState {
  const [result, setResult] = useState<{ level: string; tags: string[] | null } | undefined>(() => {
    const cached = peekLevelTags(level);
    return level && cached ? { level, tags: cached } : undefined;
  });
  useEffect(() => {
    if (!level) return;
    const cached = peekLevelTags(level);
    if (cached) {
      setResult({ level, tags: cached });
      return;
    }
    let live = true;
    loadLevelTags(level).then((tags) => {
      if (live) setResult({ level, tags });
    });
    return () => { live = false; };
  }, [level]);
  if (!level) return { status: "missing" };
  if (result?.level !== level) return { status: "loading" };
  return result.tags?.length ? { status: "ready", tags: result.tags } : { status: "missing" };
}
function usePastSessionBank(level: string | undefined, ids: string[] | undefined, attempt = 0): BankState {
  const key = ids?.join(",") ?? "";
  const [result, setResult] = useState<{ level: string; key: string; attempt: number; bank: PastBank | null }>();
  useEffect(() => {
    if (!level || !ids?.length) return;
    let live = true;
    loadExamsForIds(level, ids, attempt > 0).then((bank) => {
      if (live) setResult({ level, key, attempt, bank });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, key, attempt]);
  if (!level || !ids?.length) return { status: "missing" };
  if (result?.level !== level || result.key !== key || result.attempt !== attempt) return { status: "loading" };
  return result.bank ? { status: "ready", bank: result.bank } : { status: "missing" };
}
function useLevels() {
  const [levels, setLevels] = useState<string[] | null>(() => peekLevels());
  useEffect(() => {
    let live = true;
    loadLevels().then((l) => {
      if (live) setLevels(l);
    });
    return () => {
      live = false;
    };
  }, []);
  return levels;
}

const Html: React.FC<{ html: string; className?: string }> = ({ html, className }) => (
  // Markup đề đã được n2build.py làm sạch: chỉ còn <u>, <p>, <br>, <b>.
  <span lang="ja" className={cx("font-jp", className)} dangerouslySetInnerHTML={{ __html: examHtml(html) }} />
);

const LevelPicker: React.FC<{ levels: string[]; value: string; onChange: (level: string) => void }> = ({
  levels,
  value,
  onChange,
}) => (
  <GlassTabs
    aria-label="Chọn cấp độ JLPT"
    size="sm"
    value={value}
    onValueChange={onChange}
    highlightClassName="bg-brand text-on-brand"
    options={levels.map((l) => ({ value: l, label: l }))}
  />
);

const Missing: React.FC = () => <EmptyState title={missingTitle} description={missingHint} />;

/** Mọi cấp độ JLPT, từ dễ đến khó. Cấp chưa có dữ liệu vẫn chọn được và hiện thông báo trống. */
const ALL_LEVELS = ["N5", "N4", "N3", "N2", "N1"];

/** Cấp độ đang chọn (lưu trong store) và các cấp có dữ liệu; mặc định N2 nếu có, không thì cấp đầu tiên có đề. */
function useLevel() {
  const levels = useLevels();
  const { level } = usePastStore();
  const fallback = levels?.length ? (levels.includes("N2") ? "N2" : levels[0]) : "N2";
  const shown = level ?? fallback;
  /** Cấp để tải dữ liệu: undefined khi danh sách chưa tải xong hoặc cấp chưa có đề. */
  const loadable = levels === null ? undefined : levels.includes(shown) ? shown : undefined;
  return { levels, shown, loadable, setLevel: pastActions.setLevel };
}

const LevelCardsPicker: React.FC<{
  levels: string[];
  available: string[] | null;
  value: string;
  onChange: (level: string) => void;
}> = ({ levels, available, value, onChange }) => (
  <div role="group" aria-label="Chọn cấp độ JLPT" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
    {levels.map((lv, idx) => {
      const selected = lv === value;
      const hasData = available === null ? null : available.includes(lv);
      const meta = JLPT_KANJI_META[lv];
      const tone = LEVEL_CARD_STYLE[lv] ?? LEVEL_CARD_STYLE.N2;
      return (
        <button
          key={lv}
          type="button"
          aria-pressed={selected}
          onClick={() => onChange(lv)}
          style={{ "--stagger-i": idx } as React.CSSProperties}
          className={cx(
            "kotoba-glass kotoba-glass-button kotoba-stagger-item relative overflow-hidden rounded-[20px] p-4 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus flex flex-col gap-1.5 transition-all",
            selected && tone.selected,
          )}
        >
          <JlptKanjiWatermark level={lv} />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="truncate text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted">
              JLPT{meta ? ` · ${meta.meaning}` : ""}
            </span>
          </div>
          <p className={cx("relative z-10 text-4xl font-bold tracking-tight", selected ? tone.number : "text-ink")}>
            {lv}
          </p>
          <div className="relative z-10 mt-0.5 flex items-center gap-1.5 text-xs">
            {hasData === null ? (
              <span className="text-muted">Đang kiểm tra…</span>
            ) : hasData ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-fg">
                <span className={cx("h-2 w-2 rounded-full", tone.dot)} />
                Có đề thi
              </span>
            ) : (
              <span className="text-muted">Sắp bổ sung</span>
            )}
          </div>
        </button>
      );
    })}
  </div>
);

/* ------------------------------------------------------------------ mục trong trang Luyện thi */

const INITIAL_YEARS = 3;

function PaperSwitchDialog({ current, next, cancel, replace }: {
  current: Session;
  next: NewPaper;
  cancel: () => void;
  replace: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    document.querySelector("aside .jlpt-resume")?.scrollIntoView({ block: "nearest" });
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      data-glass-skip=""
      aria-labelledby="jlpt-switch-title"
      aria-describedby="jlpt-switch-description"
      onCancel={cancel}
      onClick={(event) => { if (event.target === event.currentTarget) cancel(); }}
      className="jlpt-switch m-auto w-[min(28rem,92vw)] rounded-[24px] bg-transparent p-0 text-fg backdrop:bg-slate-950/40"
    >
      <div className="kotoba-glass-modal flex flex-col gap-4 rounded-[24px] p-5 sm:p-6">
        <h2 id="jlpt-switch-title" className="text-xl font-bold text-ink">Chuyển sang đề mới?</h2>
        <div className="jlpt-resume flex flex-col gap-1 rounded-2xl bg-brand-tint p-3 text-on-brand-tint">
          <span className="text-xs font-semibold">Đang thi dở · {Object.keys(current.answers).length}/{current.ids.length} câu</span>
          <strong className="font-jp text-sm">{current.title}</strong>
        </div>
        <p id="jlpt-switch-description" className="text-sm leading-relaxed">
          Nếu bắt đầu <strong>{next.title}</strong>, bạn sẽ mất bài đang làm và các đáp án chưa nộp.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button rendering="css" variant="secondary" onClick={cancel}>Giữ bài cũ</Button>
          <Button rendering="css" variant="destructive" onClick={replace}>Đổi đề</Button>
        </div>
      </div>
    </dialog>
  );
}

function usePaperStart(go: Go) {
  const [pending, setPending] = useState<{ current: Session; next: NewPaper } | null>(null);
  const [changed, setChanged] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const startPaper = async (next: NewPaper, confirmed?: Session) => {
    if (!mounted.current || !next.ids.length) return;
    const current = currentPaper();
    if (!confirmed && current && !current.graded) {
      if (current.resultKey && current.resultKey === next.resultKey) {
        go({ kind: "past-session" });
        return;
      }
      setPending({ current, next });
      return;
    }
    setPending(null);
    const started = await pastActions.start(next, { confirmed });
    if (!mounted.current) return;
    if (started) go({ kind: "past-session" });
    else setChanged(true);
  };
  const switchDialog = pending ? (
    <PaperSwitchDialog
      current={pending.current}
      next={pending.next}
      cancel={() => setPending(null)}
      replace={() => void startPaper(pending.next, pending.current)}
    />
  ) : changed ? (
    <Modal title="Bài thi đã thay đổi" description="Bài hiện tại vẫn được giữ. Hãy kiểm tra lại trước khi đổi đề." onClose={() => setChanged(false)} />
  ) : null;
  return { startPaper, switchDialog };
}

export const PastPapersSection: React.FC<{ go: Go }> = ({ go }) => {
  const { startPaper, switchDialog } = usePaperStart(go);
  const { levels, shown, loadable, setLevel } = useLevel();
  // Chỉ tải danh sách kỳ thi (index.json ~300B); nội dung từng đề chỉ tải khi người học bấm mở.
  const state = useLevelTags(loadable);
  const { progress, results, session } = usePastStore();
  const [visibleYears, setVisibleYears] = useState<{ level: string; count: number }>({
    level: shown,
    count: INITIAL_YEARS,
  });
  const [openingKey, setOpeningKey] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const yearLimit = visibleYears.level === shown ? visibleYears.count : INITIAL_YEARS;

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <SectionTitle>Đề thi JLPT các năm</SectionTitle>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="tonal"
          iconLeft={<SlidersHorizontal className="w-4 h-4" />}
          onClick={() => go({ kind: "past-custom" })}
        >
          Luyện tùy chỉnh
        </Button>
        <Button
          size="sm"
          variant="secondary"
          iconLeft={<BarChart3 className="w-4 h-4" />}
          onClick={() => go({ kind: "past-review" })}
        >
          Câu sai & thống kê
        </Button>
      </div>
    </div>
  );
  const resumeBanner = session && !session.graded ? (
    <button
      type="button"
      className="jlpt-resume kotoba-glass flex w-full items-center justify-between gap-3 rounded-2xl p-3 text-left md:hidden"
      onClick={() => go({ kind: "past-session" })}
    >
      <span className="min-w-0">
        <span className="text-xs text-muted">Đang thi dở · {Object.keys(session.answers).length}/{session.ids.length} câu</span>
        <strong className="font-jp block truncate text-sm text-fg">{session.title}</strong>
      </span>
      <span className="shrink-0 text-sm font-bold text-brand-ink">Làm tiếp</span>
    </button>
  ) : null;
  const picker = <LevelCardsPicker levels={ALL_LEVELS} available={levels} value={shown} onChange={setLevel} />;
  if (levels === null || state.status === "loading") {
    return (
      <section className="flex flex-col gap-5">
        {resumeBanner}
        {header}
        {picker}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-48 w-full rounded-[20px]" />
          ))}
        </div>
      </section>
    );
  }
  if (state.status === "missing") {
    return (
      <section className="flex flex-col gap-5">
        {resumeBanner}
        {header}
        {picker}
        {levels.length ? (
          <Panel className="relative overflow-hidden p-7 sm:p-9 text-center flex flex-col items-center gap-3">
            <JlptKanjiWatermark level={shown} />
            <LevelBadge level={shown} />
            <h3 className="relative z-10 md-title-large md-em text-ink">Chưa có đề JLPT {shown}</h3>
            <p className="relative z-10 max-w-md text-sm text-muted leading-relaxed">
              Ngân hàng đề {shown} các năm đang được bổ sung. Bạn có thể chọn nhanh một cấp độ đã sẵn sàng bên dưới:
            </p>
            <div className="relative z-10 mt-1 flex flex-wrap justify-center gap-2">
              {levels.map((lv) => (
                <Button key={lv} variant="secondary" size="sm" onClick={() => setLevel(lv)}>
                  Chuyển sang {lv}
                </Button>
              ))}
            </div>
          </Panel>
        ) : (
          <Missing />
        )}
      </section>
    );
  }

  const { tags } = state;
  const lv = shown.toLowerCase();
  const prefix = `${lv}-`;
  const levelProgressEntries = Object.entries(progress).filter(([id]) => id.startsWith(prefix));
  const doneCount = levelProgressEntries.length;
  const rightCount = levelProgressEntries.filter(([, entry]) => entry[0]).length;
  const accuracy = doneCount ? Math.round((rightCount / doneCount) * 100) : 0;
  const completedExams = tags.filter((tag) => Boolean(results[`${lv}|${tag}|all`])).length;
  const years = [...new Set(tags.map((tag) => tag.slice(0, 4)))].sort().reverse();
  const shownYears = years.slice(0, yearLimit);

  const start = async (tag: string, part: PastSection | "all") => {
    const key = `${tag}|${part}`;
    if (openingKey) return;
    setOpeningKey(key);
    setOpenError(null);
    try {
      const bank = await loadExam(shown, tag);
      if (!bank) {
        setOpenError(`Không tải được đề ${shown} ${tagLabel(tag)}. Hãy thử lại.`);
        return;
      }
      const ids = examIds(bank, tag, part);
      if (!ids.length) {
        setOpenError(`Đề ${shown} ${tagLabel(tag)} chưa có phần ${part === "all" ? "này" : SECTION_META[part].vi}.`);
        return;
      }
      await startPaper({
        level: bank.level,
        title: `${bank.level} ${tagLabel(tag)} · ${partLabel(part)}`,
        sub: "Làm hết rồi chấm",
        mode: "exam",
        ids,
        minutes: pastMinutes(bank.level, part),
        resultKey: `${lv}|${tag}|${part}`,
      });
    } finally {
      setOpeningKey(null);
    }
  };
  return (
    <section className="flex flex-col gap-5">
      {switchDialog}
      {resumeBanner}
      {header}
      {picker}
      {openError && (
        <div role="alert">
          <Panel className="p-3.5 text-sm text-danger border-danger/35 flex items-center justify-between gap-2">
            <span>{openError}</span>
            <Button size="sm" variant="ghost" onClick={() => setOpenError(null)}>
              Đóng
            </Button>
          </Panel>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <strong className="text-ink">{shown} · Đã làm {completedExams}/{tags.length} đề</strong>
        {doneCount > 0 && <span>{doneCount} câu · Đúng {accuracy}% · Sai {doneCount - rightCount} câu</span>}
      </div>
      {shownYears.map((year) => {
        const yearTags = tags.filter((tag) => tag.startsWith(year)).reverse();
        return (
          <div key={year} className="flex flex-col gap-3">
            <div className="flex items-center gap-3 pt-1">
              <span className="kotoba-glass inline-flex items-center rounded-full px-3.5 py-1 text-sm font-bold tabular-nums text-ink">
                Năm {year}
              </span>
              <span className="text-xs font-medium text-muted">{yearTags.length} kỳ thi</span>
              <div className="h-px flex-1 bg-line" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {yearTags.map((tag, idx) => {
                const full = results[`${lv}|${tag}|all`];
                const fullPct = full ? Math.round((full[0] / full[1]) * 100) : null;
                const isOpeningFull = openingKey === `${tag}|all`;
                return (
                  <Panel
                    key={tag}
                    className="kotoba-stagger-item p-4 sm:p-5 flex flex-col gap-3.5"
                    style={{ "--stagger-i": Math.min(idx, 8) } as React.CSSProperties}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <LevelBadge level={shown} />
                          {full && <span className="text-xs font-medium text-muted">{full[1]} câu</span>}
                        </div>
                        <p className="mt-1.5 text-xl font-bold text-ink">{tagLabel(tag)}</p>
                      </div>
                      {fullPct !== null && (
                        <span
                          className={cx(
                            "rounded-full px-2.5 py-1 text-xs font-bold tabular-nums",
                            fullPct >= 60 ? "bg-success-tint text-success" : "bg-danger-tint text-on-danger-tint",
                          )}
                        >
                          {fullPct}%
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {PAST_SECTIONS.map((p) => {
                        const r = results[`${lv}|${tag}|${p}`];
                        const pct = r ? Math.round((r[0] / r[1]) * 100) : null;
                        const meta = SECTION_META[p];
                        const isOpeningPart = openingKey === `${tag}|${p}`;
                        return (
                          <button
                            key={p}
                            type="button"
                            disabled={Boolean(openingKey)}
                            onClick={() => void start(tag, p)}
                            className={cx(
                              "kotoba-glass-control kotoba-glass-button rounded-[14px] px-3 py-2.5 text-left cursor-pointer flex flex-col gap-1 disabled:opacity-60",
                              meta.tileHover,
                            )}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                <span className={cx("h-2 w-2 shrink-0 rounded-full", meta.dot)} />
                                <span lang="ja" className="font-jp truncate text-xs font-bold text-fg">
                                  {PAST_SECTION_JP[p]}
                                </span>
                              </span>
                              <span
                                className={cx(
                                  "text-[11px] font-bold tabular-nums shrink-0",
                                  pct === null ? "text-muted" : pct >= 60 ? "text-success" : "text-danger",
                                )}
                              >
                                {isOpeningPart ? "…" : pct === null ? "—" : `${pct}%`}
                              </span>
                            </div>
                            <span className="text-[11px] text-muted">
                              {meta.vi} · {pastMinutes(shown, p)}p
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      fullWidth
                      loading={isOpeningFull}
                      disabled={Boolean(openingKey)}
                      iconLeft={<Clock3 className="w-4 h-4" />}
                      onClick={() => void start(tag, "all")}
                    >
                      Làm cả bài · {pastMinutes(shown, "all")} phút
                      {fullPct !== null ? ` · ${fullPct}%` : ""}
                    </Button>
                  </Panel>
                );
              })}
            </div>
          </div>
        );
      })}
      {yearLimit < years.length && (
        <div className="flex justify-center pt-1">
          <Button
            variant="secondary"
            size="md"
            onClick={() => setVisibleYears({ level: shown, count: yearLimit + INITIAL_YEARS })}
          >
            Xem thêm các năm trước ({shownYears.length}/{years.length} năm)
          </Button>
        </div>
      )}
      <p className="text-xs leading-6 text-muted">
        Đề do cộng đồng tái hiện sau kỳ thi, có thể lệch với đề gốc. Điểm tính theo số câu đúng, không phải thang điểm
        chuẩn hoá của JLPT. Tiến độ phần này lưu trên trình duyệt này.
      </p>
    </section>
  );
};

/* ------------------------------------------------------------------ lịch sử (trang Lịch sử) */

/** Kết quả gần nhất của từng đề/phần đã chấm, mới nhất trước. Lưu trên trình duyệt nên không cần đăng nhập. */
export const PastHistory: React.FC = () => {
  const { results } = usePastStore();
  const rows = Object.entries(results)
    .map(([key, [correct, total, at]]) => {
      const [lv, tag, part] = key.split("|");
      return {
        key,
        level: lv.toUpperCase(),
        tag,
        correct,
        total,
        at,
        part: part as PastSection | "all",
      };
    })
    .sort((a, b) => b.at - a.at);
  return (
    <Panel className="p-5 sm:p-6 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-[12px] bg-brand-tint text-on-brand-tint flex items-center justify-center">
            <History className="w-5 h-5" />
          </span>
          <h2 className="md-title-large md-em text-ink">Đề thi JLPT các năm</h2>
        </div>
        {rows.length > 0 && <Badge>{rows.length} kết quả gần nhất</Badge>}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted py-4">Chưa có bài nào. Chọn một đề ở trang Luyện thi JLPT để bắt đầu.</p>
      ) : (
        <div className="flex flex-col gap-2.5">
          {rows.map((row, idx) => {
            const pct = row.total ? Math.round((row.correct / row.total) * 100) : 0;
            const passed = pct >= 60;
            const secMeta = row.part === "all" ? null : SECTION_META[row.part];
            return (
              <div
                key={row.key}
                style={{ "--stagger-i": Math.min(idx, 10) } as React.CSSProperties}
                className="kotoba-glass kotoba-stagger-item flex flex-wrap items-center gap-3.5 rounded-[16px] p-3.5 sm:px-4"
              >
                <span
                  className={cx(
                    "rounded-[12px] p-2.5 shrink-0",
                    passed ? "bg-success-tint text-success" : "bg-danger-tint text-on-danger-tint",
                  )}
                >
                  {passed ? <CheckCircle2 className="w-5 h-5" /> : <Target className="w-5 h-5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <LevelBadge level={row.level} />
                    <span className="text-sm font-bold text-fg">{tagLabel(row.tag)}</span>
                    <span
                      lang="ja"
                      className={cx(
                        "font-jp inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                        secMeta ? secMeta.pill : "border-[var(--glass-border)] bg-elevated text-fg",
                      )}
                    >
                      {row.part === "all" ? "Cả bài" : PAST_SECTION_JP[row.part]}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted">{formatDateTime(row.at)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="hidden sm:block w-20">
                    <ProgressBar percent={pct} />
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-base font-bold tabular-nums text-fg">
                      {row.correct}/{row.total}
                    </span>
                    <span
                      className={cx(
                        "ml-2 inline-flex rounded-full px-2 py-0.5 text-xs font-bold tabular-nums",
                        passed ? "bg-success-tint text-success" : "bg-danger-tint text-on-danger-tint",
                      )}
                    >
                      {pct}%
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <p className="text-xs text-muted">Mỗi đề/phần giữ kết quả lần làm gần nhất, lưu trên trình duyệt này.</p>
    </Panel>
  );
};

/* ------------------------------------------------------------------ phiên làm bài */

export const PastSession: React.FC<{ wrapper: string; go: Go }> = ({ wrapper, go }) => {
  const { session } = usePastStore();
  const [attempt, setAttempt] = useState(0);
  const state = usePastSessionBank(session?.level, session?.ids, attempt);
  const back = <BackButton label="Luyện thi JLPT" onClick={() => go({ kind: "library" })} />;
  if (!session) {
    return (
      <div className={wrapper}>
        {back}
        <EmptyState
          title="Không có bài đang làm"
          description="Chọn một đề hoặc tạo phiên luyện tùy chỉnh để bắt đầu."
        />
      </div>
    );
  }
  if (state.status === "loading") {
    return (
      <div className={wrapper}>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (state.status === "missing" || !canGrade(session.ids, state.bank.byId)) {
    return (
      <div className={wrapper}>
        {back}
        <div role="alert">
          <EmptyState
            title="Chưa tải đủ câu hỏi"
            description="Bài làm và kết quả trước đó vẫn được giữ nguyên. Hãy tải lại đề để tiếp tục. Nếu đã hết giờ, bài sẽ được chấm khi tải đủ câu hỏi."
            actionLabel="Tải lại đề"
            onAction={() => setAttempt((n) => n + 1)}
          />
        </div>
      </div>
    );
  }
  return <Runner key={session.id} bank={state.bank} session={session} wrapper={wrapper} go={go} />;
};

const Runner: React.FC<{ bank: PastBank; session: Session; wrapper: string; go: Go }> = ({
  bank,
  session,
  wrapper,
  go,
}) => {
  const ids = session.ids;
  const tabs = useMemo(() => tabsFor(bank, ids), [bank, ids]);
  const tab = tabs.find((x) => x.key === session.tab) ?? tabs[0];
  const [confirm, setConfirm] = useState(false);
  const [leavingTimed, setLeavingTimed] = useState(false);
  const [gridOpen, setGridOpen] = useState(false);
  const dock = useRef<HTMLElement>(null);
  const spacer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = dock.current;
    const space = spacer.current;
    if (!bar || !space) return;
    // Account for wrapped controls, the expanded grid and changes in text scale.
    const resize = () => { space.style.height = bar.offsetHeight + "px"; };
    const observer = new ResizeObserver(resize);
    observer.observe(bar);
    resize();
    return () => observer.disconnect();
  }, []);
  const shown = (id: string) => session.graded || (session.mode === "instant" && session.answers[id] !== undefined);
  const listenTags = [
    ...new Set(tab?.ids.filter((id) => bank.byId[id].sec === "cho").map((id) => bank.byId[id].tag) ?? []),
  ];
  const hasListening = ids.some((id) => bank.byId[id].sec === "cho");
  const playerTag = listenTags[0];
  const answered = ids.filter((id) => session.answers[id] !== undefined).length;
  const score = scoreSession(bank, ids, session.answers);
  const doGrade = useCallback(async (expiredAt?: number) => {
    if (await pastActions.grade(session.id, bank.byId, expiredAt)) window.scrollTo({ top: 0, behavior: "smooth" });
  }, [bank, session.id]);
  const multiSection = new Set(tabs.map((y) => y.sec)).size > 1;

  const jump = (id: string) => {
    const key = tabKeyOf(bank, ids, bank.byId[id]);
    if (key !== tab?.key) pastActions.setTab(session.id, key);
    setGridOpen(false);
    requestAnimationFrame(() =>
      window.setTimeout(
        () => document.getElementById(`pq-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }),
        30,
      ),
    );
  };
  const moveTab = (d: number) => {
    const i = tabs.findIndex((x) => x.key === tab?.key) + d;
    if (tabs[i]) {
      pastActions.setTab(session.id, tabs[i].key);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };
  const retryWrong = () => {
    const wrong = ids.filter((id) => session.answers[id] !== bank.byId[id].a);
    const units = new Set(wrong.map((id) => bank.byId[id].unit));
    void pastActions.start({
      level: bank.level,
      title: "Làm lại câu sai",
      sub: session.title,
      mode: "instant",
      ids: ids.filter((id) => units.has(bank.byId[id].unit)),
    }, { expectedId: session.id });
  };
  const leave = () => {
    void pastActions.quit(session.id);
    go({ kind: "library" });
  };

  // Phần đang mở: tiêu đề 問題, đoạn văn (một lần mỗi cụm), rồi từng câu.
  const blocks: React.ReactNode[] = [];
  let lastM = "";
  let lastU = "";
  tab?.ids.forEach((id) => {
    const q = bank.byId[id];
    const mk = `${q.tag}-${q.sec}-${q.no}`;
    if (mk !== lastM) {
      lastM = mk;
      lastU = "";
      const secMeta = SECTION_META[q.sec];
      blocks.push(
        <div
          key={`m-${mk}`}
          className="kotoba-glass mt-4 first:mt-0 rounded-[18px] p-4 flex flex-wrap items-baseline gap-x-3 gap-y-2 border-l-4 border-l-brand/70"
        >
          <span
            lang="ja"
            className={cx(
              "font-jp inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-sm font-bold",
              secMeta.pill,
            )}
          >
            {q.sec === "cho" && <Headphones className="w-3.5 h-3.5" />}
            {q.sec === "cho" ? "聴解 " : ""}問題{q.no}
          </span>
          <Html className="w-full min-w-0 text-sm sm:text-[15px] leading-7 sm:w-auto sm:flex-1 text-fg" html={instrOf(bank, q)} />
          <span className="rounded-full bg-elevated px-2.5 py-0.5 text-xs font-semibold text-muted">
            {session.resultKey ? "" : tagLabel(q.tag) + " · "}{typeLabel[q.type]}
          </span>
        </div>,
      );
    }
    if (q.unit !== q.id && q.unit !== lastU) {
      lastU = q.unit;
      const images = imagesOf(bank, q);
      const passage = passageOf(bank, q);
      blocks.push(
        <div key={`p-${q.unit}`} className="mt-4">
          {images.length > 0 && (
            <div className="flex flex-col gap-2">
              {images.map((src) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={src}
                  src={src}
                  loading="lazy"
                  decoding="async"
                  alt={`Trang gốc, đề ${tagLabel(q.tag)}`}
                  className="w-full rounded-[12px] border border-line bg-white"
                />
              ))}
            </div>
          )}
          {passage &&
            (images.length ? (
              <details className="mt-2">
                <summary className="cursor-pointer text-sm text-muted">Xem bản chữ (bảng có thể bị lệch)</summary>
                <Passage html={passage} />
              </details>
            ) : (
              <Passage html={passage} />
            ))}
        </div>,
      );
    }
    blocks.push(
      <QuestionBlock
        key={id}
        bank={bank}
        q={q}
        pick={session.answers[id]}
        show={shown(id)}
        onPick={(k) => pastActions.answer(session.id, id, k, q.a)}
      />,
    );
  });
  listenTags.forEach((tag) => {
    const listen = bank.exams[tag].listen!;
    if (!listen.sc) return; // N4/N5: nguồn đề không kèm script phần nghe
    const any = tab!.ids.some((id) => bank.byId[id].tag === tag && shown(id));
    blocks.push(
      any ? (
        <details key={`sc-${tag}`} className="mt-6 rounded-[12px] border border-line bg-surface p-3">
          <summary className="cursor-pointer text-sm font-semibold text-fg">
            Script phần nghe {tagLabel(tag)} (có đáp án)
          </summary>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={listen.sc}
            width={listen.scW}
            height={listen.scH}
            loading="lazy"
            alt={`Script phần nghe ${tagLabel(tag)}`}
            className="mt-3 h-auto w-full rounded-[8px] bg-white"
          />
        </details>
      ) : (
        <p key={`sc-${tag}`} className="mt-6 text-xs text-muted">
          Script phần nghe (có đáp án) sẽ hiện sau khi bạn trả lời hoặc nộp bài.
        </p>
      ),
    );
  });

  return (
    <div className={wrapper}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-jp min-w-0 flex-1 text-lg font-bold text-ink sm:text-xl">{session.title}</h1>
        {tabs.length > 1 && (
          <GlassSelect
            rendering="css"
            aria-label="Chọn phần thi"
            size="sm"
            value={tab.key}
            onValueChange={(key) => { if (key) void pastActions.setTab(session.id, key); }}
            options={tabs.map((item) => ({
              value: item.key,
              label: `${SECTION_META[item.sec].vi} · ${item.label}`,
            }))}
            className="order-last w-full sm:order-none sm:w-56"
          />
        )}
        <Button variant="secondary" size="sm" iconLeft={<ArrowLeft className="size-4" />}
          onClick={() => {
            if (session.graded) leave();
            else if (session.timerEnd) setLeavingTimed(true);
            else go({ kind: "library" });
          }}>
          {session.graded ? "Về kho đề" : "Lưu và thoát"}
        </Button>
      </div>
      {session.graded && (
        <ResultCard
          bank={bank}
          ids={ids}
          answers={session.answers}
          onRetryWrong={score.correct < score.total ? retryWrong : undefined}
          onBack={leave}
        />
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_272px]">
        <div className="min-w-0">
          {hasListening && playerTag && bank.exams[playerTag].listen && (
            <Player key={playerTag} tag={playerTag} level={bank.level} listen={bank.exams[playerTag].listen!} />
          )}
          <div className="flex flex-col gap-3">{blocks}</div>
          <div className="mt-8 flex justify-between gap-3 border-t border-line pt-5">
            <Button
              variant="secondary"
              disabled={tabs[0]?.key === tab?.key}
              iconLeft={<ArrowLeft className="w-4 h-4" />}
              onClick={() => moveTab(-1)}
            >
              Phần trước
            </Button>
            <Button
              variant="secondary"
              disabled={tabs[tabs.length - 1]?.key === tab?.key}
              iconRight={<ArrowRight className="w-4 h-4" />}
              onClick={() => moveTab(1)}
            >
              Phần sau
            </Button>
          </div>
        </div>
        <aside
          ref={dock}
          className="jlpt-session-dock kotoba-glass kotoba-glass-elevated fixed inset-x-0 bottom-[var(--mobile-nav-height,env(safe-area-inset-bottom))] z-40 max-h-[55dvh] overflow-auto rounded-t-[22px] p-3 lg:sticky lg:top-24 lg:bottom-auto lg:z-auto lg:max-h-[calc(100dvh-7rem)] lg:rounded-[20px] lg:p-4 self-start"
        >
          <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-stretch">
            <Timer
              session={session}
              onStart={() => pastActions.setTimer(session.id, Date.now() + (session.minutes ?? 30) * 60_000)}
              onStop={() => pastActions.setTimer(session.id, null)}
              onExpire={doGrade}
            />
            <p className="text-sm text-muted">
              Đã trả lời {answered}/{ids.length}
              {(session.mode === "instant" || session.graded) && <> · đúng {score.correct}</>}
            </p>
            <div className="hidden lg:block">
              <ProgressBar percent={Math.round((answered / Math.max(1, ids.length)) * 100)} />
            </div>
            {!session.graded && (
              <Button
                onClick={() => (session.mode === "exam" && answered < ids.length ? setConfirm(true) : doGrade())}
              >
                {session.mode === "exam" ? "Nộp bài" : "Kết thúc & tổng kết"}
              </Button>
            )}
            <span className="lg:hidden">
              <Button
                variant="secondary"
                size="sm"
                iconLeft={<ListChecks className="w-4 h-4" />}
                onClick={() => setGridOpen((o) => !o)}
              >
                Danh sách câu
              </Button>
            </span>
          </div>
          <div className={cx("mt-3 border-t border-line pt-3 lg:block", gridOpen ? "block" : "hidden")}>
            {tabs.map((x) => (
              <div key={x.key} className="mb-3">
                <p lang="ja" className={cx("font-jp mb-1.5 text-xs font-bold", x.key === tab.key ? "text-brand-ink" : "text-muted")}>
                  {multiSection ? `${PAST_SECTION_JP[x.sec]} · ` : ""}
                  {x.label}
                </p>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(36px,1fr))] gap-1 lg:grid-cols-5">
                  {x.ids.map((id) => {
                    const q = bank.byId[id];
                    const a = session.answers[id];
                    const show = shown(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => jump(id)}
                        title={`${tagLabel(q.tag)} · 問題${q.no} · ${q.sec === "cho" ? q.q : q.n}`}
                        className={cx(
                          "kotoba-glass-control kotoba-glass-button h-8 rounded-[8px] text-xs font-semibold tabular-nums cursor-pointer",
                          show
                            ? a === q.a
                              ? "border-success bg-success text-canvas"
                              : "border-danger bg-danger text-canvas"
                            : a !== undefined
                              ? "border-brand bg-brand text-on-brand"
                              : "text-fg",
                        )}
                      >
                        {q.sec === "cho" ? q.n.replace("-", "·") : q.n}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
      <div ref={spacer} aria-hidden="true" className="shrink-0 mb-[var(--mobile-nav-height,env(safe-area-inset-bottom))] lg:hidden" />
      {leavingTimed && !session.graded && (
        <Modal
          title="Rời bài đang bấm giờ?"
          description="Đáp án đã được lưu trên trình duyệt này. Đồng hồ vẫn chạy khi bạn rời bài."
          onClose={() => setLeavingTimed(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setLeavingTimed(false)}>Ở lại</Button>
              <Button onClick={() => go({ kind: "library" })}>Lưu và thoát</Button>
            </>
          }
        />
      )}
      {confirm && (
        <Modal
          title="Nộp bài?"
          description={`Bạn đã trả lời ${answered}/${ids.length} câu.`}
          onClose={() => setConfirm(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirm(false)}>
                Làm tiếp
              </Button>
              <Button
                onClick={() => {
                  setConfirm(false);
                  doGrade();
                }}
              >
                Nộp bài
              </Button>
            </>
          }
        />
      )}
    </div>
  );
};

const Passage: React.FC<{ html: string }> = ({ html }) => (
  <div
    lang="ja"
    className="kotoba-glass pp-passage font-jp mt-2 rounded-[18px] border-l-4 border-l-emerald-500/55 p-4 sm:p-6 text-[16px] leading-[1.95] text-fg"
    dangerouslySetInnerHTML={{ __html: examHtml(html) }}
  />
);

const QuestionBlock: React.FC<{
  bank: PastBank;
  q: PastQuestion;
  pick?: number;
  show: boolean;
  onPick: (k: number) => void;
}> = ({ bank, q, pick, show, onPick }) => {
  const listening = q.sec === "cho";
  const long = q.type === "youhou" || q.sec === "dok" || q.o.some((o) => o.replace(/<[^>]+>/g, "").length > 12);
  const listen = listening ? bank.exams[q.tag].listen : undefined;
  const crops = listen?.crops[`${q.no}-${q.n}`];
  const isRight = show && pick === q.a;
  const isWrong = show && pick !== q.a;
  return (
    <div id={`pq-${q.id}`} className="kotoba-glass scroll-mt-28 rounded-[18px] p-4 sm:p-5">
      <div className="flex items-start gap-3.5">
        <span
          className={cx(
            "inline-flex min-w-[2.4rem] h-8 shrink-0 items-center justify-center rounded-[10px] px-2 text-sm font-bold tabular-nums",
            isRight
              ? "bg-success-tint text-success"
              : isWrong
                ? "bg-danger-tint text-on-danger-tint"
                : "bg-brand-tint text-on-brand-tint",
          )}
          lang={listening ? "ja" : undefined}
        >
          {listening ? q.q.replace(" · ", " ") : q.n}
        </span>
        <div className="min-w-0 flex-1">
          {listening ? (
            crops ? (
              <div className="max-w-xl overflow-hidden rounded-[14px] border border-line bg-white shadow-sm">
                {crops.map(([y0, y1]) => {
                  const h = y1 - y0;
                  const py = listen!.qH - h > 0 ? (y0 / (listen!.qH - h)) * 100 : 0;
                  return (
                    <div
                      key={y0}
                      role="img"
                      aria-label={`Phần in trên đề của ${q.q}`}
                      style={{
                        aspectRatio: `${listen!.qW}/${h}`,
                        backgroundImage: `url("${listen!.q}")`,
                        backgroundSize: "100% auto",
                        backgroundPosition: `0 ${py.toFixed(4)}%`,
                        backgroundRepeat: "no-repeat",
                      }}
                    />
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted">Câu này không có gì in trên đề. Nghe rồi chọn đáp án.</p>
            )
          ) : (
            <p className="text-base sm:text-[17.5px] leading-8 text-fg">
              <Html html={q.q || `[${q.n}]`} />
            </p>
          )}
          <div
            role="radiogroup"
            aria-label={listening ? q.q : `Câu ${q.n}`}
            className={cx(
              "mt-3.5 gap-2.5",
              listening ? "flex flex-wrap" : long ? "grid grid-cols-1" : "grid grid-cols-1 sm:grid-cols-2",
            )}
          >
            {q.o.map((o, i) => {
              const k = i + 1;
              const selected = pick === k;
              const tone = show ? (k === q.a ? "right" : selected ? "wrong" : "") : selected ? "sel" : "";
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={show}
                  onClick={() => onPick(k)}
                  className={cx(
                    "kotoba-glass-control kotoba-glass-button flex items-center gap-3 rounded-[14px] px-3.5 py-3 text-left cursor-pointer disabled:cursor-default",
                    listening && "min-w-14 justify-center px-4",
                    tone === "sel" && "kotoba-glass-selected border-brand bg-brand-tint",
                    tone === "right" && "border-success bg-success-tint",
                    tone === "wrong" && "border-danger bg-danger-tint",
                  )}
                >
                  <span
                    className={cx(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-[8px] text-xs font-bold tabular-nums",
                      tone === "right"
                        ? "bg-success text-canvas"
                        : tone === "wrong"
                          ? "bg-danger text-canvas"
                          : tone === "sel"
                            ? "bg-brand text-on-brand"
                            : "bg-elevated text-muted",
                    )}
                  >
                    {k}
                  </span>
                  {!listening && <Html className="flex-1 text-[15px] leading-relaxed text-fg" html={o} />}
                  {tone === "sel" && <Check className="ml-auto h-4 w-4 shrink-0 text-brand-ink" />}
                  {tone === "right" && <Check className="ml-auto h-4 w-4 shrink-0 text-success" />}
                </button>
              );
            })}
          </div>
          {show && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-2.5 text-sm text-fg">
              <span
                className={cx(
                  "rounded-full px-2.5 py-0.5 text-xs font-bold",
                  pick === q.a ? "bg-success-tint text-success" : "bg-danger-tint text-on-danger-tint",
                )}
              >
                {pick === q.a ? "Đúng" : pick ? "Sai" : "Chưa trả lời"}
              </span>
              <span>
                Đáp án đúng: <b className="text-ink">{q.a}</b>
              </span>
              <span className="ml-auto text-xs text-muted">
                {tagLabel(q.tag)} · 問題{q.no}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const ResultCard: React.FC<{
  bank: PastBank;
  ids: string[];
  answers: Record<string, number>;
  onRetryWrong?: () => void;
  onBack: () => void;
}> = ({ bank, ids, answers, onRetryWrong, onBack }) => {
  const s = scoreSession(bank, ids, answers);
  const passed = s.percent >= 60;
  return (
    <Panel className="relative overflow-hidden p-5 sm:p-7 flex flex-col gap-4">
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6 pointer-events-none">
        <HankoStamp text={s.percent >= 85 ? "秀" : passed ? "合格" : "済"} size={70} animated />
      </div>
      <div className="flex flex-wrap items-center gap-4 pr-20">
        <span
          className={cx(
            "w-14 h-14 rounded-[18px] flex items-center justify-center shrink-0",
            passed ? "bg-success-tint text-success" : "bg-brand-tint text-on-brand-tint",
          )}
        >
          <Trophy className="w-7 h-7" />
        </span>
        <div>
          <div className="flex items-center gap-2">
            <LevelBadge level={bank.level} />
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">
              {passed ? "Hoàn thành tốt" : "Cần ôn thêm"}
            </p>
          </div>
          <p className="mt-1 text-3xl sm:text-4xl font-bold tabular-nums text-ink">
            {s.correct}
            <span className="text-base sm:text-lg font-medium text-muted">
              {" "}
              / {s.total} ·{" "}
              <span className={passed ? "text-success font-bold" : "text-danger font-bold"}>{s.percent}%</span>
            </span>
          </p>
        </div>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {s.byType.map((x) => {
          const meta = typeMeta(x.type);
          const secMeta = SECTION_META[meta.sec];
          const pct = Math.round((x.correct / x.total) * 100);
          return (
            <div key={x.type} className="kotoba-glass rounded-[14px] p-3.5 flex flex-col gap-2">
              <div className="flex justify-between gap-2 text-sm text-fg">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span className={cx("h-2 w-2 shrink-0 rounded-full", secMeta.dot)} />
                  <span lang="ja" className="font-jp font-semibold truncate">
                    {meta.jp}
                  </span>
                  <span className="text-xs text-muted truncate">· {typeLabel[x.type]}</span>
                </span>
                <span className="tabular-nums font-bold shrink-0">
                  {x.correct}/{x.total}
                </span>
              </div>
              <ProgressBar percent={pct} />
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted">
        Đáp án hiện dưới từng câu; ô số bên phải tô xanh (đúng) hoặc đỏ (sai). Câu sai được lưu vào mục Câu sai &
        thống kê.
      </p>
      <div className="flex flex-wrap gap-2.5">
        {onRetryWrong && (
          <Button iconLeft={<RotateCcw className="w-4 h-4" />} onClick={onRetryWrong}>
            Làm lại các câu sai
          </Button>
        )}
        <Button variant="secondary" onClick={onBack}>
          Về Luyện thi JLPT
        </Button>
      </div>
    </Panel>
  );
};

const Timer: React.FC<{ session: Session; onStart: () => void; onStop: () => void; onExpire: (end: number) => void }> = ({
  session,
  onStart,
  onStop,
  onExpire,
}) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!session.timerEnd) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [session.timerEnd]);
  useEffect(() => {
    if (session.timerEnd && now >= session.timerEnd && !session.graded) onExpire(session.timerEnd);
  }, [now, session.timerEnd, session.graded, onExpire]);
  if (session.graded) return null;
  if (!session.timerEnd) {
    return session.minutes ? (
      <Button variant="secondary" size="sm" iconLeft={<Clock3 className="w-4 h-4" />} onClick={onStart}>
        Bấm giờ {session.minutes} phút
      </Button>
    ) : null;
  }
  const left = Math.max(0, Math.ceil((session.timerEnd - now) / 1000));
  return (
    <div
      className={cx(
        "kotoba-glass flex items-center gap-3 rounded-[14px] px-3 py-2",
        left < 300 ? "border-danger bg-danger-tint text-on-danger-tint" : "text-fg",
      )}
    >
      <Clock3 className="w-4 h-4" />
      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase tracking-wide">Thời gian còn lại</p>
        <p role="timer" className="font-mono text-xl font-bold tabular-nums">
          {formatTime(left)}
        </p>
      </div>
      <Button variant="ghost" size="sm" onClick={onStop}>
        Dừng
      </Button>
    </div>
  );
};

/* ------------------------------------------------------------------ trình phát phần nghe (nhiều file nối nhau) */

const Player: React.FC<{ tag: string; level: string; listen: NonNullable<RawExam["listen"]> }> = ({
  tag,
  level,
  listen,
}) => {
  const audio = useRef<HTMLAudioElement | null>(null);
  const idx = useRef(0);
  const want = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [rate, setRate] = useState(1);
  const rateRef = useRef(rate);
  rateRef.current = rate;
  const [drag, setDrag] = useState<number | null>(null);
  const total = listen.dur ?? listen.chunks.reduce((s, c) => s + c.d, 0);
  const key = `cnweb-jlpt-pos-${level}-${tag}`;
  const offset = useCallback((i: number) => listen.chunks.slice(0, i).reduce((s, c) => s + c.d, 0), [listen.chunks]);
  const load = useCallback(
    (i: number, at: number, play: boolean) => {
      const a = audio.current;
      if (!a) return;
      idx.current = i;
      const src = listen.chunks[i].u;
      if (a.getAttribute("src") !== src) {
        a.src = src;
        want.current = at;
      } else a.currentTime = at;
      a.playbackRate = rate;
      if (play) a.play().catch(() => setPlaying(false));
    },
    [listen.chunks, rate],
  );
  const seek = useCallback(
    (g: number) => {
      const c = chunkAt(listen.chunks, Math.max(0, Math.min(g, total - 0.5)));
      load(c.index, c.offset, !!audio.current && !audio.current.paused);
      setTime(g);
    },
    [listen.chunks, total, load],
  );
  useEffect(() => {
    const a = new Audio();
    a.preload = "metadata";
    audio.current = a;
    let saved = 0;
    try {
      saved = Number(window.localStorage.getItem(key)) || 0;
    } catch {
      // localStorage không dùng được
    }
    const c = chunkAt(listen.chunks, saved);
    idx.current = c.index;
    a.src = listen.chunks[c.index].u;
    want.current = c.offset;
    setTime(saved);
    let lastSave = 0;
    const onMeta = () => {
      a.playbackRate = rateRef.current;
      if (want.current !== null) {
        a.currentTime = want.current;
        want.current = null;
      }
    };
    const onTime = () => {
      const g = offset(idx.current) + a.currentTime;
      setTime(g);
      if (Date.now() - lastSave > 3000) {
        lastSave = Date.now();
        try {
          window.localStorage.setItem(key, String(Math.floor(g)));
        } catch {
          // bỏ qua
        }
      }
    };
    const onEnd = () => {
      if (idx.current < listen.chunks.length - 1) {
        idx.current++;
        a.src = listen.chunks[idx.current].u;
        a.playbackRate = rateRef.current;
        a.play().catch(() => setPlaying(false));
      } else setPlaying(false);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    a.addEventListener("loadedmetadata", onMeta);
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("ended", onEnd);
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    return () => {
      a.pause();
      a.removeAttribute("src");
      a.load();
      a.removeEventListener("loadedmetadata", onMeta);
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("ended", onEnd);
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onPause);
    };
  }, [key, listen.chunks, offset]);
  useEffect(() => {
    if (audio.current) audio.current.playbackRate = rate;
  }, [rate]);
  const shownTime = drag ?? time;
  const commit = () => {
    if (drag !== null) {
      seek(drag);
      setDrag(null);
    }
  };
  return (
    <div className="sticky top-2 z-30 mb-3">
      <div className="kotoba-glass kotoba-glass-chrome flex flex-wrap items-center gap-3 rounded-[20px] p-3 sm:px-4">
        <GlassButton
          material="tinted"
          size="lg"
          aria-label={playing ? "Tạm dừng" : "Phát"}
          onClick={() => {
            const a = audio.current;
            if (!a) return;
            if (a.paused) a.play().catch(() => setPlaying(false));
            else a.pause();
          }}
          icon={playing ? <Pause /> : <Play />}
          iconPosition="start"
          className="w-12 !px-0 bg-brand text-on-brand"
        />
        <div className="min-w-[180px] flex-1">
          <div className="flex justify-between items-center text-xs">
            <span lang="ja" className="font-jp inline-flex items-center gap-1.5 font-bold text-brand-ink">
              <Headphones className="w-3.5 h-3.5" />
              聴解 {tagLabel(tag)}
            </span>
            <span className="font-mono tabular-nums text-muted">
              {formatTime(shownTime)} / {formatTime(total)}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.round(total)}
            step={1}
            value={Math.round(shownTime)}
            aria-label="Tua"
            className="seek w-full"
            onChange={(e) => setDrag(Number(e.target.value))}
            onPointerUp={commit}
            onKeyUp={commit}
          />
        </div>
        <div className="flex items-center gap-2">
          <GlassButtonGroup aria-label="Tua âm thanh" size="sm" material="tinted" className="bg-surface text-fg">
            {[-10, -5, 5].map((d) => (
              <GlassButtonGroupItem key={d} onClick={() => seek(time + d)}>
                {d > 0 ? `+${d}` : `−${-d}`}s
              </GlassButtonGroupItem>
            ))}
          </GlassButtonGroup>
          <GlassSelect
            rendering="css"
            aria-label="Tốc độ"
            size="sm"
            value={String(rate)}
            active={rate !== 1}
            onValueChange={(next) => next && setRate(Number(next))}
            options={[0.8, 0.9, 1, 1.1, 1.25].map((r) => ({ value: String(r), label: `${r}×` }))}
            className="w-24"
          />
        </div>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ luyện tùy chỉnh */

export const PastCustom: React.FC<{ wrapper: string; go: Go }> = ({ wrapper, go }) => {
  const { startPaper, switchDialog } = usePaperStart(go);
  const { levels, loadable, setLevel } = useLevel();
  const state = usePastBank(levels === null ? undefined : (loadable ?? levels[0]));
  const { filter, progress } = usePastStore();
  const [kw, setKw] = useState(filter.kw);
  useEffect(() => {
    const h = window.setTimeout(() => {
      if (kw !== filter.kw) pastActions.setFilter({ kw });
    }, 250);
    return () => window.clearTimeout(h);
  }, [kw, filter.kw]);
  const pool = useMemo(
    () => (state.status === "ready" ? filterPool(state.bank, filter, progress) : []),
    [state, filter, progress],
  );
  const back = <BackButton label="Luyện thi JLPT" onClick={() => go({ kind: "library" })} />;
  if (state.status !== "ready") {
    return (
      <div className={wrapper}>
        {back}
        {state.status === "loading" ? <Skeleton className="h-64 w-full" /> : <Missing />}
      </div>
    );
  }
  const bank = state.bank;
  const counts = new Map<PastType, number>();
  const from = filter.from || bank.tags[0];
  const to = filter.to || bank.tags[bank.tags.length - 1];
  bank.list.forEach((q) => {
    if (q.tag >= from && q.tag <= to) counts.set(q.type, (counts.get(q.type) ?? 0) + 1);
  });
  const toggle = (type: PastType) =>
    pastActions.setFilter({
      types: filter.types.includes(type) ? filter.types.filter((x) => x !== type) : [...filter.types, type],
    });
  const seg = <V extends string | number>(items: [V, string][], value: V, on: (v: V) => void) => (
    <GlassTabs
      aria-label="Tùy chọn luyện tập"
      size="sm"
      value={String(value)}
      onValueChange={(next) => {
        const match = items.find(([v]) => String(v) === next);
        if (match) on(match[0]);
      }}
      highlightClassName="bg-tonal text-on-tonal"
      className="flex-wrap"
      options={items.map(([v, l]) => ({ value: String(v), label: l }))}
    />
  );
  const begin = async () => {
    const ids = buildSessionIds(bank, pool, filter.n, filter.order);
    const name =
      filter.types.length <= 3 ? filter.types.map((x) => typeMeta(x).jp).join("・") : `${filter.types.length} dạng bài`;
    await startPaper({
      level: bank.level,
      title: `Luyện tùy chỉnh · ${name}`,
      sub: `${filter.kw ? `“${filter.kw}” · ` : ""}${tagLabel(from)}–${tagLabel(to)}`,
      mode: filter.mode,
      ids,
    });
  };
  return (
    <div className={`${wrapper} max-w-4xl`}>
      {switchDialog}
      {back}
      <PageHeading
        title="Luyện tùy chỉnh"
        subtitle="Chọn dạng bài, khoảng năm và từ khóa (từ vựng, kanji, mẫu ngữ pháp). Câu đọc hiểu luôn đi kèm đủ đoạn văn."
      />
      <Panel className="p-5 sm:p-6 flex flex-col gap-6">
        {(levels?.length ?? 0) > 1 && <LevelPicker levels={levels!} value={bank.level} onChange={setLevel} />}
        <div>
          <p className="text-sm font-semibold text-fg">Dạng bài</p>
          {PAST_SECTIONS.map((sec) => {
            const types = PAST_TYPES.filter((x) => x.sec === sec && (counts.get(x.type) ?? 0) > 0);
            if (!types.length) return null;
            const all = types.every((x) => filter.types.includes(x.type));
            const secMeta = SECTION_META[sec];
            return (
              <div key={sec} className="mt-4">
                <div className="mb-2.5 flex items-center gap-2.5 text-xs font-semibold text-muted">
                  <span
                    lang="ja"
                    className={cx(
                      "font-jp inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-bold",
                      secMeta.pill,
                    )}
                  >
                    <span className={cx("h-1.5 w-1.5 rounded-full", secMeta.dot)} />
                    {PAST_SECTION_JP[sec]} · {secMeta.vi}
                  </span>
                  <button
                    type="button"
                    className="text-brand-ink hover:underline cursor-pointer"
                    onClick={() =>
                      pastActions.setFilter({
                        types: all
                          ? filter.types.filter((x) => !types.some((y) => y.type === x))
                          : [...new Set([...filter.types, ...types.map((x) => x.type)])],
                      })
                    }
                  >
                    {all ? "Bỏ chọn nhóm" : "Chọn cả nhóm"}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {types.map((x) => {
                    const checked = filter.types.includes(x.type);
                    return (
                      <label
                        key={x.type}
                        className={cx(
                          "kotoba-glass-control kotoba-glass-button inline-flex cursor-pointer items-center gap-2 rounded-full px-3.5 py-1.5 text-sm text-fg transition-colors",
                          checked && "kotoba-glass-selected bg-brand-tint text-on-brand-tint",
                        )}
                      >
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={checked}
                          onChange={() => toggle(x.type)}
                        />
                        <span
                          aria-hidden="true"
                          className={cx(
                            "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors",
                            checked
                              ? "border-brand bg-brand text-on-brand"
                              : "border-line bg-surface",
                          )}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                        <span lang="ja" className="font-jp font-medium">
                          {x.jp}
                        </span>
                        <span className="text-xs text-muted">{typeLabel[x.type]}</span>
                        <span className="rounded-full bg-elevated px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-muted">
                          {counts.get(x.type)}
                        </span>
                      </label>
                    );
                  })}
                </div>
                {sec === "cho" && (
                  <p className="mt-2 text-xs text-muted">
                    Câu nghe dùng file nghe của cả đề; tua đến câu cần nghe trong trình phát.
                  </p>
                )}
              </div>
            );
          })}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <GlassSelect
            rendering="css"
            label="Từ đề"
            size="lg"
            value={from}
            onValueChange={(next) =>
              next && pastActions.setFilter({ from: next, ...(next > to ? { to: next } : {}) })
            }
            options={bank.tags.map((tag) => ({ value: tag, label: tagLabel(tag) }))}
          />
          <GlassSelect
            rendering="css"
            label="Đến đề"
            size="lg"
            value={to}
            onValueChange={(next) =>
              next && pastActions.setFilter({ to: next, ...(next < from ? { from: next } : {}) })
            }
            options={bank.tags.map((tag) => ({ value: tag, label: tagLabel(tag) }))}
          />
        </div>
        <label className="text-sm font-semibold text-fg">
          Từ khóa
          <div className="relative mt-1.5">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              className={`${inputClass} pl-10`}
              value={kw}
              onChange={(e) => setKw(e.target.value)}
              placeholder="ví dụ: ものなら · に沿って · 濃い"
            />
          </div>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-sm font-semibold text-fg">Lọc câu</p>
            {seg<StatusFilter>(
              [
                ["all", "Tất cả"],
                ["new", "Chưa làm"],
                ["wrong", "Đang sai"],
                ["everwrong", "Từng sai"],
              ],
              filter.status,
              (v) => pastActions.setFilter({ status: v }),
            )}
          </div>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-fg">Số câu</p>
            {seg<string>(
              [5, 10, 20, 30, 50, "all"].map((v) => [String(v), v === "all" ? "Tất cả" : String(v)]),
              String(filter.n),
              (v) => pastActions.setFilter({ n: v === "all" ? "all" : Number(v) }),
            )}
          </div>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-fg">Thứ tự</p>
            {seg<"random" | "year">(
              [
                ["random", "Ngẫu nhiên"],
                ["year", "Theo đề"],
              ],
              filter.order,
              (v) => pastActions.setFilter({ order: v }),
            )}
          </div>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-fg">Cách chấm</p>
            {seg<"instant" | "exam">(
              [
                ["instant", "Hiện đáp án ngay"],
                ["exam", "Làm hết rồi chấm"],
              ],
              filter.mode,
              (v) => pastActions.setFilter({ mode: v }),
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
          <Button disabled={!pool.length} iconLeft={<Play className="w-4 h-4" />} onClick={begin}>
            Bắt đầu
          </Button>
          <span className="text-sm text-muted">{pool.length} câu khớp bộ lọc</span>
        </div>
      </Panel>
    </div>
  );
};

/* ------------------------------------------------------------------ câu sai & thống kê */

export const PastReview: React.FC<{ wrapper: string; go: Go }> = ({ wrapper, go }) => {
  const { startPaper, switchDialog } = usePaperStart(go);
  const { levels, loadable, setLevel } = useLevel();
  const state = usePastBank(levels === null ? undefined : (loadable ?? levels[0]));
  const { progress } = usePastStore();
  const back = <BackButton label="Luyện thi JLPT" onClick={() => go({ kind: "library" })} />;
  if (state.status !== "ready") {
    return (
      <div className={wrapper}>
        {back}
        {state.status === "loading" ? <Skeleton className="h-64 w-full" /> : <Missing />}
      </div>
    );
  }
  const bank = state.bank;
  const doneAll = bank.list.filter((q) => progress[q.id]);
  const rightAll = doneAll.filter((q) => progress[q.id][0]).length;
  const wrongIds = Object.keys(progress).filter((id) => bank.byId[id] && !progress[id][0]);
  const drill = async (ids: string[], title: string) => {
    const units = new Set(ids.map((id) => bank.byId[id].unit));
    await startPaper({
      level: bank.level,
      title,
      sub: "Câu sai & thống kê",
      mode: "instant",
      ids: bank.list.filter((q) => units.has(q.unit)).map((q) => q.id),
    });
  };
  const recent = [...wrongIds].sort((a, b) => progress[b][3] - progress[a][3]).slice(0, 30);
  return (
    <div className={`${wrapper} max-w-4xl`}>
      {switchDialog}
      {back}
      <PageHeading
        title="Câu sai & thống kê"
        subtitle="Câu “đang sai” là câu bạn chọn sai ở lần làm gần nhất; làm đúng lại thì câu tự ra khỏi danh sách."
        actions={
          <Button
            disabled={!wrongIds.length}
            iconLeft={<RotateCcw className="w-4 h-4" />}
            onClick={() => drill(wrongIds, "Làm lại câu sai")}
          >
            Luyện lại {wrongIds.length} câu sai
          </Button>
        }
      />
      {(levels?.length ?? 0) > 1 && <LevelPicker levels={levels!} value={bank.level} onChange={setLevel} />}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatTile
          icon={<ClipboardCheck className="w-5 h-5" />}
          label={`Đã làm (${bank.level})`}
          value={`${doneAll.length}/${bank.list.length}`}
        />
        <StatTile
          icon={<CheckCircle2 className="w-5 h-5" />}
          label="Tỉ lệ đúng"
          value={`${doneAll.length ? Math.round((rightAll / doneAll.length) * 100) : 0}%`}
        />
        <StatTile icon={<Target className="w-5 h-5" />} label="Câu đang sai" value={wrongIds.length} />
      </div>
      <Panel className="overflow-x-auto">
        <table className="w-full text-sm text-fg">
          <thead>
            <tr className="border-b border-line text-left text-xs font-semibold uppercase tracking-wide text-muted">
              <th className="p-3.5">Dạng bài</th>
              <th className="p-3.5 text-right">Đã làm</th>
              <th className="p-3.5 text-right">Tỉ lệ đúng</th>
              <th className="p-3.5 text-right">Đang sai</th>
              <th className="p-3.5" />
            </tr>
          </thead>
          <tbody>
            {PAST_TYPES.map((x) => {
              const qs = bank.list.filter((q) => q.type === x.type);
              if (!qs.length) return null;
              const done = qs.filter((q) => progress[q.id]);
              const right = done.filter((q) => progress[q.id][0]).length;
              const pct = done.length ? Math.round((right / done.length) * 100) : null;
              const wrong = wrongIds.filter((id) => bank.byId[id].type === x.type);
              const secMeta = SECTION_META[x.sec];
              return (
                <tr key={x.type} className="border-b border-line last:border-b-0 hover:bg-elevated/45 transition-colors">
                  <td className="p-3.5">
                    <div className="flex items-center gap-2">
                      <span className={cx("h-2 w-2 shrink-0 rounded-full", secMeta.dot)} />
                      <span lang="ja" className="font-jp font-semibold text-fg">
                        {x.jp}
                      </span>
                    </div>
                    <span className="mt-0.5 block pl-4 text-xs text-muted">{typeLabel[x.type]}</span>
                  </td>
                  <td className="p-3.5 text-right tabular-nums text-muted">
                    {done.length}/{qs.length}
                  </td>
                  <td className="p-3.5 text-right">
                    {pct !== null ? (
                      <div className="inline-flex items-center gap-2">
                        <div className="hidden sm:block w-14">
                          <ProgressBar percent={pct} />
                        </div>
                        <span
                          className={cx(
                            "tabular-nums font-bold",
                            pct >= 60 ? "text-success" : "text-danger",
                          )}
                        >
                          {pct}%
                        </span>
                      </div>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="p-3.5 text-right tabular-nums">
                    {wrong.length ? (
                      <span className="rounded-full bg-danger-tint px-2 py-0.5 text-xs font-bold text-on-danger-tint">
                        {wrong.length}
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="p-3.5 text-right">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!wrong.length}
                      iconRight={<ChevronRight className="w-4 h-4" />}
                      onClick={() => drill(wrong, `Làm lại câu sai · ${x.jp}`)}
                    >
                      Ôn câu sai
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
      <SectionTitle>Câu sai gần đây</SectionTitle>
      {recent.length ? (
        <Panel className="p-3 sm:p-4 flex flex-col gap-2">
          {recent.map((id) => {
            const q = bank.byId[id];
            const secMeta = SECTION_META[q.sec];
            return (
              <div
                key={id}
                className="kotoba-glass flex flex-wrap items-baseline gap-3 rounded-[14px] p-3.5 text-sm text-fg"
              >
                <span className="w-28 shrink-0 text-xs font-semibold text-muted">
                  {tagLabel(q.tag)} · {q.sec === "cho" ? `聴解${q.no}` : `Câu ${q.n}`}
                </span>
                <span className="min-w-0 flex-1 leading-relaxed">
                  {q.sec === "cho" ? (
                    <span lang="ja" className="font-jp">
                      聴解 問題{q.no} · {q.q}
                    </span>
                  ) : q.q ? (
                    <Html html={q.q} />
                  ) : (
                    <span className="text-muted">(chỗ trống trong đoạn văn)</span>
                  )}
                </span>
                <span
                  lang="ja"
                  className={cx(
                    "font-jp inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                    secMeta.pill,
                  )}
                >
                  {typeMeta(q.type).jp}
                </span>
              </div>
            );
          })}
        </Panel>
      ) : (
        <EmptyState title="Chưa có câu sai" description="Làm một đề hoặc một phiên luyện để bắt đầu thống kê." />
      )}
    </div>
  );
};
