import React, { useEffect, useState } from "react";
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
import {
  Brand,
  Button,
  Header,
  MobileNavigation,
  SearchField,
  SidebarItem,
} from "./DesignSystem";
import type { AppState, ScreenId } from "./appState";
import { AuthScreen } from "../screens/AuthScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { LibraryScreen } from "../screens/LibraryScreen";
import { NotebookScreen } from "../screens/NotebookScreen";
import { WatchScreen } from "../screens/WatchScreen";
import { FlashcardsScreen } from "../screens/FlashcardsScreen";
import { ExamsScreen } from "../screens/ExamsScreen";
import { ProgressScreen } from "../screens/ProgressScreen";
import { checkpointEpisode, formatTime } from "../lib/mappers";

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
}> = ({ screen, state, collapsed, onToggleCollapse }) => {
  const resume = state.checkpoints[0];
  const showResume = !collapsed && Boolean(resume) && screen !== "Home" && screen !== "Watch";
  return (
    <aside
      aria-label="Điều hướng chính"
      className={`${
        collapsed ? "w-[88px] px-3" : "w-[252px] px-4"
      } kotoba-glass kotoba-glass-chrome shrink-0 border-y-0 border-l-0 flex flex-col justify-between py-4 select-none sticky top-0 h-screen overflow-y-auto`}
    >
      <div className="flex flex-col gap-6">
        <div
          className={`flex items-center pt-1 ${
            collapsed ? "justify-center gap-1.5" : "justify-between gap-2 px-1"
          }`}
        >
          <Brand size={collapsed ? "sm" : "md"} compact={collapsed} onClick={() => state.navigate("Home")} />
          <GlassButton
            material="tinted"
            size="sm"
            pull={false}
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
            title={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
            icon={collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            iconPosition="start"
            className="w-8 !px-0 shrink-0 bg-surface text-fg"
          />
        </div>

        <nav className="flex flex-col gap-2" aria-label="Menu chính">
          <SidebarItem
            icon={<Home className="w-4 h-4" />}
            label="Trang chủ"
            collapsed={collapsed}
            selected={screen === "Home"}
            onClick={() => state.navigate("Home")}
          />
          <SidebarItem
            icon={<Library className="w-4 h-4" />}
            label="Kho nội dung"
            collapsed={collapsed}
            selected={screen === "Library" || screen === "Watch"}
            onClick={() => state.navigate("Library")}
          />
          <SidebarItem
            icon={<BookOpen className="w-4 h-4" />}
            label="Sổ tay"
            collapsed={collapsed}
            selected={screen === "Notebook"}
            badgeCount={state.summary ? state.summary.words + state.summary.cues : 0}
            onClick={() => state.navigate("Notebook")}
          />
        </nav>

        <nav className="flex flex-col gap-2" aria-label="Luyện tập">
          {collapsed ? (
            <div className="mx-2 my-1 border-t border-[var(--glass-border)]" aria-hidden="true" />
          ) : (
            <div className="px-3 text-xs font-semibold text-muted">Luyện tập</div>
          )}
          <SidebarItem
            icon={<Layers3 className="w-4 h-4" />}
            label="Ôn tập"
            collapsed={collapsed}
            selected={screen === "Review"}
            onClick={() => state.navigate("Review")}
          />
          <SidebarItem
            icon={<ClipboardCheck className="w-4 h-4" />}
            label="Luyện thi JLPT"
            collapsed={collapsed}
            selected={screen === "Exams"}
            onClick={() => state.navigate("Exams")}
          />
          <SidebarItem
            icon={<BarChart3 className="w-4 h-4" />}
            label="Tiến độ"
            collapsed={collapsed}
            selected={screen === "Progress"}
            onClick={() => state.navigate("Progress")}
          />
        </nav>
      </div>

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
    </aside>
  );
};

/* ============================================================================
 * KHUNG ỨNG DỤNG (Desktop & Mobile) + 5 màn hình nối API
 * ========================================================================== */
export const ScreenViewport: React.FC<{ screen: ScreenId; state: AppState }> = ({ screen, state }) => {
  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.innerWidth < 768);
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
        return <LibraryScreen state={state} isMobile={isMobile} />;
      case "Watch":
        return <WatchScreen state={state} isMobile={isMobile} />;
      case "Auth":
        return <AuthScreen state={state} />;
      case "Notebook":
        return <NotebookScreen state={state} isMobile={isMobile} />;
      case "Review":
        return <FlashcardsScreen state={state} isMobile={isMobile} />;
      case "Exams":
        return <ExamsScreen state={state} isMobile={isMobile} />;
      case "Progress":
        return <ProgressScreen state={state} isMobile={isMobile} />;
    }
  })();

  if (isMobile) {
    return (
      <div className="flex-1 flex flex-col justify-between bg-transparent relative">
        <Header
          isMobile
          searchQuery={state.searchQuery}
          onSearchChange={handleSearchChange}
          onOpenMobileSearch={() => setMobileSearchOpen((v) => !v)}
          isLoggedIn={state.isLoggedIn}
          userName={state.userName}
          onOpenAuth={() => state.navigate("Auth")}
          onNavigateHome={() => state.navigate("Home")}
          theme={state.theme}
          onToggleTheme={state.toggleTheme}
        />

        {mobileSearchOpen && (
          <div className="p-3 bg-surface border-b border-line flex items-center gap-2">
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

        <main className="flex-1">{body}</main>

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
    );
  }

  // Desktop: Sidebar (thu gọn được) + Header 72px + nội dung
  return (
    <div className="flex-1 flex bg-transparent w-full">
      <DesktopSidebar
        screen={screen}
        state={state}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebar}
      />
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          searchQuery={state.searchQuery}
          onSearchChange={handleSearchChange}
          isLoggedIn={state.isLoggedIn}
          userName={state.userName}
          onOpenAuth={() => state.navigate("Auth")}
          onNavigateHome={() => state.navigate("Home")}
          theme={state.theme}
          onToggleTheme={state.toggleTheme}
        />
        <main className="flex-1">{body}</main>
      </div>
    </div>
  );
};
