import React, { useMemo } from "react";
import { ArrowRight, Flame, Play } from "lucide-react";
import { GlassButton } from "@/components/liquid-glass";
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
import type { AppState } from "../components/appState";
import { endpoints } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { checkpointEpisode, formatTime, toEpisode, toSeries, toTranscript } from "../lib/mappers";
import { ErrorState, GridSkeleton } from "./common";

export const HomeScreen: React.FC<{ state: AppState; isMobile: boolean }> = ({ state, isMobile }) => {
  const series = useAsync((signal) => endpoints.series(signal), []);
  const recent = useAsync((signal) => endpoints.episodes(new URLSearchParams({ page: "1" }), signal), []);

  const checkpoint = state.checkpoints[0];
  const focus = useMemo(() => {
    if (checkpoint) return checkpointEpisode(checkpoint);
    const pick = recent.data?.episodes.find((item) => state.isLoggedIn || item.visibility === "SAMPLE");
    return pick ? toEpisode(pick) : null;
  }, [checkpoint, recent.data, state.isLoggedIn]);

  const dashboard = useAsync((signal) => endpoints.dashboard(signal), [], state.isLoggedIn);
  const detail = useAsync((signal) => endpoints.episode(focus!.id, signal), [focus?.id], Boolean(focus));
  const sampleCue = detail.data?.cues.find((cue) => cue.translation) ?? detail.data?.cues[0];
  const sample = sampleCue ? toTranscript(sampleCue) : null;
  const thumbnail = focus?.thumbnail || detail.data?.thumbnailUrl || "";
  const resumeSeconds = focus?.lastWatchedSecond ?? 0;
  const containerPad = isMobile ? "p-4" : "p-6";

  const inProgress = state.checkpoints.slice(1).map(checkpointEpisode);

  const hero = focus ? (
    <section
      aria-labelledby="continue-title"
      className={`grid gap-6 items-center ${isMobile ? "grid-cols-1" : "lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]"}`}
    >
      <div className="flex flex-col gap-4 order-last lg:order-first">
        <p className="text-sm text-muted">
          {resumeSeconds > 0 ? "Tiếp tục học" : "Bắt đầu học"}
          {focus.seriesTitle ? ` · ${focus.seriesTitle}` : ""}
        </p>
        <h1 id="continue-title" className="md-headline-large md-em text-ink">
          {focus.number > 0 ? `Tập ${focus.number}: ` : ""}
          {focus.title}
        </h1>

        {sample && (
          <figure className="border-l-2 border-brand pl-4 flex flex-col gap-1">
            <RubyText
              segments={sample.segments.map((s) => ({ kanji: s.kanji, furigana: s.furigana }))}
              size={isMobile ? "md" : "lg"}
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

        <div className="flex items-center gap-3 flex-wrap">
          <Button
            variant="primary"
            size="lg"
            iconLeft={<Play className="w-4 h-4 fill-current" />}
            onClick={() => state.openEpisode(focus, { startAt: resumeSeconds > 0 ? resumeSeconds : undefined })}
          >
            {resumeSeconds > 0 ? `Xem tiếp từ ${formatTime(resumeSeconds)}` : "Xem ngay"}
          </Button>
          {resumeSeconds > 0 && (
            <Button variant="ghost" size="lg" onClick={() => state.openEpisode(focus, { startAt: 0 })}>
              Xem từ đầu
            </Button>
          )}
        </div>
      </div>

      <div
        role="presentation"
        onClick={() => state.openEpisode(focus, { startAt: resumeSeconds > 0 ? resumeSeconds : undefined })}
        className="group relative block aspect-video w-full overflow-hidden rounded-[16px] border border-line bg-canvas cursor-pointer"
      >
        <Thumb src={thumbnail} />
        <div className="absolute inset-0 flex items-center justify-center bg-black/15 group-hover:bg-black/25 transition-colors">
          <GlassButton
            material="clear"
            size="xl"
            tint={0.12}
            aria-label={`Xem tập ${focus.title}`}
            onClick={(e) => {
              e.stopPropagation();
              state.openEpisode(focus, { startAt: resumeSeconds > 0 ? resumeSeconds : undefined });
            }}
            icon={<Play className="fill-current ml-0.5" />}
            iconPosition="start"
            className="w-16 !px-0"
          />
        </div>
        {focus.duration && (
          <span className="absolute bottom-3 right-3 px-2 py-0.5 rounded-[8px] bg-black/70 text-white text-xs font-mono">
            {focus.duration}
          </span>
        )}
      </div>
    </section>
  ) : recent.loading ? (
    <GridSkeleton count={1} className="grid grid-cols-1" itemClassName="h-56 w-full" />
  ) : recent.error ? (
    <ErrorState error={recent.error} onRetry={recent.reload} />
  ) : (
    <EmptyState
      title="Chưa có tập nào"
      description="Nội dung đang được biên tập. Vui lòng quay lại sau."
    />
  );

  return (
    <div className={`${containerPad} ${isMobile ? "gap-8" : "gap-10"} flex flex-col w-full max-w-[1280px] mx-auto`}>
      {hero}

      {state.isLoggedIn && dashboard.data && (
        <GlassPanel
          variant="surface"
          radius={16}
          className="p-4 items-center justify-between gap-3 transition-transform duration-200 hover:-translate-y-0.5 cursor-pointer"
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
            <span className="w-10 h-10 rounded-full bg-brand-tint text-on-brand-tint flex items-center justify-center">
              <Flame className="w-5 h-5" />
            </span>
            <span>
              <span className="block text-sm font-semibold text-fg">
                Chuỗi {dashboard.data.streak.current} ngày học
              </span>
              <span className="block text-xs text-muted">
                {dashboard.data.totals.due
                  ? `${dashboard.data.totals.due} thẻ đang chờ ôn`
                  : "Không có thẻ đến hạn"}{" "}
                · Xem tiến độ
              </span>
            </span>
          </span>
          <ArrowRight className="w-4 h-4 text-muted" />
        </GlassPanel>
      )}

      {!state.isLoggedIn && state.authStatus !== "loading" && (
        <GlassPanel
          variant="surface"
          radius={16}
          className="p-4 flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <p className="text-sm text-muted">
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
        ) : series.data && series.data.length > 0 ? (
          <div className={`grid gap-4 ${isMobile ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2 xl:grid-cols-4"}`}>
            {series.data.slice(0, 8).map((item) => (
              <ContentCard
                key={item.id}
                series={toSeries(item)}
                onWatch={(chosen) => {
                  state.setSeriesFilter(chosen.slug ?? null);
                  state.navigate("Library");
                }}
              />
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
      <footer className="py-4 text-sm text-muted-fg">
        <a href="/privacy" className="underline">Quyền riêng tư</a>
      </footer>
    </div>
  );
};
