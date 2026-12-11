import React, { useCallback, useEffect, useRef, useState } from "react";
import { GlassButton } from "@/components/liquid-glass";
import {
  ArrowLeft, ArrowRight, BarChart3, Check, CheckCircle2, ChevronRight, ClipboardCheck, Clock3, History, Play,
  RotateCcw, Target, Trophy,
} from "lucide-react";
import { Badge, Button, EmptyState, ProgressBar } from "../components/DesignSystem";
import { HankoStamp, JLPT_KANJI_META, JlptKanjiWatermark } from "../components/kotoba-visuals";
import type { AppState } from "../components/appState";
import { ApiAttemptResult, ApiExam, ApiExamSection, endpoints } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { formatTime } from "../lib/mappers";
import { ErrorState, GridSkeleton, LoginPrompt } from "./common";
import { PastCustom, PastPapersSection, PastReview, PastSession, type PastView } from "./PastPapers";
import {
  BackButton, LevelBadge, Modal, PageHeading, Panel, SectionTitle, StatTile, formatDateTime, screenWrapper,
  useClock,
} from "./study-ui";

export type ExamView =
  | { kind: "library" }
  | { kind: "exam"; id: string }
  | { kind: "result"; attemptId: string; result?: ApiAttemptResult }
  | { kind: PastView };

const sectionLabel: Record<ApiExamSection, string> = {
  vocabulary: "Từ vựng",
  grammar: "Ngữ pháp",
  reading: "Đọc hiểu",
};

/** Bài đang làm được giữ trong trình duyệt để tải lại trang không mất (giống HackKanji). */
interface ActiveExam {
  examId: string;
  answers: Record<string, number>;
  startedAt: number;
  deadline: number;
}
const activeKey = "cnweb-active-exam-v1";
const readActive = (): ActiveExam | null => {
  try {
    const raw = window.localStorage.getItem(activeKey);
    return raw ? (JSON.parse(raw) as ActiveExam) : null;
  } catch {
    return null;
  }
};
const writeActive = (value: ActiveExam | null) => {
  try {
    if (value) window.localStorage.setItem(activeKey, JSON.stringify(value));
    else window.localStorage.removeItem(activeKey);
  } catch {
    // Bỏ qua khi trình duyệt chặn localStorage.
  }
};

export const ExamsScreen: React.FC<{ state: AppState; isMobile: boolean }> = ({ state, isMobile }) => {
  const [view, setView] = useState<ExamView>({ kind: "library" });
  const wrapper = screenWrapper(isMobile);
  const go = useCallback((next: ExamView) => {
    setView(next);
    window.scrollTo({ top: 0 });
  }, []);

  // Đề các năm chạy hoàn toàn trên trình duyệt nên không cần đăng nhập.
  if (view.kind === "past-session") return <PastSession wrapper={wrapper} go={go} />;
  if (view.kind === "past-custom") return <PastCustom wrapper={wrapper} go={go} />;
  if (view.kind === "past-review") return <PastReview wrapper={wrapper} go={go} />;

  if (!state.isLoggedIn) {
    return (
      <div className={wrapper}>
        <PageHeading title="Luyện thi JLPT" />
        {state.authStatus === "loading" ? (
          <GridSkeleton count={3} />
        ) : (
          <LoginPrompt
            description="Đăng nhập bằng Google để làm đề luyện, xem lịch sử điểm và thống kê phần còn yếu."
            onLogin={state.login}
          />
        )}
        <PastPapersSection go={go} />
      </div>
    );
  }

  switch (view.kind) {
    case "exam":
      return <ExamPage key={view.id} id={view.id} state={state} wrapper={wrapper} go={go} />;
    case "result":
      return <ResultPage attemptId={view.attemptId} initial={view.result} state={state} wrapper={wrapper} go={go} />;
    default:
      return <ExamLibrary state={state} wrapper={wrapper} isMobile={isMobile} go={go} />;
  }
};

/* ------------------------------------------------------------------ Danh sách đề */

const ExamLibrary: React.FC<{ state: AppState; wrapper: string; isMobile: boolean; go: (v: ExamView) => void }> = ({
  wrapper,
  isMobile,
  go,
}) => {
  const exams = useAsync((signal) => endpoints.exams(signal), []);
  const active = typeof window === "undefined" ? null : readActive();
  const data = exams.data;

  return (
    <div className={wrapper}>
      <PageHeading
        title="Luyện thi JLPT"
        subtitle="Đề luyện ngắn có đồng hồ, chấm điểm trên máy chủ, lưu lịch sử theo tài khoản."
        actions={
          active ? (
            <Button iconLeft={<Play className="w-4 h-4" />} onClick={() => go({ kind: "exam", id: active.examId })}>
              Tiếp tục bài đang làm
            </Button>
          ) : undefined
        }
      />

      {exams.error ? (
        <ErrorState error={exams.error} onRetry={exams.reload} />
      ) : !data ? (
        <GridSkeleton count={5} itemClassName="h-40 w-full" />
      ) : (
        <>
          <div className={`grid gap-4 ${isMobile ? "grid-cols-2" : "md:grid-cols-3 xl:grid-cols-5"}`}>
            {data.exams.map((exam, idx) => {
              const meta = JLPT_KANJI_META[exam.level.toUpperCase()];
              return (
                <button
                  key={exam.id}
                  type="button"
                  onClick={() => go({ kind: "exam", id: exam.id })}
                  style={{ "--stagger-i": idx } as React.CSSProperties}
                  className="kotoba-glass kotoba-glass-button kotoba-stagger-item relative overflow-hidden text-left p-5 rounded-[20px] hover:border-brand/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus flex flex-col gap-2"
                >
                  <JlptKanjiWatermark level={exam.level} />
                  <p className="relative z-10 text-xs font-bold tracking-[0.25em] text-muted">
                    JLPT{meta ? ` · ${meta.meaning}` : ""}
                  </p>
                  <p className="relative z-10 text-5xl font-bold text-brand-ink tracking-tight">{exam.level}</p>
                  <p className="relative z-10 text-xs text-muted inline-flex items-center gap-1.5">
                    <ClipboardCheck className="w-3.5 h-3.5" /> {exam.questionCount} câu ·{" "}
                    {Math.round(exam.durationSeconds / 60)} phút
                  </p>
                  <p className="relative z-10 text-xs text-muted">
                    {exam.attempts ? `${exam.attempts} lần · cao nhất ${exam.best}%` : "Chưa làm"}
                  </p>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted">
            Đề mẫu ngắn để làm quen dạng bài, không phải đề JLPT chính thức. Đạt khi đúng từ 60%.
          </p>

          <Panel className="p-5 flex flex-col gap-4" id="exam-statistics">
            <h2 className="md-title-large md-em text-ink inline-flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-brand-ink" /> Thống kê
            </h2>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <StatTile label="Đã làm" value={data.stats.taken} />
              <StatTile label="Đạt" value={`${data.stats.passed}/${data.stats.taken}`} />
              <StatTile label="Trung bình" value={`${data.stats.average}%`} />
              <StatTile label="Cao nhất" value={`${data.stats.best}%`} />
              <StatTile label="Gần nhất" value={data.stats.latest === null ? "—" : `${data.stats.latest}%`} />
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
              <span className="text-sm font-medium text-fg mr-2">Phần cần luyện thêm:</span>
              {data.stats.weakSections.length ? (
                data.stats.weakSections.map((part) => (
                  <Badge key={part.section} tone="brand">
                    {sectionLabel[part.section]} · {part.percent}%
                  </Badge>
                ))
              ) : (
                <span className="text-xs text-muted">Chưa có phần nào dưới 80%.</span>
              )}
            </div>
          </Panel>

          <Panel className="p-5 flex flex-col gap-2">
            <h2 className="md-title-large md-em text-ink inline-flex items-center gap-2">
              <History className="w-5 h-5 text-brand-ink" /> Lịch sử
            </h2>
            {data.attempts.length === 0 ? (
              <p className="text-sm text-muted py-4">Chưa có bài nào. Chọn một đề ở trên để bắt đầu.</p>
            ) : (
              <div className="divide-y divide-line">
                {data.attempts.map((attempt) => (
                  <div key={attempt.id} className="flex flex-wrap items-center gap-4 py-4">
                    <span
                      className={`rounded-full p-2.5 ${attempt.percent >= 60 ? "bg-success-tint text-success" : "bg-brand-tint text-on-brand-tint"}`}
                    >
                      {attempt.percent >= 60 ? <CheckCircle2 className="w-5 h-5" /> : <Target className="w-5 h-5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-fg">Đề luyện {attempt.level}</p>
                      <p className="text-xs text-muted">
                        {formatDateTime(attempt.completedAt)} · {formatTime(attempt.durationSeconds)}
                        {attempt.timedOut ? " · hết giờ" : ""}
                      </p>
                    </div>
                    <span className="font-mono text-lg font-bold text-fg">
                      {attempt.correct}/{attempt.total}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      iconRight={<ChevronRight className="w-4 h-4" />}
                      onClick={() => go({ kind: "result", attemptId: attempt.id })}
                    >
                      Xem kết quả
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </>
      )}

      <PastPapersSection go={go} />
    </div>
  );
};

/* ------------------------------------------------------------------ Giới thiệu & làm bài */

const ExamPage: React.FC<{ id: string; state: AppState; wrapper: string; go: (v: ExamView) => void }> = ({
  id,
  state,
  wrapper,
  go,
}) => {
  const exam = useAsync((signal) => endpoints.exam(id, signal), [id]);
  const [active, setActive] = useState<ActiveExam | null>(() =>
    typeof window === "undefined" ? null : readActive(),
  );
  const [replaceOpen, setReplaceOpen] = useState(false);

  const start = (data: ApiExam) => {
    const now = Date.now();
    const next = { examId: data.id, answers: {}, startedAt: now, deadline: now + data.durationSeconds * 1000 };
    writeActive(next);
    setActive(next);
    setReplaceOpen(false);
  };

  if (exam.error) {
    return (
      <div className={wrapper}>
        <BackButton label="Luyện thi JLPT" onClick={() => go({ kind: "library" })} />
        <ErrorState error={exam.error} onRetry={exam.reload} />
      </div>
    );
  }
  if (!exam.data) {
    return (
      <div className={wrapper}>
        <GridSkeleton count={2} itemClassName="h-40 w-full" />
      </div>
    );
  }
  const data = exam.data;

  if (active?.examId === data.id) {
    return (
      <ExamRunner
        exam={data}
        active={active}
        state={state}
        wrapper={wrapper}
        onChange={(next) => {
          writeActive(next);
          setActive(next);
        }}
        onDone={(result) => {
          writeActive(null);
          go({ kind: "result", attemptId: result.id, result });
        }}
      />
    );
  }

  return (
    <div className={`${wrapper} max-w-3xl`}>
      <BackButton label="Luyện thi JLPT" onClick={() => go({ kind: "library" })} />
      <Panel className="p-6 sm:p-10 flex flex-col gap-5">
        <div className="flex items-center gap-2">
          <LevelBadge level={data.level} />
          <Badge>Đề mẫu</Badge>
        </div>
        <h1 className="md-headline-medium md-em text-ink">Đề luyện JLPT {data.level}</h1>
        <p className="text-sm leading-7 text-muted">
          Chọn một đáp án cho mỗi câu. Bài tự nộp khi hết giờ. Dùng phím 1–4 để chọn, ←/→ để chuyển câu. Tải lại
          trang vẫn giữ bài đang làm.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <StatTile icon={<ClipboardCheck className="w-5 h-5" />} label="Số câu" value={data.questions.length} />
          <StatTile
            icon={<Clock3 className="w-5 h-5" />}
            label="Thời gian"
            value={`${Math.round(data.durationSeconds / 60)} phút`}
          />
        </div>
        <Button
          size="lg"
          fullWidth
          iconLeft={<Play className="w-4 h-4" />}
          onClick={() => (active ? setReplaceOpen(true) : start(data))}
        >
          Bắt đầu làm bài
        </Button>
      </Panel>
      {replaceOpen && (
        <Modal
          title="Bắt đầu đề mới?"
          description="Bạn đang làm dở một đề khác. Bắt đầu đề này sẽ bỏ bài đang làm."
          onClose={() => setReplaceOpen(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setReplaceOpen(false)}>
                Hủy
              </Button>
              <Button onClick={() => start(data)}>Bắt đầu</Button>
            </>
          }
        />
      )}
    </div>
  );
};

const ExamRunner: React.FC<{
  exam: ApiExam;
  active: ActiveExam;
  state: AppState;
  wrapper: string;
  onChange: (active: ActiveExam) => void;
  onDone: (result: ApiAttemptResult) => void;
}> = ({ exam, active, state, wrapper, onChange, onDone }) => {
  const now = useClock(1000);
  const [index, setIndex] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Tự nộp khi hết giờ chỉ một lần; nếu lỗi mạng, người học bấm "Nộp bài" để thử lại.
  const autoSubmitted = useRef(false);
  const question = exam.questions[index];

  const answer = useCallback(
    (questionId: string, choice: number) => onChange({ ...active, answers: { ...active.answers, [questionId]: choice } }),
    [active, onChange],
  );

  const submit = useCallback(
    async (timedOut: boolean) => {
      if (submitting) return;
      setSubmitting(true);
      setConfirm(false);
      const finished = Math.min(Date.now(), active.deadline);
      try {
        const result = await endpoints.submitAttempt(exam.id, {
          answers: active.answers,
          durationSeconds: Math.max(0, Math.round((finished - active.startedAt) / 1000)),
          timedOut: timedOut || Date.now() >= active.deadline,
        });
        onDone(result);
      } catch (error) {
        state.fail(error);
        setSubmitting(false);
      }
    },
    [active, exam.id, onDone, state, submitting],
  );

  useEffect(() => {
    if (now && now >= active.deadline && !autoSubmitted.current) {
      autoSubmitted.current = true;
      void submit(true);
    }
  }, [now, active.deadline, submit]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        confirm ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (event.target instanceof Element && event.target.closest("input, textarea, [role='dialog']"))
      ) {
        return;
      }
      const option = Number(event.key) - 1;
      if (option >= 0 && option < question.options.length) {
        event.preventDefault();
        answer(question.id, option);
      }
      if (event.key === "ArrowRight") setIndex((i) => Math.min(exam.questions.length - 1, i + 1));
      if (event.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [answer, confirm, exam.questions.length, question]);

  const remaining = Math.max(0, Math.ceil((active.deadline - (now || Date.now())) / 1000));
  const answered = Object.keys(active.answers).length;

  return (
    <div className={wrapper}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <LevelBadge level={exam.level} />
          <h1 className="mt-2 md-title-large md-em text-ink">Đề luyện JLPT {exam.level}</h1>
        </div>
        <div
          className={`kotoba-glass flex items-center gap-3 rounded-[16px] px-4 py-3 ${remaining < 60 ? "border-danger bg-danger-tint text-on-danger-tint" : "text-fg"}`}
        >
          <Clock3 className="w-5 h-5" />
          <div>
            <p className="text-[10px] uppercase tracking-wide">Thời gian còn lại</p>
            <p role="timer" className="font-mono text-2xl font-bold tabular-nums">
              {formatTime(remaining)}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_250px]">
        <Panel className="p-5 sm:p-8">
          <div className="mb-6 flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-brand-ink">
              Câu {index + 1} / {exam.questions.length}
            </span>
            <Badge>{sectionLabel[question.section]}</Badge>
          </div>
          <p lang="ja" className="font-jp whitespace-pre-line text-lg sm:text-xl font-medium leading-9 text-fg">
            {question.prompt}
          </p>
          <div className="mt-8 flex flex-col gap-3" role="radiogroup" aria-label="Các lựa chọn">
            {question.options.map((option, i) => {
              const selected = active.answers[question.id] === i;
              return (
                <GlassButton
                  key={i}
                  material="tinted"
                  size="lg"
                  pull={false}
                  role="radio"
                  aria-checked={selected}
                  onClick={() => answer(question.id, i)}
                  className={`w-full !h-auto min-h-14 !justify-start rounded-[14px] p-4 text-left whitespace-normal font-normal ${selected ? "kotoba-glass-selected border-brand bg-brand-tint text-on-brand-tint" : "text-fg"}`}
                >
                  <span className="flex w-full items-center gap-4">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-xs font-bold ${selected ? "bg-brand text-on-brand" : "bg-elevated text-muted"}`}
                    >
                      {i + 1}
                    </span>
                    <span lang="ja" className="font-jp text-base text-fg">
                      {option}
                    </span>
                    {selected && <Check className="ml-auto w-4 h-4 text-brand-ink shrink-0" />}
                  </span>
                </GlassButton>
              );
            })}
          </div>
          <div className="mt-8 flex justify-between gap-3 border-t border-line pt-5">
            <Button
              variant="secondary"
              disabled={index === 0}
              iconLeft={<ArrowLeft className="w-4 h-4" />}
              onClick={() => setIndex((i) => i - 1)}
            >
              Câu trước
            </Button>
            {index < exam.questions.length - 1 ? (
              <Button iconRight={<ArrowRight className="w-4 h-4" />} onClick={() => setIndex((i) => i + 1)}>
                Câu sau
              </Button>
            ) : (
              <Button iconRight={<Check className="w-4 h-4" />} onClick={() => setConfirm(true)}>
                Nộp bài
              </Button>
            )}
          </div>
        </Panel>
        <aside>
          <Panel className="p-5 lg:sticky lg:top-24 flex flex-col gap-3">
            <h2 className="font-semibold text-fg">Câu hỏi</h2>
            <p className="text-xs text-muted">
              Đã trả lời {answered}/{exam.questions.length}
            </p>
            <ProgressBar percent={Math.round((answered / exam.questions.length) * 100)} />
            <div className="grid grid-cols-5 gap-2 my-2">
              {exam.questions.map((q, i) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`Câu ${i + 1}`}
                  aria-current={i === index ? "step" : undefined}
                  className={`kotoba-glass-control kotoba-glass-button aspect-square min-h-10 rounded-[8px] text-sm font-semibold cursor-pointer ${i === index ? "bg-brand text-on-brand" : active.answers[q.id] !== undefined ? "border-success/40 bg-success-tint text-success" : "text-fg"}`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <Button fullWidth loading={submitting} disabled={submitting} onClick={() => setConfirm(true)}>
              Nộp bài
            </Button>
          </Panel>
        </aside>
      </div>
      {confirm && (
        <Modal
          title="Nộp bài?"
          description={`Bạn đã trả lời ${answered}/${exam.questions.length} câu.`}
          onClose={() => setConfirm(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirm(false)}>
                Làm tiếp
              </Button>
              <Button onClick={() => void submit(false)}>Nộp bài</Button>
            </>
          }
        />
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ Kết quả */

const ResultPage: React.FC<{
  attemptId: string;
  initial?: ApiAttemptResult;
  state: AppState;
  wrapper: string;
  go: (v: ExamView) => void;
}> = ({ attemptId, initial, wrapper, go }) => {
  const loaded = useAsync((signal) => endpoints.attempt(attemptId, signal), [attemptId], !initial);
  const result = initial ?? loaded.data;
  if (loaded.error) {
    return (
      <div className={wrapper}>
        <BackButton label="Luyện thi JLPT" onClick={() => go({ kind: "library" })} />
        <ErrorState error={loaded.error} onRetry={loaded.reload} />
      </div>
    );
  }
  if (!result) {
    return (
      <div className={wrapper}>
        <GridSkeleton count={2} itemClassName="h-40 w-full" />
      </div>
    );
  }
  return (
    <div className={`${wrapper} max-w-4xl`}>
      <BackButton label="Luyện thi JLPT" onClick={() => go({ kind: "library" })} />
      <Panel className="relative overflow-hidden p-6 sm:p-9 flex flex-col items-center text-center gap-3">
        {result.passed && (
          <div className="absolute top-5 right-5 sm:top-7 sm:right-8 pointer-events-none">
            <HankoStamp text="合格" size={76} animated />
          </div>
        )}
        <span className="w-16 h-16 rounded-[16px] bg-brand-tint text-on-brand-tint flex items-center justify-center">
          <Trophy className="w-8 h-8" />
        </span>
        <p className="text-xs font-semibold uppercase tracking-widest text-muted">Kết quả · {result.level}</p>
        <h1 className="md-headline-small md-em text-ink">
          {result.passed ? "Đạt! Tiếp tục giữ phong độ nhé." : "Chưa đạt, ôn thêm rồi thử lại nhé."}
        </h1>
        <p className="text-6xl font-bold text-brand-ink">
          {result.percent}
          <span className="text-2xl">%</span>
        </p>
        <p className="font-semibold text-fg">
          Đúng {result.correct}/{result.total} câu · {formatTime(result.durationSeconds)}
          {result.timedOut ? " · hết giờ" : ""}
        </p>
        <div className="mt-4 grid w-full gap-3 sm:grid-cols-3">
          {(Object.keys(sectionLabel) as ApiExamSection[]).map((section) => {
            const part = result.sections[section];
            return (
              <div key={section} className="kotoba-glass rounded-[14px] p-4 text-left">
                <p className="text-xs text-muted">{sectionLabel[section]}</p>
                <p className="mt-1 text-xl font-bold text-fg">
                  {part.correct}/{part.total}
                </p>
                <ProgressBar percent={part.total ? Math.round((part.correct / part.total) * 100) : 0} />
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <Button
            iconLeft={<RotateCcw className="w-4 h-4" />}
            onClick={() => go({ kind: "exam", id: result.examId })}
          >
            Làm lại
          </Button>
          <Button variant="secondary" onClick={() => go({ kind: "library" })}>
            Danh sách đề
          </Button>
        </div>
      </Panel>

      <SectionTitle>Xem lại đáp án</SectionTitle>
      {result.review.map((question, i) => {
        const correct = question.answer === question.correct;
        return (
          <Panel key={question.id} className="p-5 sm:p-6 flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-sm font-bold ${correct ? "bg-success-tint text-success" : "bg-danger-tint text-on-danger-tint"}`}
              >
                {i + 1}
              </span>
              <p lang="ja" className="font-jp text-base leading-8 text-fg whitespace-pre-line">
                {question.prompt}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className={`rounded-[12px] p-4 text-sm ${correct ? "bg-success-tint" : "bg-danger-tint"}`}>
                <p className="text-xs text-muted">Bạn chọn</p>
                <p lang="ja" className="font-jp mt-1 text-fg">
                  {question.answer === null ? "Chưa trả lời" : question.options[question.answer]}
                </p>
              </div>
              <div className="rounded-[12px] bg-success-tint p-4 text-sm">
                <p className="text-xs text-success">Đáp án đúng</p>
                <p lang="ja" className="font-jp mt-1 text-fg">
                  {question.options[question.correct]}
                </p>
              </div>
            </div>
            <p className="text-sm leading-7 text-muted">{question.explanation}</p>
          </Panel>
        );
      })}
      {result.review.length === 0 && <EmptyState title="Không có câu hỏi" description="Đề này đã thay đổi." />}
    </div>
  );
};
