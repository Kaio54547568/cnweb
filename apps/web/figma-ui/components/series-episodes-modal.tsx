"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, Play, X } from "lucide-react";
import { Badge, Button, EmptyState, EpisodeRow, FilterChip, IconButton, Thumb } from "./DesignSystem";
import { GlassPanel } from "./GlassPanel";
import type { AppState } from "./appState";
import { ApiEpisode, ApiSeries, endpoints } from "../lib/api";
import { checkpointEpisode, toEpisode } from "../lib/mappers";
import { preloadYouTubeApi } from "./YouTubePlayer";
import { ErrorState, GridSkeleton } from "../screens/common";
import { YouTubePlaylist } from "./YouTubePlaylist";

const NARRATIVES = {
  SERIALIZED: "Cốt truyện liên tục",
  EPISODIC: "Tập độc lập",
  MIXED: "Kết hợp",
} as const;

const episodeTitleOrder = new Intl.Collator("vi", { numeric: true });
const isPlayableEpisode = (ep: Pick<ApiEpisode, "videoStatus">) =>
  !ep.videoStatus || ep.videoStatus === "VIDEO_PLAYABLE";

export interface SeriesEpisodesModalProps {
  seriesSlug: string;
  series?: ApiSeries;
  state: AppState;
  onClose: () => void;
}

export const SeriesEpisodesModal: React.FC<SeriesEpisodesModalProps> = ({
  seriesSlug,
  series,
  state,
  onClose,
}) => {
  const [playableOnly, setPlayableOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);
  const [resumeById, setResumeById] = useState<ReadonlyMap<string, number>>(new Map());

  /* Đóng bằng phím Esc và khóa cuộn nền khi popup đang mở */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  /* Tải danh sách tập của series trong 1 request duy nhất (có cache), lọc nhanh theo playableOnly ở client */
  const [allItems, setAllItems] = useState<ApiEpisode[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    endpoints
      .seriesDetail(seriesSlug, controller.signal)
      .then((detail) => {
        if (controller.signal.aborted) return;
        setAllItems(detail.episodes ?? []);
        setLoading(false);
        // Nạp trước tập đầu tiên để khi người dùng bấm mở video gần như tức thì
        const firstPlayable = (detail.episodes ?? []).find(isPlayableEpisode);
        if (firstPlayable) {
          endpoints.prefetchEpisode(firstPlayable.id);
          void preloadYouTubeApi().catch(() => undefined);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err);
        setLoading(false);
      });

    return () => controller.abort();
  }, [seriesSlug, tick]);

  const items = useMemo(
    () => (playableOnly ? allItems.filter(isPlayableEpisode) : allItems),
    [allItems, playableOnly],
  );

  /* Tiến độ xem của các tập trong popup */
  const idsKey = useMemo(() => items.map((item) => item.id).join(","), [items]);
  useEffect(() => {
    if (!state.isLoggedIn || !idsKey) {
      setResumeById(new Map());
      return;
    }
    const controller = new AbortController();
    const ids = idsKey.split(",");
    const chunks = Array.from({ length: Math.ceil(ids.length / 32) }, (_, i) => ids.slice(i * 32, i * 32 + 32));
    Promise.all(chunks.map((chunk) => endpoints.checkpoints(controller.signal, chunk)))
      .then((results) =>
        setResumeById(
          new Map(results.flatMap((result) => result.items.map((cp) => [cp.episodeId, cp.positionMs / 1000] as const))),
        ),
      )
      .catch(() => undefined);
    return () => controller.abort();
  }, [idsKey, state.isLoggedIn]);

  const orderedItems = useMemo(
    () =>
      [...items].sort(
        (left, right) =>
          left.seasonNumber - right.seasonNumber ||
          (left.episodeNumber ?? Infinity) - (right.episodeNumber ?? Infinity) ||
          episodeTitleOrder.compare(left.title, right.title),
      ),
    [items],
  );

  const episodes = useMemo(
    () => orderedItems.map((item) => toEpisode(item, resumeById.get(item.id) ?? 0)),
    [orderedItems, resumeById],
  );

  const latest = useMemo(
    () =>
      series?.animeNarrative
        ? state.checkpoints
            .filter((cp) => cp.seriesSlug === seriesSlug && cp.positionMs > 0)
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
        : undefined,
    [series?.animeNarrative, seriesSlug, state.checkpoints],
  );

  const title = series?.title ?? seriesSlug;
  const subTitle = series ? [series.titleRomaji, series.titleEn].filter(Boolean).join(" · ") : "";

  const handleOpenEpisode = (episode: ReturnType<typeof toEpisode>, startAt?: number) => {
    onClose();
    state.openEpisode(episode, startAt !== undefined ? { startAt } : undefined);
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="kotoba-animate-backdrop fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/35 dark:bg-black/65 backdrop-blur-[4px] p-3 sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="series-popup-title"
        className="kotoba-glass-modal kotoba-animate-modal relative flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-[28px] text-fg"
      >
        {/* ---- Header cố định ---- */}
        <header className="flex items-start justify-between gap-4 border-b border-[var(--glass-border)] px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3.5 min-w-0">
            {series && (
              <div className="hidden sm:block w-24 aspect-video shrink-0 overflow-hidden rounded-[12px] border border-[var(--glass-border)] bg-canvas">
                <Thumb
                  src={series.thumbnailUrl ?? undefined}
                  title={series.title}
                  genre={series.genre}
                  level={series.level}
                  seed={series.slug}
                />
              </div>
            )}
            <div className="min-w-0 flex flex-col gap-1">
              <div className="flex items-center gap-2 flex-wrap">
                {series?.level && <Badge tone="brand">{series.level}</Badge>}
                {series?.genre && <Badge tone="neutral">{series.genre}</Badge>}
                {series?.channel?.name && (
                  <span className="text-xs font-medium text-muted">{series.channel.name}</span>
                )}
              </div>
              <h2 id="series-popup-title" className="md-headline-small md-em text-ink truncate">
                {title}
              </h2>
              {subTitle && <p className="text-sm font-medium text-muted truncate">{subTitle}</p>}
            </div>
          </div>

          <IconButton
            size="sm"
            ariaLabel="Đóng danh sách tập"
            icon={<X className="w-4 h-4" />}
            onClick={onClose}
          />
        </header>

        {/* ---- Nội dung cuộn được ---- */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6 flex flex-col gap-4">
          {series && (
            <div className="flex flex-col items-start gap-2.5 text-sm">
              {series.description && <p className="text-fg leading-relaxed">{series.description}</p>}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs font-medium text-muted">
                {[
                  series.animeNarrative ? NARRATIVES[series.animeNarrative] : null,
                  (series.animeJlpt?.length ?? 0) > 0
                    ? (series.animeJlpt ?? []).join(" / ")
                    : series.level || null,
                  !series.youtubePlaylistId ? `${series.episodeCount} tập xem trong cnweb` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                {series.sourceUrl && (
                  <a
                    href={series.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-focus hover:underline font-semibold"
                  >
                    Kênh YouTube chính thức
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
              {latest && state.isLoggedIn && (
                <Button
                  size="sm"
                  variant="primary"
                  iconLeft={<Play className="w-3.5 h-3.5 fill-current" />}
                  onClick={() => {
                    onClose();
                    state.openEpisode(checkpointEpisode(latest), { startAt: latest.positionMs / 1000 });
                  }}
                >
                  Tiếp tục {latest.title}
                </Button>
              )}
            </div>
          )}

          {/* Bộ lọc khả năng phát */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap gap-2" aria-label="Lọc khả năng phát">
              <FilterChip label="Xem được ngay" selected={playableOnly} onClick={() => setPlayableOnly(true)} />
              <FilterChip label="Tất cả tập đã tìm thấy" selected={!playableOnly} onClick={() => setPlayableOnly(false)} />
            </div>
            {!loading && (
              <span className="text-xs font-medium text-muted">
                {episodes.length} tập
              </span>
            )}
          </div>

          {series?.animeNarrative && series.episodeCount === 0 && (
            <GlassPanel variant="surface" radius={14} className="px-4 py-3 text-sm text-muted" role="status">
              {series.slug === "detective-conan"
                ? "Hiện chưa có tập Conan nào được xác nhận phát trong cnweb."
                : "Hiện chưa có tập nào của bộ này được xác nhận phát trong cnweb."}
            </GlassPanel>
          )}

          {error ? (
            <ErrorState error={error} onRetry={() => setTick((t) => t + 1)} />
          ) : loading ? (
            <GridSkeleton count={3} className="flex flex-col gap-2.5" itemClassName="h-20 w-full" />
          ) : episodes.length === 0 && series?.youtubePlaylistId ? null : episodes.length === 0 ? (
            <EmptyState
              illustration="empty-video"
              title="Chưa có tập phù hợp"
              description={
                playableOnly
                  ? "Thử chuyển sang “Tất cả tập đã tìm thấy” để xem các tập khác."
                  : "Series này hiện chưa có tập nào được xuất bản."
              }
              actionLabel={playableOnly ? "Xem tất cả tập" : undefined}
              onAction={playableOnly ? () => setPlayableOnly(false) : undefined}
            />
          ) : (
            <div className="flex flex-col gap-2.5">
              {episodes.map((episode, index) => {
                const raw = orderedItems[index];
                const showSeasonHeading =
                  Boolean(series?.animeNarrative) &&
                  (index === 0 || orderedItems[index - 1].seasonNumber !== raw.seasonNumber);

                return (
                  <React.Fragment key={episode.id}>
                    {showSeasonHeading && (
                      <h3 className="pt-1 text-xs font-bold uppercase tracking-wide text-ink">
                        Mùa {raw.seasonNumber} theo nguồn
                      </h3>
                    )}
                    {isPlayableEpisode(raw) ? (
                      <div
                        className="cv-row kotoba-stagger-item flex flex-col gap-1"
                        style={{ "--stagger-i": index } as React.CSSProperties}
                      >
                        <EpisodeRow
                          episode={episode}
                          active={state.watch?.episode.id === episode.id}
                          onWatch={(chosen) =>
                            handleOpenEpisode(
                              chosen,
                              chosen.lastWatchedSecond > 0 ? chosen.lastWatchedSecond : undefined,
                            )
                          }
                        />
                        {raw.subtitleStatus && raw.subtitleStatus !== "SUBTITLE_READY" && (
                          <p className="px-2 text-xs text-muted">
                            {raw.subtitleStatus === "SUBTITLE_PENDING"
                              ? "Đang chuẩn bị phụ đề"
                              : "Chưa có phụ đề học tập"}
                          </p>
                        )}
                      </div>
                    ) : (
                      <GlassPanel variant="surface" radius={16} className="cv-row p-3.5 text-sm flex-col gap-1.5">
                        <p className="font-semibold text-fg">
                          {raw.episodeNumber !== null && `Tập ${raw.episodeNumber} · `}
                          {episode.title}
                        </p>
                        {raw.externalMedia ? (
                          <p className="text-muted">Video nguồn bên ngoài · Có học liệu</p>
                        ) : raw.videoStatus === "VIDEO_EXTERNAL_ONLY" && raw.youtubeUrl ? (
                          <a
                            className="inline-flex items-center gap-1 text-focus font-semibold hover:underline w-fit"
                            href={raw.youtubeUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Xem trên YouTube
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        ) : (
                          <p className="text-muted">
                            {raw.videoStatus === "VIDEO_PENDING_VERIFICATION"
                              ? "Đang kiểm chứng khả năng phát"
                              : raw.releaseStatus === "EXPIRED"
                                ? "Đã hết hạn phát hành"
                                : "Video hiện không khả dụng"}
                          </p>
                        )}
                        {raw.canReadTranscript && (
                          <div className="pt-1">
                            <Button size="sm" variant="tonal" onClick={() => handleOpenEpisode(episode)}>
                              Đọc phụ đề
                            </Button>
                          </div>
                        )}
                      </GlassPanel>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          )}

          {series?.youtubePlaylistId && <YouTubePlaylist id={series.youtubePlaylistId} title={series.title} />}
        </div>
      </div>
    </div>,
    document.body,
  );
};
