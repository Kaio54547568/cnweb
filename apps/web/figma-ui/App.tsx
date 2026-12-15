import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { signIn, signOut, useSession } from "next-auth/react";
import { GlassToaster, toast } from "@/components/liquid-glass/glass-toast";
import type { Episode, TranscriptItem, WordEntry } from "./data/mockData";
import { ScreenViewport } from "./components/MVPScreens";
import { PukuLoading } from "./components/puku-loading";
import { ClickRipple } from "./components/click-ripple";
import { PukuChat, type PukuTarget } from "./components/puku-chat";
import { PUKU_TOUR_STORAGE_KEY, PukuOnboardingTour } from "./components/puku-onboarding-tour";
import type { AppState, ScreenId, WatchTarget } from "./components/appState";
import {
  DEFAULT_SITE_SETTINGS,
  SITE_SETTINGS_STORAGE_KEY,
  SiteSettingsModal,
  readSiteSettings,
  type SiteSettings,
} from "./components/site-settings-modal";
import {
  ApiBookmarkBody,
  ApiBookmarkSummary,
  ApiCheckpoint,
  ApiError,
  ApiMe,
  clearUserCache,
  endpoints,
  errorMessage,
} from "./lib/api";
import { cueKey, toEpisode, wordKey } from "./lib/mappers";

const WireframesWorkspace = dynamic(() =>
  import("./wireframes/WireframesWorkspace").then((module) => module.WireframesWorkspace),
);

const routes: Partial<Record<ScreenId, string>> = {
  Home: "", Library: "#/library", Review: "#/review", Exams: "#/exams",
  Notebook: "#/notebook", Progress: "#/progress", Auth: "#/auth",
};

// Next owns history.state. Use the public URL only; do not serialize account or lesson data.
function pushScreen(screen: ScreenId, episodeId?: string) {
  const url = new URL(window.location.href);
  url.searchParams.delete("series");
  url.searchParams.delete("episode");
  url.hash = routes[screen] ?? "";
  if (screen === "Watch" && episodeId) url.searchParams.set("episode", episodeId);
  if (url.href === window.location.href) return;
  try {
    window.history.pushState(null, "", url);
  } catch {
    // Embedded previews can disallow history; the in-page controls still work.
  }
}

export default function App({ wireframes }: { wireframes: boolean }) {
  const auth = useSession();
  const [episodeId, setEpisodeId] = useState<string>();
  const [starting, setStarting] = useState(!wireframes);
  useEffect(() => {
    if (!starting) return;
    if (auth.status !== "loading") {
      setStarting(false);
      return;
    }
    // Keep public lessons accessible even if the session request stalls.
    const timer = window.setTimeout(() => setStarting(false), 2000);
    return () => window.clearTimeout(timer);
  }, [auth.status, starting]);
  // Only the public navigation target survives a switch. Remount all private state and
  // outstanding callbacks together, including the player, notebook and review queue.
  return (
    <>
      {starting && <PukuLoading fullScreen />}
      {!wireframes && <ClickRipple />}
      <div className="contents" inert={starting}>
        <AccountApp key={auth.data?.accountId ?? "guest"} wireframes={wireframes}
          auth={auth} episodeId={episodeId} onEpisodeChange={setEpisodeId} />
      </div>
    </>
  );
}

function AccountApp({ wireframes, auth, episodeId, onEpisodeChange }: {
  wireframes: boolean;
  auth: ReturnType<typeof useSession>;
  episodeId?: string;
  onEpisodeChange: (id?: string) => void;
}) {
  const [entryEpisodeId] = useState(episodeId);
  const [pukuOpen, setPukuOpen] = useState(false);
  const [pukuTarget, setPukuTarget] = useState<PukuTarget | null>(null);
  const openPuku = useCallback((target: PukuTarget) => {
    setPukuTarget(target);
    setPukuOpen(true);
  }, []);

  // Chế độ sáng / tối: đọc từ localStorage → hệ thống → mặc định tối
  const [theme, setTheme] = useState<"dark" | "light" | null>(null);
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  }, []);

  const setThemeExplicit = useCallback((next: "dark" | "light") => {
    try {
      window.localStorage.setItem("kotoba-theme", next);
    } catch {
      // Bỏ qua nếu trình duyệt chặn localStorage
    }
    setTheme(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem("kotoba-theme", next);
      } catch {
        // Bỏ qua nếu trình duyệt chặn localStorage
      }
      return next;
    });
  }, []);

  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);

  useEffect(() => {
    setSiteSettings(readSiteSettings());
  }, []);

  const finishTour = useCallback(() => {
    setTourOpen(false);
    try {
      window.localStorage.setItem(PUKU_TOUR_STORAGE_KEY, "done");
    } catch {
      // Bỏ qua nếu trình duyệt chặn localStorage
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (siteSettings.fontScale === "md") delete root.dataset.fontScale;
    else root.dataset.fontScale = siteSettings.fontScale;
  }, [siteSettings.fontScale]);

  const updateSiteSettings = useCallback((patch: Partial<SiteSettings>) => {
    setSiteSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(SITE_SETTINGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Bỏ qua nếu trình duyệt chặn localStorage
      }
      return next;
    });
  }, []);

  const resetSiteSettings = useCallback(() => {
    try {
      window.localStorage.removeItem(SITE_SETTINGS_STORAGE_KEY);
    } catch {
      // Bỏ qua
    }
    setSiteSettings(DEFAULT_SITE_SETTINGS);
    setThemeExplicit("light");
  }, [setThemeExplicit]);

  const openSettings = useCallback(() => setSettingsOpen(true), []);

  // Kiểm tra đường dẫn /wireframes nếu người dùng truy cập trực tiếp URL
  const [isWireframesRoute, setIsWireframesRoute] = useState(wireframes);

  // Tự mở phần Puku giới thiệu tính năng khi người dùng ghé Kotoba lần đầu
  useEffect(() => {
    if (isWireframesRoute) return;
    try {
      if (window.localStorage.getItem(PUKU_TOUR_STORAGE_KEY) === "done") return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => setTourOpen(true), 500);
    return () => window.clearTimeout(timer);
  }, [isWireframesRoute]);

  useEffect(() => {
    const handlePopState = () => {
      setIsWireframesRoute(
        window.location.pathname === "/wireframes" || window.location.hash === "#/wireframes",
      );
    };
    handlePopState();
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Khu wireframes giữ nền tối cố định; app chính theo chủ đề người dùng chọn
  useEffect(() => {
    if (theme) document.documentElement.dataset.theme = isWireframesRoute ? "dark" : theme;
  }, [theme, isWireframesRoute]);

  const closeWireframesArea = () => {
    try {
      window.history.pushState({}, "", "/");
    } catch {
      // Bỏ qua nếu môi trường iframe chặn pushState
    }
    setIsWireframesRoute(false);
  };

  /* ------------------------------ Phiên đăng nhập ------------------------------ */
  const { data: session, status } = auth;
  const accountId = session?.accountId;
  const isLoggedIn = status === "authenticated" && Boolean(accountId);
  const authStatus: AppState["authStatus"] =
    status === "loading" ? "loading" : isLoggedIn ? "authenticated" : "unauthenticated";

  /* -------------------------------- Giao diện -------------------------------- */
  const [screen, setScreen] = useState<ScreenId>("Home");
  const [previousScreen, setPreviousScreen] = useState<ScreenId>("Home");
  const [watch, setWatch] = useState<WatchTarget | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [levelFilter, setLevelFilter] = useState("ALL");
  const [seriesFilter, setSeriesFilter] = useState<string | null>(null);

  const notify = useCallback((text: string, tone: "success" | "error" = "success") => {
    if (tone === "error") toast.error(text);
    else toast.success(text);
  }, []);

  const fail = useCallback(
    (error: unknown) => {
      if (error instanceof ApiError && error.status === 401) {
        notify("Phiên đăng nhập đã hết. Hãy đăng nhập lại bằng Google.", "error");
      } else {
        notify(errorMessage(error), "error");
      }
    },
    [notify],
  );

  const pendingRoute = useRef<AbortController | null>(null);
  const navigate = useCallback((next: ScreenId) => {
    pendingRoute.current?.abort();
    if (next === "Auth" && screen !== "Auth") setPreviousScreen(screen);
    if (next !== "Library") setSeriesFilter(null);
    pushScreen(next, watch?.episode.id);
    setScreen(next);
    window.scrollTo({ top: 0 });
  }, [screen, watch]);

  const openEpisode = useCallback((episode: Episode, options?: { startAt?: number }) => {
    pendingRoute.current?.abort();
    pushScreen("Watch", episode.id);
    setSeriesFilter(null);
    setWatch({ episode, startAt: options?.startAt, nonce: Date.now() });
    setScreen("Watch");
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    onEpisodeChange(screen === "Watch" ? watch?.episode.id : undefined);
  }, [onEpisodeChange, screen, watch]);

  useEffect(() => {
    // Restore directly: calling navigate/openEpisode here would create a new history entry.
    const restore = (initialEpisodeId?: string) => {
      pendingRoute.current?.abort();
      const { searchParams, hash, pathname } = new URL(window.location.href);
      if (pathname !== "/" || hash === "#/wireframes") return;
      const episodeId = initialEpisodeId ?? searchParams.get("episode");
      const seriesSlug = searchParams.get("series");
      setSeriesFilter(null);
      if (episodeId && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(episodeId)) {
        const controller = new AbortController();
        pendingRoute.current = controller;
        void endpoints.episode(episodeId, controller.signal).then((episode) => {
          if (controller.signal.aborted) return;
          setWatch({ episode: toEpisode(episode), nonce: Date.now() });
          setScreen("Watch");
          window.scrollTo({ top: 0 });
        }).catch((error: unknown) => {
          if (!controller.signal.aborted) fail(error);
        });
      } else if (seriesSlug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(seriesSlug)) {
        setSeriesFilter(seriesSlug);
        setScreen("Library");
      } else {
        const route = (Object.keys(routes) as ScreenId[]).find((id) => routes[id] === hash);
        if (route) setScreen(route);
      }
    };
    const onPopState = () => restore();
    restore(entryEpisodeId);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      pendingRoute.current?.abort();
    };
  }, [entryEpisodeId, fail]);

  /* ------------------------------ Hồ sơ, Sổ tay ------------------------------ */
  const [profile, setProfile] = useState<ApiMe | null>(null);
  const [checkpoints, setCheckpoints] = useState<ApiCheckpoint[]>([]);
  const [summary, setSummary] = useState<ApiBookmarkSummary | null>(null);
  const [savedKeys, setSavedKeys] = useState<ReadonlySet<string>>(new Set());
  const savedRef = useRef(savedKeys);
  savedRef.current = savedKeys;
  const pending = useRef(new Set<string>());
  const requests = useRef<AbortController | null>(null);

  // Layout cleanup precedes WatchScreen's passive unmount save on an account switch.
  useLayoutEffect(() => {
    const controller = new AbortController();
    requests.current = controller;
    return () => {
      controller.abort();
      clearUserCache();
    };
  }, []);

  const saveCheckpoint = useCallback(async (episodeId: string, positionMs: number) => {
    if (!accountId || requests.current?.signal.aborted) return;
    await endpoints.saveCheckpoint(episodeId, positionMs, accountId);
  }, [accountId]);

  const checkpointRequest = useRef(0);
  const refreshCheckpoints = useCallback(() => {
    const signal = requests.current?.signal;
    if (!accountId || signal?.aborted) return;
    const request = ++checkpointRequest.current;
    endpoints
      .checkpoints(signal)
      .then(({ items }) => {
        if (!signal?.aborted && request === checkpointRequest.current) setCheckpoints(items);
      })
      .catch(() => undefined);
  }, [accountId]);

  const refreshSummary = useCallback(() => {
    const signal = requests.current?.signal;
    if (!accountId || signal?.aborted) return;
    endpoints
      .bookmarkSummary(signal)
      .then(setSummary)
      .catch(() => undefined);
  }, [accountId]);

  useEffect(() => {
    if (!accountId) return;
    const controller = new AbortController();
    endpoints
      .me(controller.signal)
      .then(setProfile)
      .catch((error) => {
        if (!controller.signal.aborted) fail(error);
      });
    refreshCheckpoints();
    refreshSummary();
    return () => controller.abort();
  }, [accountId, fail, refreshCheckpoints, refreshSummary]);

  const mergeSavedKeys = useCallback((keys: string[], scopePrefix?: string) => {
    setSavedKeys((prev) => {
      const next = new Set(scopePrefix ? [...prev].filter((key) => !key.startsWith(scopePrefix)) : prev);
      keys.forEach((key) => next.add(key));
      return next;
    });
  }, []);

  const markSaved = useCallback((key: string, saved: boolean) => {
    setSavedKeys((prev) => {
      const next = new Set(prev);
      if (saved) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  /** Lưu / bỏ lưu tức thì (lạc quan); hoàn lại khi API lỗi. */
  const toggleBookmark = useCallback(
    async (key: string, body: ApiBookmarkBody, label: string) => {
      if (!isLoggedIn || !accountId) {
        notify("Đăng nhập bằng Google để lưu vào Sổ tay.", "error");
        return;
      }
      if (pending.current.has(key)) return;
      pending.current.add(key);
      const wasSaved = savedRef.current.has(key);
      markSaved(key, !wasSaved);
      try {
        if (wasSaved) await endpoints.removeBookmark(key, accountId);
        else await endpoints.saveBookmark(body, accountId);
        if (requests.current?.signal.aborted) return;
        refreshSummary();
        notify(wasSaved ? `Đã bỏ lưu ${label} khỏi Sổ tay` : `Đã lưu ${label} vào Sổ tay`);
      } catch (error) {
        if (requests.current?.signal.aborted) return;
        markSaved(key, wasSaved);
        fail(error);
      } finally {
        pending.current.delete(key);
      }
    },
    [accountId, fail, isLoggedIn, markSaved, notify, refreshSummary],
  );

  const toggleWord = useCallback(
    (entry: WordEntry) =>
      void toggleBookmark(
        wordKey(entry.id),
        {
          entryId: entry.id,
          ...(entry.sourceRef && {
            sourceEpisodeId: entry.sourceRef.episodeId,
            sourceCueId: entry.sourceRef.cueId,
          }),
        },
        `từ “${entry.word}”`,
      ),
    [toggleBookmark],
  );
  const toggleCue = useCallback(
    (episodeId: string, item: TranscriptItem) =>
      void toggleBookmark(cueKey(episodeId, item.id), { episodeId, cueId: item.id }, `câu tại ${item.startTime}`),
    [toggleBookmark],
  );

  const updateProfile = useCallback(
    async (patch: { displayName?: string | null; jlptLevel?: string | null }) => {
      try {
        setProfile(await endpoints.updateMe(patch));
        return true;
      } catch (error) {
        fail(error);
        return false;
      }
    },
    [fail],
  );

  const deleteAccount = useCallback(async () => {
    try {
      await endpoints.deleteMe();
      await signOut({ callbackUrl: "/" });
    } catch (error) {
      fail(error);
    }
  }, [fail]);

  const login = useCallback(() => {
    void signIn("google", { callbackUrl: "/" }).catch(() => notify("Đăng nhập tạm thời gián đoạn.", "error"));
  }, [notify]);
  const logout = useCallback(() => void signOut({ callbackUrl: "/" }), []);

  const userName = profile?.displayName || session?.user?.name || "Học viên";

  const state: AppState = useMemo(
    () => ({
      screen,
      previousScreen,
      navigate,
      authStatus,
      accountId,
      isLoggedIn,
      userName,
      profile,
      login,
      logout,
      updateProfile,
      deleteAccount,
      watch,
      openEpisode,
      openPuku,
      searchQuery,
      setSearchQuery,
      levelFilter,
      setLevelFilter,
      seriesFilter,
      setSeriesFilter,
      savedKeys,
      mergeSavedKeys,
      markSaved,
      toggleWord,
      toggleCue,
      checkpoints,
      saveCheckpoint,
      refreshCheckpoints,
      summary,
      refreshSummary,
      theme: theme ?? "dark",
      toggleTheme,
      setTheme: setThemeExplicit,
      siteSettings,
      updateSiteSettings,
      openSettings,
      notify: (message: string) => notify(message),
      fail,
    }),
    [
      screen, previousScreen, navigate, authStatus, accountId, isLoggedIn, userName, profile, login, logout, updateProfile, deleteAccount,
      watch, openEpisode, openPuku, searchQuery, levelFilter, seriesFilter, savedKeys, mergeSavedKeys, markSaved,
      toggleWord, toggleCue, checkpoints, saveCheckpoint, refreshCheckpoints, summary, refreshSummary, theme, toggleTheme, setThemeExplicit,
      siteSettings, updateSiteSettings, openSettings, notify, fail,
    ],
  );

  if (isWireframesRoute) {
    return <WireframesWorkspace onBackToColorUI={closeWireframesArea} />;
  }

  return (
    <div className="min-h-screen bg-transparent text-fg flex flex-col font-sans">
      <GlassToaster
        side="bottom"
        align="end"
        title="Thông báo"
        labels={{ less: "Thu gọn", clear: "Xóa hết" }}
      />

      {/* Giao diện website frontend chính của Kotoba */}
      <ScreenViewport screen={screen} state={state} />
      {screen !== "Auth" && siteSettings.showPuku && !tourOpen && (
        <PukuChat
          open={pukuOpen}
          target={pukuTarget}
          signedIn={isLoggedIn}
          onOpen={() => { setPukuTarget(null); setPukuOpen(true); }}
          onClose={() => setPukuOpen(false)}
          onLogin={login}
        />
      )}
      <PukuOnboardingTour
        open={tourOpen}
        isLoggedIn={isLoggedIn}
        onFinish={finishTour}
        onGoLogin={() => {
          finishTour();
          navigate("Auth");
        }}
      />
      <SiteSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        theme={theme ?? "dark"}
        onSetTheme={setThemeExplicit}
        settings={siteSettings}
        onUpdate={updateSiteSettings}
        onReset={resetSiteSettings}
        onReplayTour={() => {
          if (screen !== "Home") navigate("Home");
          window.setTimeout(() => setTourOpen(true), 120);
        }}
      />
    </div>
  );
}
