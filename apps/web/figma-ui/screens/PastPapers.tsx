import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassTabs } from "@/components/liquid-glass";
import {
  ArrowLeft, ArrowRight, BarChart3, ChevronRight, Clock3, ListChecks, Pause, Play, RotateCcw, SlidersHorizontal,
  Trophy, X,
} from "lucide-react";
import { Badge, Button, EmptyState, ProgressBar, Skeleton } from "../components/DesignSystem";
import { formatTime } from "../lib/mappers";
import {
  PAST_SECTIONS, PAST_SECTION_JP, PAST_TYPES, buildBank, buildSessionIds, chunkAt, examHtml, examIds,
  filterPool, imagesOf, instrOf, passageOf, pastMinutes, resolveExam, scoreSession, tabKeyOf, tabsFor, tagLabel, typeMeta,
  type PastBank, type PastQuestion, type PastSection, type PastType, type RawExam, type StatusFilter,
} from "../lib/past-papers";
import { pastActions, usePastStore, type PastSession as Session } from "../lib/past-papers-store";
import {
  BackButton, Modal, PageHeading, Panel, SectionTitle, StatTile, formatDateTime, inputClass,
} from "./study-ui";

/*
 * Đề JLPT các năm (port từ HackKanji src/features/study/past-papers.tsx).
 * Nội dung đề có bản quyền nên KHÔNG nằm trong repo: tạo bằng scripts/jlpt/n2build.py vào apps/web/public/jlpt
 * (gitignore), hoặc đặt NEXT_PUBLIC_JLPT_BASE trỏ tới CDN riêng. Xem docs/guides/jlpt-past-papers.md.
 */
const BASE = (process.env.NEXT_PUBLIC_JLPT_BASE || "/jlpt").replace(/\/$/, "");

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
const partLabel = (p: PastSection | "all") => (p === "all" ? "言語知識・読解・聴解" : PAST_SECTION_JP[p]);
const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");

/* ------------------------------------------------------------------ tải dữ liệu */

type BankState = { status: "loading" } | { status: "missing" } | { status: "ready"; bank: PastBank };
const bankCache = new Map<string, Promise<PastBank | null>>();
let levelsCache: Promise<string[]> | null = null;

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url);
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}
function loadLevels() {
  levelsCache ??= getJson<{ levels: string[] }>(`${BASE}/index.json`).then((d) =>
    (d?.levels ?? []).map((l) => l.toUpperCase()),
  );
  return levelsCache;
}
function loadBank(level: string) {
  const key = level.toUpperCase();
  if (!bankCache.has(key)) {
    bankCache.set(
      key,
      (async () => {
        const lv = `${BASE}/${key.toLowerCase()}`;
        const index = await getJson<{ tags: string[] }>(`${lv}/exams/index.json`);
        if (!index?.tags?.length) return null;
        const exams = (await Promise.all(index.tags.map((t) => getJson<RawExam>(`${lv}/exams/${t}.json`)))).filter(
          (e): e is RawExam => !!e,
        );
        return exams.length ? buildBank(key, exams.map((e) => resolveExam(e, lv))) : null;
      })(),
    );
  }
  return bankCache.get(key)!;
}
function usePastBank(level: string | undefined): BankState {
  const [state, setState] = useState<BankState>({ status: "loading" });
  useEffect(() => {
    let live = true;
    if (!level) {
      setState({ status: "missing" });
      return;
    }
    loadBank(level).then((bank) => {
      if (live) setState(bank ? { status: "ready", bank } : { status: "missing" });
    });
    return () => {
      live = false;
    };
  }, [level]);
  return state;
}
function useLevels() {
  const [levels, setLevels] = useState<string[] | null>(null);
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
    className="bg-surface/90 border border-line"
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

/* ------------------------------------------------------------------ mục trong trang Luyện thi */

export const PastPapersSection: React.FC<{ go: Go }> = ({ go }) => {
  const { levels, shown, loadable, setLevel } = useLevel();
  // Chỉ tải cấp có trong index.json; cấp khác hiện "chưa có đề" mà không gọi mạng.
  const state = usePastBank(loadable);
  const { progress, results, session } = usePastStore();

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <SectionTitle>Đề thi JLPT các năm</SectionTitle>
      <div className="flex flex-wrap gap-2">
        {session && (
          <Button size="sm" iconLeft={<Play className="w-4 h-4" />} onClick={() => go({ kind: "past-session" })}>
            Tiếp tục bài đang làm
          </Button>
        )}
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
  const picker = <LevelPicker levels={ALL_LEVELS} value={shown} onChange={setLevel} />;
  if (levels === null || state.status === "loading") {
    return (
      <section className="flex flex-col gap-4">
        {header}
        {picker}
        <Skeleton className="h-32 w-full" />
      </section>
    );
  }
  if (state.status === "missing") {
    return (
      <section className="flex flex-col gap-4">
        {header}
        {picker}
        {levels.length ? (
          <EmptyState
            title={`Chưa có đề ${shown}`}
            description={`Đề JLPT ${shown} các năm đang được bổ sung. Hiện đã có: ${levels.join(", ")}.`}
          />
        ) : (
          <Missing />
        )}
      </section>
    );
  }

  const { bank } = state;
  const lv = bank.level.toLowerCase();
  const done = bank.list.filter((q) => progress[q.id]);
  const right = done.filter((q) => progress[q.id][0]).length;
  const years = [...new Set(bank.tags.map((tag) => tag.slice(0, 4)))].sort().reverse();
  const start = (tag: string, part: PastSection | "all") => {
    pastActions.start({
      level: bank.level,
      title: `${bank.level} ${tagLabel(tag)} · ${partLabel(part)}`,
      sub: "Làm hết rồi chấm",
      mode: "exam",
      ids: examIds(bank, tag, part),
      minutes: pastMinutes(bank.level, part),
      resultKey: `${lv}|${tag}|${part}`,
    });
    go({ kind: "past-session" });
  };
  return (
    <section className="flex flex-col gap-4">
      {header}
      <div className="flex flex-wrap items-center gap-3">
        {picker}
        <p className="text-sm text-muted">
          {bank.tags.length} đề · {bank.list.length} câu, làm theo từng phần hoặc cả bài.
        </p>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <StatTile label="Đã làm" value={`${done.length}/${bank.list.length}`} />
        <StatTile label="Tỉ lệ đúng" value={`${done.length ? Math.round((right / done.length) * 100) : 0}%`} />
        <StatTile label="Đang sai" value={done.length - right} />
      </div>
      {years.map((year) => (
        <div key={year}>
          <h3 className="mb-2 mt-2 text-sm font-semibold text-muted">{year}</h3>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {bank.tags
              .filter((tag) => tag.startsWith(year))
              .reverse()
              .map((tag) => {
                const parts = PAST_SECTIONS.filter((p) => bank.list.some((q) => q.tag === tag && q.sec === p));
                const full = results[`${lv}|${tag}|all`];
                return (
                  <Panel key={tag} className="p-4 flex flex-col gap-3">
                    <div className="flex items-baseline justify-between">
                      <p className="text-xl font-bold text-fg">{tagLabel(tag)}</p>
                      <span className="text-xs text-muted">
                        {bank.list.filter((q) => q.tag === tag).length} câu
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {parts.map((p) => {
                        const r = results[`${lv}|${tag}|${p}`];
                        const pct = r ? Math.round((r[0] / r[1]) * 100) : null;
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => start(tag, p)}
                            className="rounded-[8px] border border-line bg-elevated/60 px-1 py-2 text-center cursor-pointer hover:border-brand/50"
                          >
                            <span lang="ja" className="font-jp block text-xs font-bold text-fg">
                              {PAST_SECTION_JP[p]}
                            </span>
                            <span
                              className={cx(
                                "text-[11px] tabular-nums",
                                pct === null ? "text-muted" : pct >= 60 ? "text-success" : "text-danger",
                              )}
                            >
                              {pct === null ? "—" : `${pct}%`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      fullWidth
                      iconLeft={<Clock3 className="w-4 h-4" />}
                      onClick={() => start(tag, "all")}
                    >
                      Cả bài · {pastMinutes(bank.level, "all")} phút{full ? ` · ${Math.round((full[0] / full[1]) * 100)}%` : ""}
                    </Button>
                  </Panel>
                );
              })}
          </div>
        </div>
      ))}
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
      return { key, correct, total, at, title: `${lv.toUpperCase()} · ${tagLabel(tag)}`, part: part as PastSection | "all" };
    })
    .sort((a, b) => b.at - a.at);
  return (
    <Panel className="p-5 flex flex-col gap-2">
      <h2 className="md-title-large md-em text-ink">Đề thi JLPT các năm</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted py-4">Chưa có bài nào. Chọn một đề ở trang Luyện thi JLPT để bắt đầu.</p>
      ) : (
        <div className="divide-y divide-line">
          {rows.map((row) => {
            const pct = row.total ? Math.round((row.correct / row.total) * 100) : 0;
            return (
              <div key={row.key} className="flex flex-wrap items-center gap-4 py-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-fg">
                    {row.title} ·{" "}
                    <span lang="ja" className="font-jp">
                      {partLabel(row.part)}
                    </span>
                  </p>
                  <p className="text-xs text-muted">{formatDateTime(row.at)}</p>
                </div>
                <span className="font-mono text-lg font-bold text-fg">
                  {row.correct}/{row.total}
                </span>
                <span className={cx("text-sm font-semibold tabular-nums", pct >= 60 ? "text-success" : "text-danger")}>
                  {pct}%
                </span>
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
  const state = usePastBank(session?.level);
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
  if (state.status === "missing") {
    return (
      <div className={wrapper}>
        {back}
        <Missing />
      </div>
    );
  }
  return <Runner bank={state.bank} session={session} wrapper={wrapper} go={go} />;
};

const Runner: React.FC<{ bank: PastBank; session: Session; wrapper: string; go: Go }> = ({
  bank,
  session,
  wrapper,
  go,
}) => {
  const ids = useMemo(() => session.ids.filter((id) => bank.byId[id]), [session.ids, bank]);
  const tabs = useMemo(() => tabsFor(bank, ids), [bank, ids]);
  const tab = tabs.find((x) => x.key === session.tab) ?? tabs[0];
  const [confirm, setConfirm] = useState(false);
  const [quitOpen, setQuitOpen] = useState(false);
  const [gridOpen, setGridOpen] = useState(false);
  const shown = (id: string) => session.graded || (session.mode === "instant" && session.answers[id] !== undefined);
  const listenTags = [
    ...new Set(tab?.ids.filter((id) => bank.byId[id].sec === "cho").map((id) => bank.byId[id].tag) ?? []),
  ];
  const hasListening = ids.some((id) => bank.byId[id].sec === "cho");
  const playerTag = listenTags[0];
  const answered = ids.filter((id) => session.answers[id] !== undefined).length;
  const score = scoreSession(bank, ids, session.answers);
  const doGrade = useCallback(() => {
    pastActions.grade(bank.byId);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [bank]);
  const multiSection = new Set(tabs.map((y) => y.sec)).size > 1;

  const jump = (id: string) => {
    const key = tabKeyOf(bank, ids, bank.byId[id]);
    if (key !== tab?.key) pastActions.setTab(key);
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
      pastActions.setTab(tabs[i].key);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };
  const retryWrong = () => {
    const wrong = ids.filter((id) => session.answers[id] !== bank.byId[id].a);
    const units = new Set(wrong.map((id) => bank.byId[id].unit));
    pastActions.start({
      level: bank.level,
      title: "Làm lại câu sai",
      sub: session.title,
      mode: "instant",
      ids: ids.filter((id) => units.has(bank.byId[id].unit)),
    });
  };
  const leave = () => {
    pastActions.quit();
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
      blocks.push(
        <div key={`m-${mk}`} className="mt-7 first:mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b-2 border-fg pb-2">
          <span lang="ja" className="font-jp text-lg font-bold text-fg">
            {q.sec === "cho" ? "聴解 " : ""}問題{q.no}
          </span>
          <Html className="w-full min-w-0 text-sm sm:w-auto sm:flex-1 text-fg" html={instrOf(bank, q)} />
          <span className="text-xs font-semibold text-muted">
            {tagLabel(q.tag)} · {typeLabel[q.type]}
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
        onPick={(k) => pastActions.answer(id, k, q.a)}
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-ink">{session.sub}</p>
          <h1 lang="ja" className="font-jp mt-1 text-xl sm:text-2xl font-bold text-ink">
            {session.title}
          </h1>
        </div>
        <Button
          variant="ghost"
          size="sm"
          iconLeft={<X className="w-4 h-4" />}
          onClick={() => (session.graded ? leave() : setQuitOpen(true))}
        >
          Thoát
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
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="min-w-0">
          {hasListening && playerTag && bank.exams[playerTag].listen && (
            <Player key={playerTag} tag={playerTag} level={bank.level} listen={bank.exams[playerTag].listen!} />
          )}
          <nav aria-label="Các phần" className="flex flex-wrap items-center gap-1.5 border-b border-line py-3">
            {tabs.map((x, i) => (
              <span key={x.key} className="contents">
                {(i === 0 || tabs[i - 1].sec !== x.sec) && multiSection && (
                  <span lang="ja" className="font-jp ml-1 first:ml-0 text-[11px] font-bold text-muted">
                    {PAST_SECTION_JP[x.sec]}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => pastActions.setTab(x.key)}
                  aria-pressed={x.key === tab?.key}
                  className={cx(
                    "font-jp rounded-full border px-3 py-1 text-sm font-semibold cursor-pointer",
                    x.key === tab?.key ? "border-brand bg-brand-tint text-on-brand-tint" : "border-line bg-surface text-fg",
                  )}
                >
                  {x.label}
                </button>
              </span>
            ))}
          </nav>
          <div>{blocks}</div>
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
        <aside className="fixed inset-x-0 bottom-16 z-40 max-h-[60vh] overflow-auto rounded-t-[16px] border border-line bg-surface p-4 shadow-lg lg:sticky lg:top-24 lg:z-auto lg:max-h-[calc(100vh-7rem)] lg:rounded-[16px] lg:shadow-none self-start">
          <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-stretch">
            <Timer
              session={session}
              onStart={() => pastActions.setTimer(Date.now() + (session.minutes ?? 30) * 60_000)}
              onStop={() => pastActions.setTimer(null)}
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
                <p lang="ja" className="font-jp mb-1.5 text-xs font-bold text-fg">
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
                          "h-8 rounded-[6px] border text-xs font-semibold tabular-nums cursor-pointer",
                          show
                            ? a === q.a
                              ? "border-success bg-success text-canvas"
                              : "border-danger bg-danger text-canvas"
                            : a !== undefined
                              ? "border-brand bg-brand text-on-brand"
                              : "border-line bg-canvas text-fg",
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
      <div className="h-28 lg:hidden" />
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
      {quitOpen && (
        <Modal
          title="Thoát bài?"
          description="Bỏ bài đang làm? Các câu đã trả lời trong bài này sẽ không được chấm."
          onClose={() => setQuitOpen(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setQuitOpen(false)}>
                Hủy
              </Button>
              <Button variant="destructive" onClick={leave}>
                Thoát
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
    className="pp-passage font-jp mt-2 rounded-[12px] border border-line bg-surface p-4 sm:p-5 text-[15.5px] leading-8 text-fg"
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
  return (
    <div id={`pq-${q.id}`} className="scroll-mt-28 border-b border-line py-4 last:border-b-0">
      <div className="flex items-start gap-3">
        <span className="min-w-[2.2rem] pt-1 text-sm font-bold text-brand-ink" lang={listening ? "ja" : undefined}>
          {listening ? q.q.replace(" · ", " ") : q.n}
        </span>
        <div className="min-w-0 flex-1">
          {listening ? (
            crops ? (
              <div className="max-w-xl overflow-hidden rounded-[12px] border border-line bg-white">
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
            <p className="text-base sm:text-lg leading-8 text-fg">
              <Html html={q.q || `[${q.n}]`} />
            </p>
          )}
          <div
            role="radiogroup"
            aria-label={listening ? q.q : `Câu ${q.n}`}
            className={cx(
              "mt-3 gap-2",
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
                    "flex items-start gap-2.5 rounded-[12px] border p-3 text-left cursor-pointer disabled:cursor-default",
                    listening && "min-w-12 justify-center px-4",
                    tone === "sel" && "border-brand bg-brand-tint",
                    tone === "right" && "border-success bg-success-tint",
                    tone === "wrong" && "border-danger bg-danger-tint",
                    !tone && "border-line bg-surface hover:border-brand/40",
                  )}
                >
                  <span
                    className={cx(
                      "text-sm font-bold",
                      tone === "right" ? "text-success" : tone === "wrong" ? "text-danger" : tone === "sel" ? "text-brand-ink" : "text-muted",
                    )}
                  >
                    {k}
                  </span>
                  {!listening && <Html className="text-[15px] text-fg" html={o} />}
                </button>
              );
            })}
          </div>
          {show && (
            <p className="mt-2 text-sm text-fg">
              <span
                className={cx(
                  "mr-2 rounded-full px-2 py-0.5 text-xs font-bold",
                  pick === q.a ? "bg-success-tint text-success" : "bg-danger-tint text-on-danger-tint",
                )}
              >
                {pick === q.a ? "Đúng" : pick ? "Sai" : "Chưa trả lời"}
              </span>
              Đáp án đúng: <b>{q.a}</b>
              <span className="ml-2 text-xs text-muted">
                {tagLabel(q.tag)} · 問題{q.no}
              </span>
            </p>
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
  return (
    <Panel className="p-5 sm:p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <span className="w-14 h-14 rounded-[16px] bg-brand-tint text-on-brand-tint flex items-center justify-center">
          <Trophy className="w-7 h-7" />
        </span>
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-muted">Kết quả</p>
          <p className="text-3xl font-bold tabular-nums text-fg">
            {s.correct}
            <span className="text-base font-medium text-muted">
              {" "}
              / {s.total} · {s.percent}%
            </span>
          </p>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {s.byType.map((x) => (
          <div key={x.type} className="rounded-[12px] border border-line p-3 flex flex-col gap-2">
            <div className="flex justify-between gap-2 text-sm text-fg">
              <span>
                <span lang="ja" className="font-jp font-semibold">
                  {typeMeta(x.type).jp}
                </span>{" "}
                · <span className="text-muted">{typeLabel[x.type]}</span>
              </span>
              <span className="tabular-nums font-semibold">
                {x.correct}/{x.total}
              </span>
            </div>
            <ProgressBar percent={Math.round((x.correct / x.total) * 100)} />
          </div>
        ))}
      </div>
      <p className="text-xs text-muted">
        Đáp án hiện dưới từng câu; ô số bên phải tô xanh (đúng) hoặc đỏ (sai). Câu sai được lưu vào mục Câu sai &
        thống kê.
      </p>
      <div className="flex flex-wrap gap-2">
        {onRetryWrong && (
          <Button iconLeft={<RotateCcw className="w-4 h-4" />} onClick={onRetryWrong}>
            Làm lại các câu sai
          </Button>
        )}
        <Button variant="secondary" onClick={onBack}>
          Luyện thi JLPT
        </Button>
      </div>
    </Panel>
  );
};

const Timer: React.FC<{ session: Session; onStart: () => void; onStop: () => void; onExpire: () => void }> = ({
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
    if (session.timerEnd && now >= session.timerEnd && !session.graded) onExpire();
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
        "flex items-center gap-3 rounded-[12px] border px-3 py-2",
        left < 300 ? "border-danger bg-danger-tint text-on-danger-tint" : "border-line bg-canvas text-fg",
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
    <div className="kotoba-glass kotoba-glass-chrome sticky top-0 z-30 border-x-0 border-t-0 py-2">
      <div className="flex flex-wrap items-center gap-3 rounded-[16px] border border-line bg-surface p-3">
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
          <div className="flex justify-between text-xs">
            <span lang="ja" className="font-jp font-bold text-brand-ink">
              聴解 {tagLabel(tag)}
            </span>
            <span className="tabular-nums text-muted">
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
          <GlassButtonGroup aria-label="Tua âm thanh" size="sm" material="tinted" className="bg-surface text-fg border border-line">
            {[-10, -5, 5].map((d) => (
              <GlassButtonGroupItem key={d} onClick={() => seek(time + d)}>
                {d > 0 ? `+${d}` : `−${-d}`}s
              </GlassButtonGroupItem>
            ))}
          </GlassButtonGroup>
          <select
            aria-label="Tốc độ"
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
            className="min-h-9 rounded-[8px] border border-line bg-surface px-2 text-sm text-fg"
          >
            {[0.8, 0.9, 1, 1.1, 1.25].map((r) => (
              <option key={r} value={r}>
                {r}×
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ luyện tùy chỉnh */

export const PastCustom: React.FC<{ wrapper: string; go: Go }> = ({ wrapper, go }) => {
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
    <div className="inline-flex flex-wrap gap-1 rounded-[12px] bg-elevated p-1">
      {items.map(([v, l]) => (
        <button
          key={String(v)}
          type="button"
          aria-pressed={v === value}
          onClick={() => on(v)}
          className={cx(
            "rounded-[8px] px-3 py-1.5 text-sm font-medium cursor-pointer",
            v === value ? "bg-surface text-brand-ink shadow-sm" : "text-muted hover:text-fg",
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
  const begin = () => {
    const ids = buildSessionIds(bank, pool, filter.n, filter.order);
    const name =
      filter.types.length <= 3 ? filter.types.map((x) => typeMeta(x).jp).join("・") : `${filter.types.length} dạng bài`;
    pastActions.start({
      level: bank.level,
      title: `Luyện tùy chỉnh · ${name}`,
      sub: `${filter.kw ? `“${filter.kw}” · ` : ""}${tagLabel(from)}–${tagLabel(to)}`,
      mode: filter.mode,
      ids,
    });
    go({ kind: "past-session" });
  };
  return (
    <div className={`${wrapper} max-w-4xl`}>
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
            return (
              <div key={sec} className="mt-3">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-muted">
                  <span lang="ja" className="font-jp">
                    {PAST_SECTION_JP[sec]}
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
                  {types.map((x) => (
                    <label
                      key={x.type}
                      className={cx(
                        "inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm text-fg",
                        filter.types.includes(x.type) ? "border-brand bg-brand-tint" : "border-line bg-surface",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={filter.types.includes(x.type)}
                        onChange={() => toggle(x.type)}
                      />
                      <span lang="ja" className="font-jp font-medium">
                        {x.jp}
                      </span>
                      <span className="text-muted">{typeLabel[x.type]}</span>
                      <span className="text-xs tabular-nums text-muted">{counts.get(x.type)}</span>
                    </label>
                  ))}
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
          <label className="text-sm font-semibold text-fg">
            Từ đề
            <select
              className={`${inputClass} mt-1.5`}
              value={from}
              onChange={(e) =>
                pastActions.setFilter({ from: e.target.value, ...(e.target.value > to ? { to: e.target.value } : {}) })
              }
            >
              {bank.tags.map((tag) => (
                <option key={tag} value={tag}>
                  {tagLabel(tag)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold text-fg">
            Đến đề
            <select
              className={`${inputClass} mt-1.5`}
              value={to}
              onChange={(e) =>
                pastActions.setFilter({ to: e.target.value, ...(e.target.value < from ? { from: e.target.value } : {}) })
              }
            >
              {bank.tags.map((tag) => (
                <option key={tag} value={tag}>
                  {tagLabel(tag)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="text-sm font-semibold text-fg">
          Từ khóa
          <input
            type="search"
            className={`${inputClass} mt-1.5`}
            value={kw}
            onChange={(e) => setKw(e.target.value)}
            placeholder="ví dụ: ものなら · に沿って · 濃い"
          />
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
  const wrongIds = Object.keys(progress).filter((id) => bank.byId[id] && !progress[id][0]);
  const drill = (ids: string[], title: string) => {
    const units = new Set(ids.map((id) => bank.byId[id].unit));
    pastActions.start({
      level: bank.level,
      title,
      sub: "Câu sai & thống kê",
      mode: "instant",
      ids: bank.list.filter((q) => units.has(q.unit)).map((q) => q.id),
    });
    go({ kind: "past-session" });
  };
  const recent = [...wrongIds].sort((a, b) => progress[b][3] - progress[a][3]).slice(0, 30);
  return (
    <div className={`${wrapper} max-w-4xl`}>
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
      <Panel className="overflow-x-auto">
        <table className="w-full text-sm text-fg">
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th className="p-3">Dạng bài</th>
              <th className="p-3 text-right">Đã làm</th>
              <th className="p-3 text-right">Tỉ lệ đúng</th>
              <th className="p-3 text-right">Đang sai</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {PAST_TYPES.map((x) => {
              const qs = bank.list.filter((q) => q.type === x.type);
              if (!qs.length) return null;
              const done = qs.filter((q) => progress[q.id]);
              const right = done.filter((q) => progress[q.id][0]).length;
              const wrong = wrongIds.filter((id) => bank.byId[id].type === x.type);
              return (
                <tr key={x.type} className="border-b border-line last:border-b-0">
                  <td className="p-3">
                    <span lang="ja" className="font-jp font-semibold">
                      {x.jp}
                    </span>
                    <span className="block text-xs text-muted">{typeLabel[x.type]}</span>
                  </td>
                  <td className="p-3 text-right tabular-nums">
                    {done.length}/{qs.length}
                  </td>
                  <td className="p-3 text-right tabular-nums">
                    {done.length ? `${Math.round((right / done.length) * 100)}%` : "—"}
                  </td>
                  <td className="p-3 text-right tabular-nums">{wrong.length || "—"}</td>
                  <td className="p-3 text-right">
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
        <Panel className="divide-y divide-line">
          {recent.map((id) => {
            const q = bank.byId[id];
            return (
              <div key={id} className="flex flex-wrap items-baseline gap-3 p-3 text-sm text-fg">
                <span className="w-24 shrink-0 text-xs text-muted">
                  {tagLabel(q.tag)} · {q.sec === "cho" ? `聴解${q.no}` : q.n}
                </span>
                <span className="min-w-0 flex-1">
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
                <Badge>{typeMeta(q.type).jp}</Badge>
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
