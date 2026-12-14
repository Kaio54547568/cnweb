import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Home,
  Layers3,
  Library,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
} from "lucide-react";
import { GlassButton } from "@/components/liquid-glass";
import { GlassPanel } from "./GlassPanel";
import { SakuraDriftBackdrop } from "./kotoba-visuals";
import {
  Brand,
  Button,
  Header,
  MobileNavigation,
  SearchField,
  SidebarItem,
} from "./DesignSystem";
import type { AppState, ScreenId } from "./appState";
import type { ExamView } from "../screens/ExamsScreen";
import { usePastStore } from "../lib/past-papers-store";
import { HomeScreen } from "../screens/HomeScreen";
import { LibraryScreen, useLibraryControls } from "../screens/LibraryScreen";
import { GridSkeleton } from "../screens/common";
import { endpoints } from "../lib/api";
import { loadLevelTags, loadLevels } from "../lib/past-bank";
import { checkpointEpisode, formatTime } from "../lib/mappers";

const screenLoading = () => <div className="p-4 md:p-6"><GridSkeleton /></div>;
const loadAuthScreen = () => import("../screens/AuthScreen").then((module) => module.AuthScreen);
const loadNotebookScreen = () => import("../screens/NotebookScreen").then((module) => module.NotebookScreen);
const loadWatchScreen = () => import("../screens/WatchScreen").then((module) => module.WatchScreen);
const loadFlashcardsScreen = () => import("../screens/FlashcardsScreen").then((module) => module.FlashcardsScreen);
const loadExamsScreen = () => import("../screens/ExamsScreen").then((module) => module.ExamsScreen);
const loadProgressScreen = () => import("../screens/ProgressScreen").then((module) => module.ProgressScreen);

const AuthScreen = dynamic(loadAuthScreen, { loading: screenLoading });
const NotebookScreen = dynamic(loadNotebookScreen, { loading: screenLoading });
const WatchScreen = dynamic(loadWatchScreen, { loading: screenLoading });
const FlashcardsScreen = dynamic(loadFlashcardsScreen, { loading: screenLoading });
const ExamsScreen = dynamic(loadExamsScreen, { loading: screenLoading });
const ProgressScreen = dynamic(loadProgressScreen, { loading: screenLoading });

function allowPrefetch() {
  if (typeof navigator === "undefined") return false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !connection?.saveData;
}

export type { ScreenId } from "./appState";

/* ============================================================================
 * SIDEBAR DESKTOP — có nút thu gọn ngay bên phải logo (252px ↔ 88px)
 * Thẻ "Đang học dở" chỉ hiện ở các màn không tự có nút Xem tiếp (Home, Watch)
 * ========================================================================== */
const SIDEBAR_STORAGE_KEY = "kotoba-sidebar-collapsed";

const DesktopSidebar: React.FC<{
  screen: ScreenId;
  state: AppState;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onResumePaper: () => void;
}> = React.memo(({ screen, state, collapsed, onToggleCollapse, onResumePaper }) => {
  const { session } = usePastStore();
  const resume = state.checkpoints[0];
  const showResume = !collapsed && Boolean(resume) && screen !== "Home" && screen !== "Watch";
  return (
    <aside
      aria-label="Điều hướng chính"
      className={`${
        collapsed ? "w-[88px] px-3" : "w-[252px] px-4"
      } kotoba-glass kotoba-glass-chrome shrink-0 border-y-0 border-l-0 hidden md:flex flex-col justify-between py-4 select-none sticky top-0 h-screen overflow-y-auto overflow-x-hidden`}
    >
      <div className="flex flex-col gap-6">
        <div
          className={`flex items-center pt-1 ${
            collapsed ? "justify-center gap-1.5" : "justify-between gap-2 px-1"
          }`}
        >
          <Brand size={collapsed ? "sm" : "md"} compact={collapsed} onClick={() => state.navigate("Home")} />
          <GlassButton
            material="clear"
            size="sm"
            pull={false}
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
            title={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
            icon={collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            iconPosition="start"
            className="w-8 !px-0 shrink-0 text-fg"
          />
        </div>

        <nav className="flex flex-col gap-2" aria-label="Menu chính">
          <SidebarItem
            icon={<Home className="w-4 h-4 nav-home" />}
            iconTone="brand"
            label="Trang chủ"
            collapsed={collapsed}
            selected={screen === "Home"}
            onClick={() => state.navigate("Home")}
          />
          <SidebarItem
            icon={<Library className="w-4 h-4 nav-library" />}
            iconTone="sky"
            label="Kho nội dung"
            dataTour="library"
            collapsed={collapsed}
            selected={screen === "Library" || screen === "Watch"}
            onPrefetch={() => {
              if (!allowPrefetch()) return;
              void endpoints.series().catch(() => undefined);
              void endpoints.filters().catch(() => undefined);
            }}
            onClick={() => state.navigate("Library")}
          />
          <SidebarItem
            icon={<BookOpen className="w-4 h-4 nav-book" />}
            iconTone="rose"
            label="Sổ tay"
            collapsed={collapsed}
            selected={screen === "Notebook"}
            badgeCount={state.summary ? state.summary.words + state.summary.cues : 0}
            onPrefetch={() => {
              if (!allowPrefetch()) return;
              void loadNotebookScreen();
              if (state.isLoggedIn) endpoints.prefetchBookmarks("word", 12);
            }}
            onClick={() => state.navigate("Notebook")}
          />
        </nav>

        <nav className="flex flex-col gap-2" aria-label="Luyện tập">
          {collapsed ? (
            <div className="mx-2 my-1 border-t border-[var(--glass-border)]" aria-hidden="true" />
          ) : (
            <div className="px-3 text-xs font-bold uppercase tracking-wider text-muted">Luyện tập</div>
          )}
          <SidebarItem
            icon={<Layers3 className="w-4 h-4 nav-cards" />}
            iconTone="emerald"
            label="Ôn tập"
            dataTour="review"
            collapsed={collapsed}
            selected={screen === "Review"}
            onPrefetch={() => {
              if (!allowPrefetch()) return;
              void loadFlashcardsScreen();
              if (state.isLoggedIn) {
                endpoints.prefetchDecks();
                endpoints.prefetchStarterDecks();
              }
            }}
            onClick={() => state.navigate("Review")}
          />
          <SidebarItem
            icon={<ClipboardCheck className="w-4 h-4 nav-exam" />}
            iconTone="violet"
            label="Luyện thi JLPT"
            dataTour="exams"
            collapsed={collapsed}
            selected={screen === "Exams"}
            onPrefetch={() => {
              if (!allowPrefetch()) return;
              void loadExamsScreen();
              void loadLevels().then((lvls) => {
                const target = lvls.includes("N2") ? "N2" : lvls[0];
                if (target) void loadLevelTags(target);
              });
            }}
            onClick={() => state.navigate("Exams")}
          />
          <SidebarItem
            icon={<BarChart3 className="w-4 h-4 nav-progress" />}
            iconTone="amber"
            label="Tiến độ"
            dataTour="progress"
            collapsed={collapsed}
            selected={screen === "Progress"}
            onPrefetch={() => {
              if (!allowPrefetch()) return;
              void loadProgressScreen();
              if (state.isLoggedIn) endpoints.prefetchDashboard();
            }}
            onClick={() => state.navigate("Progress")}
          />
        </nav>
      </div>

      <div className="mt-auto flex flex-col gap-3 pt-5">
        {session && !session.graded && (
          <button
            type="button"
            aria-label={`Làm tiếp bài JLPT: ${session.title}`}
            title={session.title}
            onClick={onResumePaper}
            className={`jlpt-resume kotoba-glass flex cursor-pointer flex-col gap-2 rounded-2xl p-3 text-left text-fg hover:bg-brand-tint focus-visible:ring-2 focus-visible:ring-focus ${collapsed ? "items-center" : ""}`}
          >
            <span className="flex items-center gap-2 text-xs font-semibold text-brand-ink">
              <ClipboardCheck className="size-4" />
              {!collapsed && "Đang thi dở"}
            </span>
            {!collapsed && (
              <>
                <span className="font-jp line-clamp-2 text-sm font-semibold">{session.title}</span>
                <span className="flex items-center justify-between text-xs">
                  <span className="tabular-nums text-muted">{Object.keys(session.answers).length}/{session.ids.length} câu</span>
                  <span className="flex items-center gap-1 font-bold text-brand-ink">Làm tiếp <Play className="size-3 fill-current" /></span>
                </span>
              </>
            )}
          </button>
        )}
        {showResume && resume && (
          <GlassPanel variant="surface" radius={16} className="p-3 flex-col gap-2.5">
            <div className="text-xs text-muted">Đang học dở</div>
            <div className="text-sm font-semibold text-fg truncate">{resume.title}</div>
            <Button
              size="sm"
              variant="tonal"
              fullWidth
              iconLeft={<Play className="w-3.5 h-3.5 fill-current" />}
              onClick={() =>
                state.openEpisode(checkpointEpisode(resume), {
                  startAt: resume.positionMs / 1000,
                })
              }
            >
              Xem tiếp từ {formatTime(resume.positionMs / 1000)}
            </Button>
          </GlassPanel>
        )}
      </div>
    </aside>
  );
});
DesktopSidebar.displayName = "DesktopSidebar";

/* ============================================================================
 * KHUNG ỨNG DỤNG (Desktop & Mobile) + 5 màn hình nối API
 * ========================================================================== */
export const ScreenViewport: React.FC<{ screen: ScreenId; state: AppState }> = ({ screen, state }) => {
  const [examView, setExamView] = useState<ExamView>({ kind: "library" });
  useEffect(() => {
    if (screen !== "Exams") setExamView({ kind: "library" });
  }, [screen]);
  const [isMobile, setIsMobile] = useState(false);
  const libraryControls = useLibraryControls();
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    try {
      setSidebarCollapsed(window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1");
    } catch {
      // Bỏ qua khi trình duyệt chặn localStorage
    }
  }, []);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Bỏ qua khi trình duyệt chặn localStorage
      }
      return next;
    });
  };

  useEffect(() => {
    const breakpoint = window.matchMedia("(width < 768px)");
    const sync = () => setIsMobile(breakpoint.matches);
    sync();
    breakpoint.addEventListener("change", sync);
    return () => breakpoint.removeEventListener("change", sync);
  }, []);

  /* Tìm kiếm: gõ ở bất kỳ màn nào cũng đưa tới Kho nội dung để thấy kết quả */
  const handleSearchChange = (query: string) => {
    state.setSearchQuery(query);
    if (query.trim() && screen !== "Library") state.navigate("Library");
  };

  const body = (() => {
    switch (screen) {
      case "Home":
        return <HomeScreen state={state} isMobile={isMobile} />;
      case "Library":
        return <LibraryScreen controls={libraryControls} state={state} isMobile={isMobile} />;
      case "Watch":
        return <WatchScreen state={state} isMobile={isMobile} />;
      case "Auth":
        return <AuthScreen state={state} />;
      case "Notebook":
        return <NotebookScreen state={state} isMobile={isMobile} />;
      case "Review":
        return <FlashcardsScreen state={state} isMobile={isMobile} />;
      case "Exams":
        return <ExamsScreen state={state} isMobile={isMobile} view={examView} setView={setExamView} />;
      case "Progress":
        return <ProgressScreen state={state} isMobile={isMobile} />;
    }
  })();

  if (screen === "Auth") {
    return <AuthScreen state={state} />;
  }

  const headerProps = {
    searchQuery: state.searchQuery,
    onSearchChange: handleSearchChange,
    isLoggedIn: state.isLoggedIn,
    userName: state.userName,
    onOpenAuth: () => state.navigate("Auth"),
    onNavigateHome: () => state.navigate("Home"),
    theme: state.theme,
    onToggleTheme: state.toggleTheme,
    onOpenSettings: state.openSettings,
  };

  return (
    <div className="flex-1 flex bg-transparent w-full relative">
      <DesktopSidebar
        screen={screen}
        state={state}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebar}
        onResumePaper={() => {
          setExamView({ kind: "past-session" });
          if (screen !== "Exams") state.navigate("Exams");
          window.scrollTo({ top: 0 });
        }}
      />
      <div className="flex-1 flex flex-col min-w-0 relative">
        {screen !== "Watch" && state.siteSettings.kanjiBackground && <SakuraDriftBackdrop />}
        <div className="contents md:hidden">
          <Header {...headerProps} isMobile onOpenMobileSearch={() => setMobileSearchOpen((v) => !v)} />
        </div>
        <div className="hidden md:contents">
          <Header {...headerProps} />
        </div>
        {mobileSearchOpen && (
          <div className="kotoba-glass kotoba-glass-chrome p-3 border-x-0 border-t-0 flex items-center gap-2 md:hidden relative z-20">
            <SearchField
              autoFocus
              value={state.searchQuery}
              onChange={handleSearchChange}
              placeholder="Tìm tập, series hoặc kênh…"
            />
            <Button
              size="md"
              variant="ghost"
              onClick={() => setMobileSearchOpen(false)}
            >
              Đóng
            </Button>
          </div>
        )}

        <main className="flex-1 relative z-10">{body}</main>

        <div className="contents md:hidden">
          <MobileNavigation
            activeTab={
              screen === "Notebook"
                ? "notebook"
                : screen === "Library" || screen === "Watch"
                  ? "library"
                  : screen === "Review"
                    ? "review"
                    : screen === "Exams"
                      ? "exams"
                      : "home"
            }
            onSelectTab={(tab) => {
              if (tab === "home") state.navigate("Home");
              if (tab === "library") state.navigate("Library");
              if (tab === "review") state.navigate("Review");
              if (tab === "exams") state.navigate("Exams");
              if (tab === "notebook") state.navigate("Notebook");
            }}
            savedCount={state.summary ? state.summary.words + state.summary.cues : 0}
          />
        </div>
      </div>
    </div>
  );
};
