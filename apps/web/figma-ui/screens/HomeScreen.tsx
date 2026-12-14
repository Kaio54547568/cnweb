import React, { useMemo } from "react";
import {
  ArrowRight,
  ClipboardCheck,
  Flame,
  Layers3,
  Mic,
  Play,
  Search,
  Sparkles,
  Subtitles,
} from "lucide-react";
import { GlassButton } from "@/components/liquid-glass";
import { preloadWatch } from "../lib/preload-watch";
import { heroSrcSet } from "../lib/hero-image";
import { GlassPanel } from "../components/GlassPanel";
import {
  Button,
  ContentCard,
  EmptyState,
  EpisodeRow,
  ProgressBar,
  RubyText,
  Thumb,
} from "../components/DesignSystem";
import { ScreentoneAccent } from "../components/kotoba-visuals";
import type { AppState } from "../components/appState";
import { endpoints } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { checkpointEpisode, formatTime, toEpisode, toSeries, toTranscript } from "../lib/mappers";
import { ErrorState, GridSkeleton } from "./common";

type QuickTag = {
  label: string;
  tone: string;
  action: (state: AppState) => void;
};

const QUICK_TAGS: readonly QuickTag[] = [
  {
    label: "#Anime",
    tone: "bg-amber-500/14 text-amber-900 border-amber-400/40 hover:bg-amber-500/22 dark:bg-amber-400/18 dark:text-amber-200 dark:border-amber-400/35",
    action: (s) => { s.setLevelFilter("ALL"); s.setSearchQuery("Anime"); s.setSeriesFilter(null); s.navigate("Library"); },
  },
  {
    label: "#Đời thường",
    tone: "bg-emerald-500/14 text-emerald-900 border-emerald-400/40 hover:bg-emerald-500/22 dark:bg-emerald-400/18 dark:text-emerald-200 dark:border-emerald-400/35",
    action: (s) => { s.setLevelFilter("ALL"); s.setSearchQuery("Đời thường"); s.setSeriesFilter(null); s.navigate("Library"); },
  },
  {
    label: "#Hành động",
    tone: "bg-rose-500/14 text-rose-900 border-rose-400/40 hover:bg-rose-500/22 dark:bg-rose-400/18 dark:text-rose-200 dark:border-rose-400/35",
    action: (s) => { s.setLevelFilter("ALL"); s.setSearchQuery("Hành động"); s.setSeriesFilter(null); s.navigate("Library"); },
  },
  {
    label: "#Du lịch",
    tone: "bg-sky-500/14 text-sky-900 border-sky-400/40 hover:bg-sky-500/22 dark:bg-sky-400/18 dark:text-sky-200 dark:border-sky-400/35",
    action: (s) => { s.setLevelFilter("ALL"); s.setSearchQuery("Du lịch"); s.setSeriesFilter(null); s.navigate("Library"); },
  },
  {
    label: "#Giáo dục",
    tone: "bg-violet-500/14 text-violet-900 border-violet-400/40 hover:bg-violet-500/22 dark:bg-violet-400/18 dark:text-violet-200 dark:border-violet-400/35",
    action: (s) => { s.setLevelFilter("ALL"); s.setSearchQuery("Education"); s.setSeriesFilter(null); s.navigate("Library"); },
  },
  {
    label: "JLPT N5",
    tone: "bg-emerald-600/15 text-emerald-900 border-emerald-500/40 hover:bg-emerald-600/24 dark:bg-emerald-400/20 dark:text-emerald-200",
    action: (s) => { s.setSearchQuery(""); s.setLevelFilter("N5"); s.setSeriesFilter(null); s.navigate("Library"); },
  },
  {
    label: "JLPT N4",
    tone: "bg-sky-600/15 text-sky-900 border-sky-500/40 hover:bg-sky-600/24 dark:bg-sky-400/20 dark:text-sky-200",
    action: (s) => { s.setSearchQuery(""); s.setLevelFilter("N4"); s.setSeriesFilter(null); s.navigate("Library"); },
  },
  {
    label: "JLPT N3",
    tone: "bg-amber-600/15 text-amber-900 border-amber-500/40 hover:bg-amber-600/24 dark:bg-amber-400/20 dark:text-amber-200",
    action: (s) => { s.setSearchQuery(""); s.setLevelFilter("N3"); s.setSeriesFilter(null); s.navigate("Library"); },
  },
  {
    label: "JLPT N2",
    tone: "bg-rose-600/15 text-rose-900 border-rose-500/40 hover:bg-rose-600/24 dark:bg-rose-400/20 dark:text-rose-200",
    action: (s) => { s.setSearchQuery(""); s.setLevelFilter("N2"); s.setSeriesFilter(null); s.navigate("Library"); },
  },
  {
    label: "Luyện thi JLPT",
    tone: "bg-gradient-to-r from-rose-500/18 to-violet-500/18 text-rose-900 border-rose-400/45 hover:from-rose-500/26 hover:to-violet-500/26 dark:text-rose-200 dark:border-rose-400/40",
    action: (s) => s.navigate("Exams"),
  },
];

export const HomeScreen: React.FC<{ state: AppState; isMobile: boolean }> = ({ state, isMobile }) => {
  const series = useAsync((signal) => endpoints.series(signal), [], true, endpoints.peekSeries());
  const recent = useAsync((signal) => endpoints.episodes(new URLSearchParams({ page: "1" }), signal), []);

  const checkpoint = state.checkpoints[0];
  const focus = useMemo(() => {
    if (checkpoint) return checkpointEpisode(checkpoint);
    const pick = recent.data?.episodes.find((item) => state.isLoggedIn || item.visibility === "SAMPLE");
    return pick ? toEpisode(pick) : null;
  }, [checkpoint, recent.data, state.isLoggedIn]);

  const dashboard = useAsync(
    (signal) => endpoints.dashboard(signal),
    [],
    state.isLoggedIn,
    state.isLoggedIn ? endpoints.peekDashboard() : null,
  );
  const detail = useAsync((signal) => endpoints.episodePreview(focus!.id, signal), [focus?.id], Boolean(focus));
  const sampleCue = detail.data?.cues.find((cue) => cue.translation) ?? detail.data?.cues[0];
  const sample = sampleCue ? toTranscript(sampleCue) : null;
  const thumbnail = focus?.thumbnail || detail.data?.thumbnailUrl || "";
  const resumeSeconds = focus?.lastWatchedSecond ?? 0;
  const containerPad = isMobile ? "p-4" : "p-6";

  const playableSeries = useMemo(
    () => (series.data ?? []).filter((item) => item.episodeCount > 0 || Boolean(item.youtubePlaylistId)),
    [series.data],
  );
  const inProgress = state.checkpoints.slice(1).map(checkpointEpisode);

  const openPrimaryVideo = () => {
    if (focus) {
      state.openEpisode(focus, { startAt: resumeSeconds > 0 ? resumeSeconds : undefined });
    } else {
      state.setSeriesFilter(null);
      state.navigate("Library");
    }
  };

  const heroFeatures = [
    {
      label: "Phụ đề Nhật–Việt",
      icon: <Subtitles className="w-3.5 h-3.5" />,
      badge: "bg-rose-500 text-white",
      onClick: openPrimaryVideo,
    },
    {
      label: "Tra từ trực tiếp",
      icon: <Search className="w-3.5 h-3.5" />,
      badge: "bg-sky-500 text-white",
      onClick: openPrimaryVideo,
    },
    {
      label: "Nói theo · Shadowing",
      icon: <Mic className="w-3.5 h-3.5" />,
      badge: "bg-amber-500 text-white",
      onClick: openPrimaryVideo,
    },
    {
      label: "Flashcard SRS",
      icon: <Layers3 className="w-3.5 h-3.5" />,
      badge: "bg-emerald-500 text-white",
      onClick: () => state.navigate("Review"),
    },
    {
      label: "Luyện thi JLPT",
      icon: <ClipboardCheck className="w-3.5 h-3.5" />,
      badge: "bg-violet-500 text-white",
      onClick: () => state.navigate("Exams"),
    },
  ];

  const heroBanner = (
    <section aria-labelledby="kotoba-hero-heading" className="flex flex-col gap-3.5">
      <div
        className={`relative w-full overflow-hidden rounded-[28px] border border-white/60 dark:border-white/15 shadow-[0_14px_38px_-14px_rgba(196,72,48,0.28)] dark:shadow-[0_18px_46px_-14px_rgba(0,0,0,0.65)] ${
          isMobile ? "min-h-[340px]" : "aspect-[21/9] min-h-[340px] max-h-[430px]"
        }`}
      >
        {/* React preloads this high-priority image with its srcSet. The 340px minimum
            height needs 605px of a 16:9 source even when object-cover crops the sides. */}
        <img
          srcSet={heroSrcSet}
          sizes="(max-width: 639px) 605px, (max-width: 767px) calc(100vw - 32px), min(1232px, max(605px, 100vw - 136px))"
          src="/kotoba-hero-puku-960.webp"
          decoding="async"
          fetchPriority="high"
          alt="Linh thú Puku học tiếng Nhật cùng sách, tai nghe và anime trên hiên nhà Nhật lúc hoàng hôn hoa anh đào"
          className="absolute inset-0 w-full h-full object-cover object-center select-none"
        />
        {/* Lớp dịu ánh sáng rất nhẹ ở tâm để chữ nổi bật mà vẫn giữ trọn màu sắc Puku hai bên */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_56%_68%_at_50%_42%,rgba(255,248,238,0.62)_0%,rgba(255,240,224,0.22)_58%,transparent_100%)] dark:bg-[radial-gradient(ellipse_60%_72%_at_50%_42%,rgba(19,17,32,0.52)_0%,rgba(19,17,32,0.18)_62%,transparent_100%)]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-slate-950/45 via-slate-950/15 to-transparent"
        />

        <div className="relative z-10 h-full flex flex-col items-center justify-between text-center px-4 py-5 sm:px-8 sm:py-7 gap-4">
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white/80 dark:bg-slate-900/75 backdrop-blur-md border border-white/75 dark:border-white/20 text-xs font-bold text-[#9c2317] dark:text-amber-200 shadow-xs">
            <Sparkles className="w-3.5 h-3.5 text-[#d9381e] dark:text-amber-300" />
            Kotoba · Học tiếng Nhật cùng Puku
          </span>

          <div className="flex flex-col items-center gap-2 max-w-xl">
            <h1
              id="kotoba-hero-heading"
              className="font-display font-black tracking-tight text-4xl sm:text-5xl lg:text-[3.4rem] leading-none text-[#b91c1c] dark:text-white [text-shadow:0_2px_0_rgba(255,255,255,0.92),0_6px_18px_rgba(185,28,28,0.22)] dark:[text-shadow:0_4px_20px_rgba(0,0,0,0.65)]"
            >
              KOTOBA
            </h1>
            <p className="inline-flex items-center px-4 py-1.5 rounded-full bg-gradient-to-r from-[#d9381e] via-[#e84b26] to-[#f26b2e] text-white font-extrabold text-sm sm:text-base tracking-wide shadow-[0_6px_18px_-4px_rgba(217,56,30,0.55)]">
              HỌC TIẾNG NHẬT ĐA NGỮ CẢNH
            </p>
            <p className="text-xs sm:text-sm font-bold text-[#3d1c16] dark:text-amber-50/95 [text-shadow:0_1px_10px_rgba(255,255,255,0.95)] dark:[text-shadow:0_2px_10px_rgba(0,0,0,0.8)]">
              — Xem video thực tế · Tra từ tức thì · Ôn nhớ tự nhiên —
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 max-w-4xl">
            {heroFeatures.map((feat) => (
              <button
                key={feat.label}
                type="button"
                onClick={feat.onClick}
                className="inline-flex items-center gap-2 pl-1.5 pr-3.5 py-1.5 rounded-full bg-white/86 hover:bg-white dark:bg-slate-900/78 dark:hover:bg-slate-900/92 backdrop-blur-md border border-white/80 dark:border-white/20 text-xs sm:text-[13px] font-bold text-[#1d2230] dark:text-white shadow-[0_4px_12px_-4px_rgba(15,23,42,0.22)] transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer"
              >
                <span className={`w-6 h-6 rounded-full inline-flex items-center justify-center shrink-0 ${feat.badge}`}>
                  {feat.icon}
                </span>
                <span>{feat.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Thanh chủ đề & JLPT đầy màu sắc ngay dưới banner */}
      <div className="flex items-center gap-2 flex-wrap">
        {QUICK_TAGS.map((tag) => (
          <button
            key={tag.label}
            type="button"
            onClick={() => tag.action(state)}
            className={`px-3.5 py-1.5 rounded-full border text-xs sm:text-[13px] font-bold backdrop-blur-sm transition-all duration-150 hover:-translate-y-0.5 cursor-pointer ${tag.tone}`}
          >
            {tag.label}
          </button>
        ))}
      </div>
    </section>
  );

  const continueCard = focus ? (
    <GlassPanel
      variant="surface"
      onPointerEnter={preloadWatch}
      onFocus={preloadWatch}
      radius={24}
      className="relative overflow-hidden p-5 sm:p-6 grid gap-5 items-center lg:grid-cols-[minmax(0,1fr)_340px]"
    >
      <ScreentoneAccent className="absolute -top-2 -right-2 w-48 h-36 opacity-70" />
      <div className="flex flex-col gap-3 min-w-0">
        <div className="flex items-center gap-2 flex-wrap text-sm font-semibold text-muted">
          <span className="px-2.5 py-0.5 rounded-full bg-rose-500/14 text-rose-700 dark:bg-rose-400/20 dark:text-rose-200 text-xs font-bold">
            {resumeSeconds > 0 ? "Tiếp tục học" : "Gợi ý hôm nay"}
          </span>
          {focus.seriesTitle && <span className="text-fg font-semibold">{focus.seriesTitle}</span>}
          <span
            aria-hidden="true"
            lang="ja"
            className="px-2 py-0.5 rounded-full text-[11px] font-jp bg-amber-500/15 text-amber-800 dark:bg-amber-400/20 dark:text-amber-200"
          >
            今日のフレーズ
          </span>
        </div>

        <h2 className="md-headline-small md-em text-ink">
          {focus.number > 0 ? `Tập ${focus.number}: ` : ""}
          {focus.title}
        </h2>

        {sample && (
          <figure className="border-l-3 border-brand pl-3.5 flex flex-col gap-0.5">
            <RubyText
              segments={sample.segments.map((s) => ({ kanji: s.kanji, furigana: s.furigana }))}
              size={isMobile ? "sm" : "md"}
            />
            {sample.vi && <figcaption className="text-sm text-muted">{sample.vi}</figcaption>}
          </figure>
        )}

        {focus.progressPercent > 0 && (
          <div className="max-w-md">
            <ProgressBar
              percent={focus.progressPercent}
              label={`${formatTime(resumeSeconds)} / ${focus.duration}`}
              showValue
            />
          </div>
        )}

        <div className="flex items-center gap-3 flex-wrap pt-0.5">
          <Button
            variant="primary"
            size="md"
            iconLeft={<Play className="w-4 h-4 fill-current" />}
            onClick={() => state.openEpisode(focus, { startAt: resumeSeconds > 0 ? resumeSeconds : undefined })}
          >
            {resumeSeconds > 0 ? `Xem tiếp từ ${formatTime(resumeSeconds)}` : "Xem ngay"}
          </Button>
          {resumeSeconds > 0 && (
            <Button variant="ghost" size="md" onClick={() => state.openEpisode(focus, { startAt: 0 })}>
              Xem từ đầu
            </Button>
          )}
        </div>
      </div>

      <div
        role="presentation"
        data-tour="watch-preview"
        onClick={() => state.openEpisode(focus, { startAt: resumeSeconds > 0 ? resumeSeconds : undefined })}
        className="group relative block aspect-video w-full overflow-hidden rounded-[18px] border border-[var(--glass-border)] shadow-[var(--glass-shadow)] bg-canvas cursor-pointer"
      >
        <Thumb
          src={thumbnail}
          title={focus.title}
          subtitle={focus.seriesTitle || undefined}
          level={focus.level}
          seed={focus.id}
          className="transition-transform duration-300 ease-out group-hover:scale-[1.04]"
        />
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/15 group-hover:bg-slate-950/25 transition-colors">
          <GlassButton
            material="clear"
            size="lg"
            aria-label={`Xem tập ${focus.title}`}
            onClick={(e) => {
              e.stopPropagation();
              state.openEpisode(focus, { startAt: resumeSeconds > 0 ? resumeSeconds : undefined });
            }}
            icon={<Play className="fill-current ml-0.5" />}
            iconPosition="start"
            className="w-14 !px-0 !bg-white/75 dark:!bg-slate-900/70 backdrop-blur-md text-ink dark:text-white"
          />
        </div>
        {focus.duration && (
          <span className="absolute bottom-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-slate-950/70 backdrop-blur-sm border border-white/25 text-white text-xs font-mono">
            {focus.duration}
          </span>
        )}
      </div>
    </GlassPanel>
  ) : recent.loading ? (
    <GridSkeleton count={1} className="grid grid-cols-1" itemClassName="h-44 w-full" />
  ) : recent.error ? (
    <ErrorState error={recent.error} onRetry={recent.reload} />
  ) : null;

  return (
    <div className={`${containerPad} ${isMobile ? "gap-6" : "gap-8"} flex flex-col w-full max-w-[1280px] mx-auto`}>
      {heroBanner}
      {continueCard}

      {state.isLoggedIn && dashboard.data && (
        <GlassPanel
          variant="surface"
          radius={18}
          className="p-4 items-center justify-between gap-3 border-amber-400/35 bg-gradient-to-r from-amber-500/[0.08] via-transparent to-rose-500/[0.08] transition-transform duration-200 hover:-translate-y-0.5 cursor-pointer"
          onClick={() => state.navigate("Progress")}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              state.navigate("Progress");
            }
          }}
        >
          <span className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-full bg-gradient-to-br from-amber-500 to-rose-500 text-white shadow-sm flex items-center justify-center">
              <Flame className="w-5 h-5" />
            </span>
            <span>
              <span className="block text-sm font-bold text-fg">
                Chuỗi {dashboard.data.streak.current} ngày học liên tiếp
              </span>
              <span className="block text-xs text-muted">
                {dashboard.data.totals.due
                  ? `${dashboard.data.totals.due} thẻ đang chờ ôn`
                  : "Không có thẻ đến hạn"}{" "}
                · Xem bảng tiến độ
              </span>
            </span>
          </span>
          <ArrowRight className="w-4 h-4 text-amber-700 dark:text-amber-300" />
        </GlassPanel>
      )}

      {!state.isLoggedIn && state.authStatus !== "loading" && (
        <GlassPanel
          variant="surface"
          radius={18}
          className="p-4 flex-col sm:flex-row sm:items-center justify-between gap-3 border-sky-400/35 bg-gradient-to-r from-sky-500/[0.08] via-transparent to-violet-500/[0.08]"
        >
          <p className="text-sm font-medium text-fg">
            Đăng nhập bằng Google để lưu từ vựng, câu phụ đề và tiến độ xem, học tiếp trên mọi thiết bị.
          </p>
          <Button variant="tonal" size="md" onClick={state.login}>
            Đăng nhập bằng Google
          </Button>
        </GlassPanel>
      )}

      <section className="flex flex-col gap-4" aria-labelledby="series-title">
        <div className="flex items-end justify-between gap-3">
          <h2 id="series-title" className="md-title-large md-em text-ink">
            Khám phá series
          </h2>
          <Button
            variant="ghost"
            size="sm"
            className="max-sm:overflow-clip max-sm:[overflow-clip-margin:8px]"
            iconRight={<ArrowRight className="w-4 h-4" />}
            onClick={() => {
              state.setSeriesFilter(null);
              state.navigate("Library");
            }}
          >
            Xem tất cả
          </Button>
        </div>
        {series.loading ? (
          <GridSkeleton />
        ) : series.error ? (
          <ErrorState error={series.error} onRetry={series.reload} />
        ) : playableSeries.length > 0 ? (
          <div className={`grid gap-4 ${isMobile ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2 xl:grid-cols-4"}`}>
            {playableSeries.slice(0, 8).map((item, idx) => (
              <div
                key={item.id}
                className="kotoba-stagger-item"
                style={{ "--stagger-i": idx } as React.CSSProperties}
              >
                <ContentCard
                  series={toSeries(item)}
                  onWatch={(chosen) => {
                    state.setSeriesFilter(chosen.slug ?? null);
                    state.navigate("Library");
                  }}
                />
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="Chưa có series nào" description="Series sẽ xuất hiện khi có tập được xuất bản." />
        )}
      </section>

      {inProgress.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="progress-title">
          <h2 id="progress-title" className="md-title-large md-em text-ink">
            Đang học dở
          </h2>
          <div className={`grid gap-3 ${isMobile ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-2"}`}>
            {inProgress.map((episode) => (
              <EpisodeRow
                key={episode.id}
                episode={episode}
                onWatch={(chosen) => state.openEpisode(chosen, { startAt: chosen.lastWatchedSecond })}
              />
            ))}
          </div>
        </section>
      )}
      <footer className="py-4 text-sm text-muted">
        <a href="/privacy" className="underline hover:text-ink transition-colors">Quyền riêng tư</a>
      </footer>
    </div>
  );
};
