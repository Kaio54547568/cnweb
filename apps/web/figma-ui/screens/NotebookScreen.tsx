import React, { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { Button, EmptyState, SavedSentenceCard, SavedWordCard, Tab } from "../components/DesignSystem";
import type { AppState } from "../components/appState";
import type { TranscriptItem } from "../data/mockData";
import { ApiBookmarkItem, endpoints } from "../lib/api";
import { formatTime, stubEpisode, toTranscript, toWordEntry } from "../lib/mappers";
import { ErrorState, GridSkeleton, LoginPrompt } from "./common";

const NOTEBOOK_PAGE_SIZE = 12;

type TabState = {
  items: ApiBookmarkItem[];
  page: number;
  hasMore: boolean;
  loaded: boolean;
};

function initialTabState(kind: "word" | "cue"): TabState {
  const cached = endpoints.peekBookmarks(1, { kind, limit: NOTEBOOK_PAGE_SIZE });
  if (cached) {
    return { items: cached.items, page: 1, hasMore: cached.hasMore, loaded: true };
  }
  return { items: [], page: 1, hasMore: false, loaded: false };
}

export const NotebookScreen: React.FC<{ state: AppState; isMobile: boolean }> = ({ state, isMobile }) => {
  const [tab, setTab] = useState<"words" | "sentences">("words");
  const [tabsState, setTabsState] = useState<Record<"words" | "sentences", TabState>>(() => ({
    words: initialTabState("word"),
    sentences: initialTabState("cue"),
  }));
  const [loading, setLoading] = useState(() => !initialTabState("word").loaded);
  const [error, setError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);
  const { isLoggedIn, mergeSavedKeys, authStatus } = state;

  const activeKind: "word" | "cue" = tab === "words" ? "word" : "cue";
  const current = tabsState[tab];

  useEffect(() => {
    if (!isLoggedIn) {
      setLoading(authStatus === "loading");
      return;
    }
    const controller = new AbortController();
    const cached = endpoints.peekBookmarks(current.page, { kind: activeKind, limit: NOTEBOOK_PAGE_SIZE });
    if (!cached && !current.loaded) setLoading(true);
    setError(null);
    endpoints
      .bookmarks(current.page, controller.signal, { kind: activeKind, limit: NOTEBOOK_PAGE_SIZE })
      .then((result) => {
        if (controller.signal.aborted) return;
        setTabsState((prev) => {
          const prevTab = prev[tab];
          const nextItems =
            result.page === 1
              ? result.items
              : [
                  ...prevTab.items,
                  ...result.items.filter((item) => !prevTab.items.some((existing) => existing.key === item.key)),
                ];
          return {
            ...prev,
            [tab]: { items: nextItems, page: result.page, hasMore: result.hasMore, loaded: true },
          };
        });
        setLoading(false);
        mergeSavedKeys(result.items.map((item) => item.key));
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err);
        setLoading(false);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn, authStatus, tab, activeKind, current.page, tick, mergeSavedKeys]);

  const remove = async (key: string) => {
    if (!state.accountId) return;
    try {
      await endpoints.removeBookmark(key, state.accountId);
      setTabsState((prev) => ({
        ...prev,
        [tab]: { ...prev[tab], items: prev[tab].items.filter((item) => item.key !== key) },
      }));
      state.markSaved(key, false);
      state.refreshSummary();
      state.notify("Đã xóa khỏi Sổ tay");
    } catch (err) {
      state.fail(err);
    }
  };

  const words = tabsState.words.items.filter((item) => item.kind === "word");
  const sentences = tabsState.sentences.items.filter((item) => item.kind === "cue");
  const hasMore = current.hasMore;
  const containerPad = isMobile ? "p-4" : "p-6";
  const wrapper = `${containerPad} ${isMobile ? "gap-5" : "gap-6"} flex flex-col w-full max-w-[1280px] mx-auto`;

  if (!isLoggedIn) {
    return (
      <div className={wrapper}>
        <h1 className="md-headline-medium md-em text-ink">Sổ tay</h1>
        {authStatus === "loading" ? (
          <GridSkeleton count={3} />
        ) : (
          <LoginPrompt description="Đăng nhập bằng Google để xem từ vựng và câu bạn đã lưu." onLogin={state.login} />
        )}
      </div>
    );
  }

  return (
    <div className={wrapper}>
      <header className="flex flex-col gap-3">
        <div>
          <h1 className="md-headline-medium md-em text-ink">Sổ tay</h1>
          <p className="text-sm text-muted">Những gì bạn đã lưu khi xem video</p>
        </div>
        <Tab
          tabs={[
            { id: "words", label: "Từ vựng", count: state.summary?.words },
            { id: "sentences", label: "Câu", count: state.summary?.cues },
          ]}
          activeId={tab}
          onChange={(id) => setTab(id as "words" | "sentences")}
        />
      </header>

      {error ? (
        <ErrorState
          error={error}
          onRetry={() => {
            setTabsState((prev) => ({
              ...prev,
              [tab]: { ...prev[tab], page: 1 },
            }));
            setTick((t) => t + 1);
          }}
        />
      ) : loading && current.items.length === 0 ? (
        <GridSkeleton count={3} itemClassName="h-40 w-full" />
      ) : (
        <>
          {tab === "words" &&
            (words.length === 0 ? (
              <EmptyState
                title="Chưa có từ vựng nào"
                description="Khi xem video, chạm vào từ gạch chân rồi bấm trái tim để lưu."
                actionLabel="Mở Kho nội dung"
                onAction={() => state.navigate("Library")}
              />
            ) : (
              <div className={`grid gap-4 ${isMobile ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"}`}>
                {words.map((item) => {
                  if (item.kind !== "word") return null;
                  const { source } = item;
                  return (
                    <SavedWordCard
                      key={item.key}
                      entry={{
                        ...toWordEntry(item.entry),
                        episodeTitle: source?.episodeTitle,
                        timestamp: source ? formatTime(source.startMs / 1000) : undefined,
                      }}
                      onRemove={() => remove(item.key)}
                      onJumpToEpisode={
                        source
                          ? () =>
                              state.openEpisode(stubEpisode(source.episodeId, source.episodeTitle), {
                                startAt: source.startMs / 1000,
                              })
                          : undefined
                      }
                    />
                  );
                })}
              </div>
            ))}

          {tab === "sentences" &&
            (sentences.length === 0 ? (
              <EmptyState
                title="Chưa có câu nào"
                description="Bấm “Lưu câu này” hoặc trái tim ở dòng phụ đề khi xem video."
                actionLabel="Mở Kho nội dung"
                onAction={() => state.navigate("Library")}
              />
            ) : (
              <div className={`grid gap-4 ${isMobile ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-2"}`}>
                {sentences.map((item) => {
                  if (item.kind !== "cue") return null;
                  if (!item.available) {
                    return (
                      <div
                        key={item.key}
                        className="kotoba-glass p-4 rounded-[12px] flex items-center justify-between gap-3"
                      >
                        <p className="text-sm text-muted">
                          Câu này không còn xem được (tập đã gỡ hoặc phụ đề đã thay đổi).
                        </p>
                        <Button size="sm" variant="ghost" onClick={() => remove(item.key)}>
                          Xóa
                        </Button>
                      </div>
                    );
                  }
                  const sentence: TranscriptItem = {
                    ...toTranscript({ ...item.cue, endMs: item.cue.startMs }),
                    id: item.key,
                  };
                  return (
                    <SavedSentenceCard
                      key={item.key}
                      sentence={sentence}
                      episodeTitle={item.episodeTitle}
                      onRemove={() => remove(item.key)}
                      onWatchSentence={(sec) =>
                        state.openEpisode(stubEpisode(item.episodeId, item.episodeTitle), { startAt: sec })
                      }
                    />
                  );
                })}
              </div>
            ))}

          {hasMore && (
            <div>
              <Button
                variant="secondary"
                size="md"
                disabled={loading}
                onClick={() =>
                  setTabsState((prev) => ({
                    ...prev,
                    [tab]: { ...prev[tab], page: prev[tab].page + 1 },
                  }))
                }
              >
                {loading ? "Đang tải…" : "Tải thêm"}
              </Button>
            </div>
          )}
        </>
      )}
      <p className="text-xs text-muted flex items-center gap-1.5">
        <Heart className="w-3.5 h-3.5" /> Bỏ lưu sẽ xóa mục khỏi Sổ tay ở mọi thiết bị.
      </p>
    </div>
  );
};
