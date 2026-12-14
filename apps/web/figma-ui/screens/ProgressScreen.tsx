import React, { useMemo } from "react";
import { BookOpen, Brain, ClipboardCheck, Flame, Heart, Layers3, PlayCircle, Target, Trophy } from "lucide-react";
import { Button } from "../components/DesignSystem";
import type { AppState } from "../components/appState";
import { ApiDashboard, ApiStudyDay, endpoints } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { ErrorState, GridSkeleton, LoginPrompt } from "./common";
import { PageHeading, Panel, SectionTitle, StatTile, screenWrapper } from "./study-ui";

/** Mỗi lần lưu vị trí xem cách nhau ~15 giây, nên 4 lần ≈ 1 phút xem. */
const watchMinutes = (watch: number) => Math.round(watch / 4);
const activityCount = (day: ApiStudyDay) => day.reviews + day.exams + watchMinutes(day.watch);

function addDays(day: string, days: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const levels = ["bg-elevated", "bg-brand/25", "bg-brand/50", "bg-brand/75", "bg-brand"];

const Heatmap: React.FC<{ data: ApiDashboard }> = ({ data }) => {
  const byDay = useMemo(() => new Map(data.heatmap.map((day) => [day.day, day])), [data.heatmap]);
  // Cột theo tuần, bắt đầu thứ Hai.
  const start = data.heatmapFrom;
  const startWeekday = (new Date(start + "T00:00:00Z").getUTCDay() + 6) % 7;
  const days = Array.from({ length: 91 }, (_, i) => addDays(start, i));
  const max = Math.max(1, ...days.map((day) => (byDay.get(day) ? activityCount(byDay.get(day)!) : 0)));
  const cells = [...Array.from({ length: startWeekday }, () => null), ...days];
  return (
    <div className="overflow-x-auto">
      <div className="grid grid-rows-7 grid-flow-col gap-1 w-max" role="img" aria-label="Hoạt động 91 ngày gần nhất">
        {cells.map((day, i) => {
          if (!day) return <span key={`pad-${i}`} className="w-3.5 h-3.5" />;
          const entry = byDay.get(day);
          const count = entry ? activityCount(entry) : 0;
          const level = count === 0 ? 0 : Math.min(4, Math.ceil((count / max) * 4));
          return (
            <span
              key={day}
              title={`${day}: ${entry ? `${entry.reviews} lượt ôn, ${entry.exams} đề, ~${watchMinutes(entry.watch)} phút xem` : "không học"}`}
              className={`w-3.5 h-3.5 rounded-[3px] ${levels[level]}`}
            />
          );
        })}
      </div>
      <div className="mt-2 flex items-center gap-1 text-[11px] text-muted">
        Ít
        {levels.map((cls) => (
          <span key={cls} className={`w-3 h-3 rounded-[3px] ${cls}`} />
        ))}
        Nhiều
      </div>
    </div>
  );
};

export const ProgressScreen: React.FC<{ state: AppState; isMobile: boolean }> = ({ state, isMobile }) => {
  const dashboard = useAsync(
    (signal) => endpoints.dashboard(signal),
    [],
    state.isLoggedIn,
    state.isLoggedIn ? endpoints.peekDashboard() : null,
  );
  const wrapper = screenWrapper(isMobile);

  if (!state.isLoggedIn) {
    return (
      <div className={wrapper}>
        <PageHeading title="Tiến độ" />
        {state.authStatus === "loading" ? (
          <GridSkeleton count={3} />
        ) : (
          <LoginPrompt
            description="Đăng nhập bằng Google để theo dõi chuỗi ngày học, số thẻ đã thuộc và điểm luyện thi."
            onLogin={state.login}
          />
        )}
      </div>
    );
  }
  if (dashboard.error) {
    return (
      <div className={wrapper}>
        <PageHeading title="Tiến độ" />
        <ErrorState error={dashboard.error} onRetry={dashboard.reload} />
      </div>
    );
  }
  const data = dashboard.data;
  if (!data) {
    return (
      <div className={wrapper}>
        <PageHeading title="Tiến độ" />
        <GridSkeleton count={4} itemClassName="h-28 w-full" />
      </div>
    );
  }
  const { today, streak, totals } = data;
  return (
    <div className={wrapper}>
      <PageHeading
        title="Tiến độ"
        subtitle="Một ngày được tính là ngày học khi bạn xem video, ôn thẻ hoặc làm đề."
      />

      <div className={`grid gap-4 ${isMobile ? "grid-cols-1" : "lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"}`}>
        <Panel className="p-6 flex flex-col items-center justify-center text-center gap-2">
          <span className="w-16 h-16 rounded-full bg-brand-tint text-on-brand-tint flex items-center justify-center">
            <Flame className="w-8 h-8" />
          </span>
          <p className="text-5xl font-bold text-brand-ink tabular-nums">{streak.current}</p>
          <p className="font-semibold text-fg">ngày học liên tiếp</p>
          <p className="text-xs text-muted">
            Kỷ lục {streak.longest} ngày · {streak.activeDays} ngày học trong năm qua
          </p>
          {activityCount(today) === 0 && (
            <p className="mt-2 text-sm text-muted">Hôm nay bạn chưa học. Ôn vài thẻ để giữ chuỗi nhé!</p>
          )}
        </Panel>
        <Panel className="p-6 flex flex-col gap-4">
          <h2 className="md-title-large md-em text-ink">Hôm nay</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <StatTile icon={<Brain className="w-5 h-5" />} label="Lượt ôn thẻ" value={today.reviews} />
            <StatTile icon={<ClipboardCheck className="w-5 h-5" />} label="Đề đã làm" value={today.exams} />
            <StatTile icon={<PlayCircle className="w-5 h-5" />} label="Phút xem (ước tính)" value={watchMinutes(today.watch)} />
          </div>
          <SectionTitle>91 ngày gần nhất</SectionTitle>
          <Heatmap data={data} />
        </Panel>
      </div>

      <SectionTitle>Tổng quan</SectionTitle>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile icon={<Layers3 className="w-5 h-5" />} label="Thẻ ghi nhớ" value={totals.cards} />
        <StatTile icon={<Target className="w-5 h-5" />} label="Đã thuộc" value={totals.mastered} />
        <StatTile icon={<Brain className="w-5 h-5" />} label="Tổng lượt ôn" value={totals.reviews} />
        <StatTile icon={<Trophy className="w-5 h-5" />} label="Điểm đề trung bình" value={`${totals.averageScore}%`} />
        <StatTile icon={<ClipboardCheck className="w-5 h-5" />} label="Đề đã làm" value={totals.exams} />
        <StatTile icon={<BookOpen className="w-5 h-5" />} label="Từ đã lưu" value={totals.savedWords} />
        <StatTile icon={<Heart className="w-5 h-5" />} label="Câu đã lưu" value={totals.savedCues} />
        <StatTile icon={<Flame className="w-5 h-5" />} label="Thẻ đến hạn" value={totals.due} />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button iconLeft={<Brain className="w-4 h-4" />} onClick={() => state.navigate("Review")}>
          {totals.due ? `Ôn ${totals.due} thẻ đến hạn` : "Mở Ôn tập"}
        </Button>
        <Button variant="tonal" iconLeft={<ClipboardCheck className="w-4 h-4" />} onClick={() => state.navigate("Exams")}>
          Luyện thi JLPT
        </Button>
        <Button variant="secondary" iconLeft={<PlayCircle className="w-4 h-4" />} onClick={() => state.navigate("Library")}>
          Xem video
        </Button>
      </div>
    </div>
  );
};
