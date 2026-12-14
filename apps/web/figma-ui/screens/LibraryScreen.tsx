import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { GlassSelect, GlassTabs } from "@/components/liquid-glass";
import { Button, ContentCard, EmptyState, EpisodeRow, FilterChip } from "../components/DesignSystem";
import { GlassPanel } from "../components/GlassPanel";
import { SeriesEpisodesModal } from "../components/series-episodes-modal";
import type { AppState } from "../components/appState";
import { ApiEpisode, endpoints } from "../lib/api";
import { useEpisodeProgress } from "../lib/use-episode-progress";
import { useAsync, useDebounced } from "../lib/hooks";
import { toEpisode, toSeries } from "../lib/mappers";
import { ErrorState, GridSkeleton } from "./common";

const SERIES_PAGE_SIZE = 8;
const NO_EPISODES: ApiEpisode[] = [];
const LEVELS = ["ALL", "N5", "N4", "N3", "N2", "N1"] as const;
const ALL_VALUE = "__ALL__";
const NARRATIVES = { SERIALIZED: "Cốt truyện liên tục", EPISODIC: "Tập độc lập", MIXED: "Kết hợp" };
const EMPTY_FILTERS = { genre: "", channelId: "", narrative: "", maxMinutes: "", visibility: "", learning: "", contentKind: "" };
const RELEASE = {
  VIDEO_PLAYABLE: "Xem ngay trong cnweb",
  VIDEO_EXTERNAL_ONLY: "Chỉ xem trên YouTube",
  VIDEO_PENDING_VERIFICATION: "Chờ xác minh video",
  VIDEO_UNAVAILABLE: "Chưa có tập khả dụng",
};

// Keep filter choices when switching to the player without keeping requests or rows mounted.
export function useLibraryControls() {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [release, setRelease] = useState("");
  const [playableOnly, setPlayableOnly] = useState(false);
  const [expanded, setExpanded] = useState(false);
  return { filters, setFilters, release, setRelease, playableOnly, setPlayableOnly, expanded, setExpanded };
}

export const LibraryScreen: React.FC<{
  state: AppState;
  isMobile: boolean;
  controls: ReturnType<typeof useLibraryControls>;
}> = ({ state, isMobile, controls }) => {
  const { filters, setFilters, release, setRelease, playableOnly, setPlayableOnly, expanded, setExpanded } = controls;
  const rawQuery = state.searchQuery.trim();
  const query = useDebounced(rawQuery, 300);
  const typing = query !== rawQuery;
  const level = state.levelFilter;
  const activeSeriesSlug = state.seriesFilter;

  const series = useAsync((signal) => endpoints.series(signal), [], true, endpoints.peekSeries());
  const options = useAsync((signal) => endpoints.filters(signal), [], true, endpoints.peekFilters());
  const playableSeries = useMemo(
    () => (series.data ?? []).filter((item) => item.episodeCount > 0 || Boolean(item.youtubePlaylistId)),
    [series.data],
  );
  const seriesMap = useMemo(
    () => new Map(playableSeries.map((item) => [item.slug, item])),
    [playableSeries],
  );

  /* Đếm số lượng series theo từng trình độ JLPT trong một lượt duyệt duy nhất */
  const levelCounts = useMemo(() => {
    if (!series.data) return null;
    const counts: Record<string, number> = { ALL: playableSeries.length, N5: 0, N4: 0, N3: 0, N2: 0, N1: 0 };
    for (const item of playableSeries) {
      const seen = new Set<string>();
      if (item.level && item.level in counts) seen.add(item.level);
      for (const lv of item.animeJlpt ?? []) {
        if (lv in counts) seen.add(lv);
      }
      for (const lv of seen) counts[lv] += 1;
    }
    return counts;
  }, [series.data, playableSeries]);

  /* ---- Danh sách tập chung (lọc theo bộ lọc, không bị đổi khi mở pop-up series) ---- */
  const paramsKey = JSON.stringify([query, level, filters, playableOnly]);
  const [pageState, setPageState] = useState({ key: "", page: 1 });
  // Reset even when returning to a previously paginated key (A → B → A).
  if (pageState.key !== paramsKey) setPageState({ key: paramsKey, page: 1 });
  const page = pageState.page;
  const [result, setResult] = useState<{
    key: string; page: number; items: ApiEpisode[]; hasMore: boolean;
  }>();
  const [failure, setFailure] = useState<{ key: string; page: number; error: unknown }>();
  const [tick, setTick] = useState(0);
  const current = !typing && result?.key === paramsKey ? result : undefined;
  const items = current?.items ?? NO_EPISODES;
  const hasMore = current?.hasMore ?? false;
  const error = !typing && failure?.key === paramsKey && failure.page === page ? failure.error : null;
  const loading = !error && current?.page !== page;

  useEffect(() => {
    const controller = new AbortController();
    setFailure(undefined);
    const params = new URLSearchParams({ page: String(page), includeStatus: playableOnly ? "0" : "1" });
    if (query) params.set("q", query);
    if (level !== "ALL") params.set("level", level);
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    endpoints
      .episodes(params, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setResult((prev) => ({
          key: paramsKey, page, hasMore: result.hasMore,
          items: page > 1 && prev?.key === paramsKey ? [...prev.items, ...result.episodes] : result.episodes,
        }));
      })
      .catch((err) => {
        if (!controller.signal.aborted) setFailure({ key: paramsKey, page, error: err });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey, page, tick]);

  const resumeById = useEpisodeProgress(items);
  const episodes = useMemo(
    () => items.map((item) => toEpisode(item, resumeById.get(item.id) ?? 0)),
    [items, resumeById],
  );

  const filteredSeries = useMemo(() => {
    const needle = rawQuery.toLowerCase();
    return playableSeries
      .filter((item) => {
        const matchLevel = level === "ALL" || item.level === level || (item.animeJlpt ?? []).includes(level);
        const matchQuery =
          !needle ||
          [item.title, item.titleRomaji, item.titleEn, item.genre, item.channel?.name].some((value) =>
            value?.toLowerCase().includes(needle),
          );
        return (
          matchLevel &&
          matchQuery &&
          (!filters.genre || item.genre === filters.genre) &&
          (!filters.contentKind ||
            (filters.contentKind === "ANIME"
              ? !!item.animeNarrative
              : item.genre?.toUpperCase() === filters.contentKind)) &&
          (!playableOnly || item.episodeCount > 0 || !!item.youtubePlaylistId) &&
          (!filters.channelId || item.channel?.id === filters.channelId) &&
          (!filters.narrative || item.animeNarrative === filters.narrative) &&
          (!release || item.availability === release)
        );
      })
      .sort(
        (left, right) =>
          Number(Boolean(right.animeNarrative)) - Number(Boolean(left.animeNarrative)) ||
          (left.animeNarrative && right.animeNarrative ? right.episodeCount - left.episodeCount : 0),
      );
  }, [playableSeries, rawQuery, level, filters, playableOnly, release]);

  const seriesKey = JSON.stringify([rawQuery, level, filters, playableOnly, release]);
  const [visible, setVisible] = useState({ key: seriesKey, count: SERIES_PAGE_SIZE });
  const limit = visible.key === seriesKey ? visible.count : SERIES_PAGE_SIZE;

  const selectedSeries = activeSeriesSlug ? seriesMap.get(activeSeriesSlug) : undefined;
  const activeDropdownCount =
    Object.values(filters).filter(Boolean).length + (release ? 1 : 0);
  const hasFilter = level !== "ALL" || rawQuery !== "" || playableOnly || activeDropdownCount > 0;

  const clearFilters = useCallback(() => {
    state.setLevelFilter("ALL");
    state.setSearchQuery("");
    state.setSeriesFilter(null);
    setFilters(EMPTY_FILTERS);
    setRelease("");
    setPlayableOnly(false);
  }, [state]);

  const closeSeriesModal = useCallback(() => {
    state.setSeriesFilter(null);
  }, [state]);

  const filterSelects = useMemo(
    () =>
      [
        ["genre", "Thể loại", (options.data?.genres ?? []).map((genre) => [genre, genre] as const)],
        ["channelId", "Kênh", (options.data?.channels ?? []).map(({ id, name }) => [id, name] as const)],
        ["narrative", "Loại cốt truyện", Object.entries(NARRATIVES)],
        [
          "maxMinutes",
          "Thời lượng tập",
          [
            ["5", "Tối đa 5 phút"],
            ["15", "Tối đa 15 phút"],
            ["30", "Tối đa 30 phút"],
          ],
        ],
        [
          "visibility",
          "Quyền xem tập",
          [
            ["SAMPLE", "Xem thử"],
            ["MEMBER", "Thành viên"],
          ],
        ],
        [
          "learning",
          "Học liệu",
          [
            ["JA", "Có phụ đề Nhật"],
            ["VI", "Có Nhật–Việt"],
            ["FURIGANA", "Có furigana"],
            ["SYNC", "Có thể học đồng bộ"],
          ],
        ],
        [
          "contentKind",
          "Loại nội dung",
          [
            ["ANIME", "Anime"],
            ["PODCAST", "Podcast"],
            ["VLOG", "Vlog"],
            ["DOCUMENTARY", "Tài liệu"],
            ["EDUCATION", "Giáo dục"],
          ],
        ],
      ] as const,
    [options.data],
  );

  const containerPad = isMobile ? "p-4" : "p-6";

  return (
    <div className={`${containerPad} ${isMobile ? "gap-5" : "gap-6"} flex flex-col w-full max-w-[1280px] mx-auto`}>
      <header className="flex flex-col gap-1.5">
        <h1 className="md-headline-medium md-em text-ink">Kho nội dung</h1>
        <p className="text-base font-medium text-muted [overflow-wrap:anywhere]" aria-live="polite">
          {rawQuery && loading && !episodes.length ? "Đang tìm tập…" : rawQuery
            ? `${filteredSeries.length} series và ${episodes.length}${hasMore ? "+" : ""} tập cho “${rawQuery}”`
            : "Video Nhật – Việt có phụ đề đồng bộ, furigana và tra từ"}
        </p>
      </header>

      {/* ---- Thanh lọc trình độ JLPT ---- */}
      <div className="flex items-center gap-3 flex-wrap">
        <GlassTabs
          aria-label="Lọc theo trình độ JLPT"
          size="md"
          value={level}
          onValueChange={(lvl) => state.setLevelFilter(lvl)}
          highlightClassName="bg-tonal text-on-tonal"
          className="flex-wrap"
          options={LEVELS.map((lvl) => {
            const count = levelCounts ? levelCounts[lvl] : undefined;
            return {
              value: lvl,
              label: `${lvl === "ALL" ? "Tất cả" : lvl}${count !== undefined ? ` (${count})` : ""}`,
            };
          })}
        />
        {hasFilter && (
          <Button size="md" variant="ghost" onClick={clearFilters}>
            Xóa bộ lọc
          </Button>
        )}
      </div>

      {/* ---- Bộ lọc chi tiết theo style Liquid Glass ---- */}
      <GlassPanel variant="surface" radius={22} className="p-4 flex-col gap-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            aria-expanded={!isMobile || expanded}
            aria-controls="library-filters"
            disabled={!isMobile}
            onClick={() => setExpanded((open) => !open)}
            className="inline-flex items-center gap-2 min-h-11 md:min-h-0 text-sm font-bold uppercase tracking-wider text-ink"
          >
            <SlidersHorizontal className="w-4 h-4 text-focus" aria-hidden="true" />
            Bộ lọc chi tiết
            {activeDropdownCount > 0 && (
              <span
                key={activeDropdownCount}
                className="kotoba-punch px-2 py-0.5 rounded-full bg-tonal text-on-tonal text-[11px] font-bold"
              >
                {activeDropdownCount}
              </span>
            )}
            {isMobile && <ChevronDown className={expanded ? "rotate-180" : ""} size={16} aria-hidden />}
          </button>
          {activeDropdownCount > 0 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setFilters(EMPTY_FILTERS);
                setRelease("");
              }}
            >
              Đặt lại bộ lọc
            </Button>
          )}
        </div>

        <div
          id="library-filters"
          className={isMobile && !expanded ? "hidden" : "grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3"}
        >
          {filterSelects.map(([key, label, choices]) => (
            <GlassSelect
              key={key}
              label={label}
              size="md"
              value={filters[key] || ALL_VALUE}
              active={Boolean(filters[key])}
              onValueChange={(next) =>
                setFilters((prev) => ({ ...prev, [key]: !next || next === ALL_VALUE ? "" : next }))
              }
              options={[
                { value: ALL_VALUE, label: "Tất cả" },
                ...choices.map(([value, name]) => ({ value, label: name })),
              ]}
            />
          ))}
          <GlassSelect
            label="Xuất bản series"
            size="md"
            value={release || ALL_VALUE}
            active={Boolean(release)}
            onValueChange={(next) => setRelease(!next || next === ALL_VALUE ? "" : next)}
            options={[
              { value: ALL_VALUE, label: "Tất cả" },
              ...Object.entries(RELEASE).map(([value, name]) => ({ value, label: name })),
            ]}
          />
        </div>
      </GlassPanel>

      {/* ---- Series (bấm vào series mở pop-up danh sách tập) ---- */}
      <section className="flex flex-col gap-3" aria-labelledby="series-heading">
        <div className="flex items-baseline justify-between flex-wrap gap-2">
          <h2 id="series-heading" className="md-title-large md-em text-ink">
            Series
          </h2>
          {!series.loading && (
            <button
              type="button"
              className="min-h-11 text-sm font-semibold text-focus underline"
              onClick={() => {
                const heading = document.getElementById("episodes-title");
                heading?.focus({ preventScroll: true });
                heading?.scrollIntoView({ block: "start" });
              }}
            >
              Đến danh sách tập ↓
            </button>
          )}
        </div>
        {series.loading ? (
          <GridSkeleton />
        ) : series.error ? (
          <ErrorState error={series.error} onRetry={series.reload} />
        ) : filteredSeries.length === 0 ? (
          <EmptyState
            illustration="empty-video"
            title="Không có series phù hợp"
            description="Thử chọn trình độ khác hoặc tìm bằng từ khóa ngắn hơn."
            actionLabel="Xóa bộ lọc"
            onAction={clearFilters}
          />
        ) : (
          <div className={`grid gap-4 ${isMobile ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2 xl:grid-cols-4"}`}>
            {filteredSeries.slice(0, limit).map((item, idx) => (
              <article
                key={item.id}
                className="cv-card kotoba-stagger-item flex flex-col gap-2"
                style={{ "--stagger-i": idx } as React.CSSProperties}
              >
                <ContentCard
                  series={toSeries(item)}
                  onWatch={() => state.setSeriesFilter(item.slug)}
                />
                {item.animeNarrative && (
                  <div className="px-1.5 text-xs font-medium text-muted leading-relaxed">
                    <p className="text-fg/90">{[item.titleRomaji, item.titleEn].filter(Boolean).join(" · ")}</p>
                    <p>
                      {NARRATIVES[item.animeNarrative]} ·{" "}
                      {item.youtubePlaylistId
                        ? "Danh sách phát YouTube"
                        : item.episodeCount > 0
                          ? `${item.episodeCount} tập xem trong cnweb`
                          : item.availability && RELEASE[item.availability]}
                    </p>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
        {!series.loading && !series.error && limit < filteredSeries.length && (
          <Button
            variant="secondary"
            onClick={() => setVisible({ key: seriesKey, count: limit + SERIES_PAGE_SIZE })}
          >
            Xem thêm series ({limit}/{filteredSeries.length})
          </Button>
        )}
      </section>

      {/* ---- Danh sách tập tổng hợp ---- */}
      <section className="flex flex-col gap-3 pt-2" aria-labelledby="episodes-title" aria-busy={loading}>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 id="episodes-title" tabIndex={-1} className="scroll-mt-24 md-title-large md-em text-ink">
            {hasFilter ? "Kết quả tập phim" : "Tất cả tập"}
          </h2>
          <div className="flex flex-wrap gap-2" aria-label="Lọc khả năng phát">
            <FilterChip label="Xem được ngay" selected={playableOnly} onClick={() => setPlayableOnly(true)} />
            <FilterChip label="Tất cả tập đã tìm thấy" selected={!playableOnly} onClick={() => setPlayableOnly(false)} />
          </div>
        </div>

        {error ? (
          <ErrorState error={error} onRetry={() => setTick((t) => t + 1)} />
        ) : loading && episodes.length === 0 ? (
          <GridSkeleton count={4} className="flex flex-col gap-2.5" itemClassName="h-20 w-full" />
        ) : episodes.length === 0 ? (
          <EmptyState
            illustration="empty-video"
            title="Không tìm thấy tập"
            description="Thử đổi bộ lọc hoặc dùng từ khóa ngắn hơn."
            actionLabel={hasFilter ? "Xóa bộ lọc" : undefined}
            onAction={hasFilter ? clearFilters : undefined}
          />
        ) : (
          <div className="flex flex-col gap-2.5">
            {episodes.map((episode, index) => {
              const raw = items[index];
              if (!raw) return null;
              return (
                <div key={episode.id} className="cv-row flex flex-col gap-1">
                  {!raw.videoStatus || raw.videoStatus === "VIDEO_PLAYABLE" ? (
                    <>
                      <EpisodeRow
                        episode={episode}
                        active={state.watch?.episode.id === episode.id}
                        onWatch={(chosen) =>
                          state.openEpisode(chosen, {
                            startAt: chosen.lastWatchedSecond > 0 ? chosen.lastWatchedSecond : undefined,
                          })
                        }
                      />
                      {raw.subtitleStatus && raw.subtitleStatus !== "SUBTITLE_READY" && (
                        <p className="px-2 text-xs text-muted">
                          {raw.subtitleStatus === "SUBTITLE_PENDING"
                            ? "Đang chuẩn bị phụ đề"
                            : "Chưa có phụ đề học tập"}
                        </p>
                      )}
                    </>
                  ) : (
                    <GlassPanel variant="surface" radius={16} className="p-3.5 text-sm flex-col gap-1.5">
                      <p className="font-semibold text-fg">
                        {raw.episodeNumber !== null && `Tập ${raw.episodeNumber} · `}
                        {episode.title}
                      </p>
                      {raw.externalMedia ? (
                        <p className="text-muted">Video nguồn bên ngoài · Có học liệu</p>
                      ) : raw.videoStatus === "VIDEO_EXTERNAL_ONLY" && raw.youtubeUrl ? (
                        <a
                          className="text-focus font-semibold underline w-fit"
                          href={raw.youtubeUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Xem trên YouTube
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
                          <Button size="sm" variant="tonal" onClick={() => state.openEpisode(episode)}>
                            Đọc phụ đề
                          </Button>
                        </div>
                      )}
                    </GlassPanel>
                  )}
                </div>
              );
            })}
            {hasMore && (
              <div className="pt-1">
                <Button
                  variant="secondary"
                  size="md"
                  disabled={loading}
                  onClick={() => setPageState({ key: paramsKey, page: page + 1 })}
                >
                  {loading ? "Đang tải…" : "Tải thêm"}
                </Button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* ---- Pop-up Liquid Glass hiển thị danh sách tập khi bấm vào 1 series ---- */}
      {activeSeriesSlug && (
        <SeriesEpisodesModal
          seriesSlug={activeSeriesSlug}
          series={selectedSeries}
          state={state}
          onClose={closeSeriesModal}
        />
      )}
    </div>
  );
};
