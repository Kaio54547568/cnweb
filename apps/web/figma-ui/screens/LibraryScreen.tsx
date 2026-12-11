import React, { useEffect, useMemo, useRef, useState } from "react";
import { GlassTabs } from "@/components/liquid-glass";
import { Button, ContentCard, EmptyState, EpisodeRow, FilterChip } from "../components/DesignSystem";
import type { AppState } from "../components/appState";
import { ApiEpisode, endpoints } from "../lib/api";
import { useAsync, useDebounced } from "../lib/hooks";
import { checkpointEpisode, toEpisode, toSeries } from "../lib/mappers";
import { ErrorState, GridSkeleton } from "./common";
import { YouTubePlaylist } from "../components/YouTubePlaylist";

const LEVELS = ["ALL", "N5", "N4", "N3", "N2", "N1"] as const;
const NARRATIVES = { SERIALIZED: "Cốt truyện liên tục", EPISODIC: "Tập độc lập", MIXED: "Kết hợp" };
const EMPTY_FILTERS = { genre: "", channelId: "", narrative: "", maxMinutes: "", visibility: "", learning: "", contentKind: "" };
const episodeTitleOrder = new Intl.Collator("vi", { numeric: true });
const RELEASE = {
  VIDEO_PLAYABLE: "Xem ngay trong cnweb",
  VIDEO_EXTERNAL_ONLY: "Chỉ xem trên YouTube",
  VIDEO_PENDING_VERIFICATION: "Chờ xác minh video",
  VIDEO_UNAVAILABLE: "Chưa có tập khả dụng",
};

export const LibraryScreen: React.FC<{ state: AppState; isMobile: boolean }> = ({ state, isMobile }) => {
  const query = useDebounced(state.searchQuery.trim(), 300);
  const level = state.levelFilter;
  const seriesSlug = state.seriesFilter;

  const series = useAsync((signal) => endpoints.series(signal), []);
  const episodesHeading = useRef<HTMLHeadingElement>(null);
  const scrollToEpisodes = () => {
    episodesHeading.current?.focus({ preventScroll: true });
    episodesHeading.current?.scrollIntoView({ block: "start" });
  };
  useEffect(() => {
    if (seriesSlug && !series.loading) scrollToEpisodes();
  }, [seriesSlug, series.loading]);
  const options = useAsync((signal) => endpoints.filters(signal), []);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [release, setRelease] = useState("");
  const [playableOnly, setPlayableOnly] = useState(false);
  const seriesMap = useMemo(() => new Map((series.data ?? []).map((item) => [item.slug, item])), [series.data]);

  /* ---- Danh sách tập: tự tải đủ các trang khi chọn series ---- */
  const paramsKey = JSON.stringify([query, level, seriesSlug, filters, playableOnly]);
  const [pageState, setPageState] = useState({ key: "", page: 1 });
  const page = pageState.key === paramsKey ? pageState.page : 1;
  const [items, setItems] = useState<ApiEpisode[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ page: String(page), includeStatus: playableOnly ? "0" : "1" });
    if (query) params.set("q", query);
    if (level !== "ALL") params.set("level", level);
    if (seriesSlug) params.set("series", seriesSlug);
    Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
    const loadEpisodes = async () => {
      let result = await endpoints.episodes(params, controller.signal);
      const episodes = [...result.episodes];
      while (seriesSlug && result.hasMore && !controller.signal.aborted) {
        params.set("page", String(result.page + 1));
        result = await endpoints.episodes(params, controller.signal);
        episodes.push(...result.episodes);
      }
      return { episodes, hasMore: result.hasMore };
    };
    loadEpisodes()
      .then((result) => {
        if (controller.signal.aborted) return;
        setItems((previous) => (page === 1 ? result.episodes : [...previous, ...result.episodes]));
        setHasMore(result.hasMore);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err);
        setLoading(false);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey, page, tick]);

  /* ---- Tiến độ của đúng các tập đang hiện (API nhận tối đa 32 id mỗi lần) ---- */
  const [resumeById, setResumeById] = useState<ReadonlyMap<string, number>>(new Map());
  const idsKey = items.map((item) => item.id).join(",");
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
  const orderedItems = seriesSlug ? [...items].sort((left, right) =>
    left.seasonNumber - right.seasonNumber ||
    (left.episodeNumber ?? Infinity) - (right.episodeNumber ?? Infinity) ||
    episodeTitleOrder.compare(left.title, right.title)) : items;
  const episodes = orderedItems.map((item) => toEpisode(item, resumeById.get(item.id) ?? 0));

  const needle = query.toLowerCase();
  const filteredSeries = (series.data ?? []).filter((item) => {
    const matchLevel = level === "ALL" || item.level === level || item.animeJlpt.includes(level);
    const matchQuery = !needle || [item.title, item.titleRomaji, item.titleEn, item.genre, item.channel?.name]
      .some((value) => value?.toLowerCase().includes(needle));
    return matchLevel && matchQuery && (!filters.genre || item.genre === filters.genre) &&
      (!filters.contentKind || (filters.contentKind === 'ANIME' ? !!item.animeNarrative
        : item.genre?.toUpperCase() === filters.contentKind)) &&
      (!playableOnly || item.episodeCount > 0 || !!item.youtubePlaylistId) &&
      (!filters.channelId || item.channel?.id === filters.channelId) &&
      (!filters.narrative || item.animeNarrative === filters.narrative) &&
      (!release || item.availability === release);
  }).sort((left, right) => Number(Boolean(right.animeNarrative)) - Number(Boolean(left.animeNarrative)) ||
    (left.animeNarrative && right.animeNarrative ? right.episodeCount - left.episodeCount : 0));
  const selectedSeries = seriesSlug ? seriesMap.get(seriesSlug) : undefined;
  const hasFilter = level !== "ALL" || query !== "" || seriesSlug !== null || !!release || playableOnly || Object.values(filters).some(Boolean);
  const latest = selectedSeries?.animeNarrative ? state.checkpoints
    .filter((cp) => cp.seriesSlug === seriesSlug && cp.positionMs > 0)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] : undefined;
  const clearFilters = () => {
    state.setLevelFilter("ALL");
    state.setSearchQuery("");
    state.setSeriesFilter(null);
    setFilters(EMPTY_FILTERS);
    setRelease("");
    setPlayableOnly(false);
  };
  const containerPad = isMobile ? "p-4" : "p-6";

  return (
    <div className={`${containerPad} ${isMobile ? "gap-5" : "gap-6"} flex flex-col w-full max-w-[1280px] mx-auto`}>
      <header className="flex flex-col gap-1">
        <h1 className="md-headline-medium md-em text-ink">Kho nội dung</h1>
        <p className="text-sm text-muted" aria-live="polite">
          {query
            ? `${filteredSeries.length} series và ${episodes.length}${hasMore ? "+" : ""} tập cho “${query}”`
            : "Video Nhật – Việt có phụ đề đồng bộ, furigana và tra từ"}
        </p>
      </header>

      <div className="flex items-center gap-3 flex-wrap">
        <GlassTabs
          aria-label="Lọc theo trình độ JLPT"
          size="md"
          value={level}
          onValueChange={(lvl) => state.setLevelFilter(lvl)}
          highlightClassName="bg-tonal text-on-tonal"
          className="bg-surface/90 border border-line flex-wrap"
          options={LEVELS.map((lvl) => {
            const count =
              lvl === "ALL" ? series.data?.length : series.data?.filter((item) => item.level === lvl || item.animeJlpt.includes(lvl)).length;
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

      <div className="flex flex-wrap gap-3">
        {([
          ["genre", "Thể loại", (options.data?.genres ?? []).map((genre) => [genre, genre])],
          ["channelId", "Kênh", (options.data?.channels ?? []).map(({ id, name }) => [id, name])],
          ["narrative", "Loại cốt truyện", Object.entries(NARRATIVES)],
          ["maxMinutes", "Thời lượng tập", [["5", "Tối đa 5 phút"], ["15", "Tối đa 15 phút"], ["30", "Tối đa 30 phút"]]],
          ["visibility", "Quyền xem tập", [["SAMPLE", "Xem thử"], ["MEMBER", "Thành viên"]]],
          ["learning", "Học liệu", [["JA", "Có phụ đề Nhật"], ["VI", "Có Nhật–Việt"], ["FURIGANA", "Có furigana"], ["SYNC", "Có thể học đồng bộ"]]],
          ["contentKind", "Loại nội dung", [["ANIME", "Anime"], ["PODCAST", "Podcast"], ["VLOG", "Vlog"], ["DOCUMENTARY", "Tài liệu"], ["EDUCATION", "Giáo dục"]]],
        ] as const).map(([key, label, choices]) => (
          <label key={key} className="flex flex-col gap-1 text-sm text-muted">
            {label}
            <select className="rounded-md border border-current bg-transparent px-2 py-1 text-ink"
              value={filters[key]} onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}>
              <option value="">Tất cả</option>
              {choices.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          </label>
        ))}
        <label className="flex flex-col gap-1 text-sm text-muted">
          Xuất bản series
          <select className="rounded-md border border-current bg-transparent px-2 py-1 text-ink"
            value={release} onChange={(event) => setRelease(event.target.value)}>
            <option value="">Tất cả</option>
            {Object.entries(RELEASE).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>
      </div>

      {/* ---- Series ---- */}
      <section className="flex flex-col gap-3" aria-labelledby="series-heading">
        <h2 id="series-heading" className="md-title-large md-em text-ink">
          Series
        </h2>
        {series.loading ? (
          <GridSkeleton />
        ) : series.error ? (
          <ErrorState error={series.error} onRetry={series.reload} />
        ) : filteredSeries.length === 0 ? (
          <EmptyState
            title="Không có series phù hợp"
            description="Thử chọn trình độ khác hoặc tìm bằng từ khóa ngắn hơn."
            actionLabel="Xóa bộ lọc"
            onAction={clearFilters}
          />
        ) : (
          <div className={`grid gap-4 ${isMobile ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2 xl:grid-cols-4"}`}>
            {filteredSeries.map((item) => (
              <article key={item.id} className="flex flex-col gap-2">
                <ContentCard series={toSeries(item)} onWatch={() => {
                  if (item.slug === seriesSlug) scrollToEpisodes();
                  else state.setSeriesFilter(item.slug);
                }} />
                {item.animeNarrative && (
                  <div className="px-1 text-sm text-muted">
                    <p>{[item.titleRomaji, item.titleEn].filter(Boolean).join(" · ")}</p>
                    <p>{NARRATIVES[item.animeNarrative]} · {item.youtubePlaylistId ? "Danh sách phát YouTube" : item.episodeCount > 0
                      ? `${item.episodeCount} tập xem trong cnweb` : item.availability && RELEASE[item.availability]}</p>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* ---- Tập ---- */}
      <section className="flex flex-col gap-3 pt-2" aria-labelledby="episodes-title">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 id="episodes-title" ref={episodesHeading} tabIndex={-1} className="scroll-mt-24 md-title-large md-em text-ink">
            {selectedSeries ? `Các tập: ${selectedSeries.title}` : hasFilter ? "Kết quả" : "Tất cả tập"}
          </h2>
          {seriesSlug && (
            <Button size="sm" variant="ghost" onClick={() => state.setSeriesFilter(null)}>
              Bỏ lọc series
            </Button>
          )}
        </div>

        <div className="flex flex-wrap gap-2" aria-label="Lọc khả năng phát">
          <FilterChip label="Xem được ngay" selected={playableOnly} onClick={() => setPlayableOnly(true)} />
          <FilterChip label="Tất cả tập đã tìm thấy" selected={!playableOnly} onClick={() => setPlayableOnly(false)} />
        </div>

        {selectedSeries?.animeNarrative && (
          <div className="flex flex-col items-start gap-2 text-sm text-muted">
            <p>{selectedSeries.description}</p>
            <p>{NARRATIVES[selectedSeries.animeNarrative]} · {selectedSeries.animeJlpt.join(" / ") || selectedSeries.level || "Đang đánh giá độ khó nghe"}{!selectedSeries.youtubePlaylistId && ` · ${selectedSeries.episodeCount} tập xem trong cnweb`}</p>
            {selectedSeries.sourceUrl && <a href={selectedSeries.sourceUrl} className="underline">Kênh YouTube chính thức</a>}
            {latest && state.isLoggedIn && (
              <Button size="sm" variant="secondary" onClick={() => state.openEpisode(checkpointEpisode(latest), { startAt: latest.positionMs / 1000 })}>
                Tiếp tục {latest.title}
              </Button>
            )}
          </div>
        )}

        {selectedSeries?.animeNarrative && selectedSeries.episodeCount === 0 && (
          <p role="status" className="text-sm text-muted">
            {selectedSeries.slug === "detective-conan" ? "Hiện chưa có tập Conan nào được xác nhận phát trong cnweb."
              : "Hiện chưa có tập nào của bộ này được xác nhận phát trong cnweb."}
          </p>
        )}

        {error ? (
          <ErrorState error={error} onRetry={() => setTick((t) => t + 1)} />
        ) : loading && episodes.length === 0 ? (
          <GridSkeleton count={4} className="flex flex-col gap-2.5" itemClassName="h-20 w-full" />
        ) : episodes.length === 0 && selectedSeries?.youtubePlaylistId ? null : episodes.length === 0 ? (
          <EmptyState
            title="Không tìm thấy tập"
            description="Thử đổi bộ lọc hoặc dùng từ khóa ngắn hơn."
            actionLabel={hasFilter ? "Xóa bộ lọc" : undefined}
            onAction={hasFilter ? clearFilters : undefined}
          />
        ) : (
          <div className="flex flex-col gap-2.5">
            {episodes.map((episode, index) => (
              <React.Fragment key={episode.id}>
                {selectedSeries?.animeNarrative && (index === 0 || orderedItems[index - 1].seasonNumber !== orderedItems[index].seasonNumber) &&
                  <h3 className="text-sm font-semibold text-ink">Mùa {orderedItems[index].seasonNumber} theo nguồn</h3>}
                {orderedItems[index].videoStatus === "VIDEO_PLAYABLE" ? (
                  <>
                    <EpisodeRow episode={episode} active={state.watch?.episode.id === episode.id}
                      onWatch={(chosen) => state.openEpisode(chosen, {
                        startAt: chosen.lastWatchedSecond > 0 ? chosen.lastWatchedSecond : undefined,
                      })} />
                    {orderedItems[index].subtitleStatus !== "SUBTITLE_READY" &&
                      <p className="px-2 text-xs text-muted">
                        {orderedItems[index].subtitleStatus === "SUBTITLE_PENDING" ? "Đang chuẩn bị phụ đề" : "Chưa có phụ đề học tập"}
                      </p>}
                  </>
                ) : (
                  <div className="rounded-lg border border-line p-3 text-sm">
                    <p className="font-semibold">
                      {orderedItems[index].episodeNumber !== null && `Tập ${orderedItems[index].episodeNumber} · `}{episode.title}
                    </p>
                    {orderedItems[index].externalMedia
                      ? <p className="text-muted">Video nguồn bên ngoài · Có học liệu</p>
                      : items[index].videoStatus === "VIDEO_EXTERNAL_ONLY" && items[index].youtubeUrl
                      ? <a className="underline" href={items[index].youtubeUrl!} target="_blank" rel="noreferrer">Xem trên YouTube</a>
                      : <p className="text-muted">{items[index].videoStatus === "VIDEO_PENDING_VERIFICATION"
                        ? "Đang kiểm chứng khả năng phát" : items[index].releaseStatus === "EXPIRED"
                          ? "Đã hết hạn phát hành" : "Video hiện không khả dụng"}</p>}
                    {orderedItems[index].canReadTranscript &&
                      <Button size="sm" variant="ghost" onClick={() => state.openEpisode(episode)}>Đọc phụ đề</Button>}
                  </div>
                )}
              </React.Fragment>
            ))}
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
        {selectedSeries?.youtubePlaylistId && <YouTubePlaylist id={selectedSeries.youtubePlaylistId} title={selectedSeries.title} />}
      </section>
    </div>
  );
};
