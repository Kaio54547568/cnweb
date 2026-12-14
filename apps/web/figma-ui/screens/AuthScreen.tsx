import React, { useEffect, useState } from "react";
import { ArrowLeft, BookOpen, CheckCircle2, Layers3, Settings, ShieldCheck, Subtitles } from "lucide-react";
import { GlassButton, GlassSelect } from "@/components/liquid-glass";
import { heroSrcSet } from "../lib/hero-image";
import { GlassPanel } from "../components/GlassPanel";
import { Brand, Button, IconButton, TextField, getInitials } from "../components/DesignSystem";
import { SakuraDriftBackdrop, ScreentoneAccent } from "../components/kotoba-visuals";
import type { AppState } from "../components/appState";

const LEVELS = ["", "N5", "N4", "N3", "N2", "N1"];
const UNSET_LEVEL = "__UNSET__";

const GoogleIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="w-4 h-4 shrink-0">
    <path
      fill="#EA4335"
      d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12Z"
    />
    <path fill="#34A853" d="M3.5 7.4l3.2 2.3C7.6 7.8 9.6 6.4 12 6.4c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 8.3 2.4 5.1 4.5 3.5 7.4Z" opacity=".95" />
    <path fill="#FBBC05" d="M12 21.6c2.5 0 4.6-.8 6.2-2.2l-2.9-2.4c-.8.6-1.9 1-3.3 1-2.5 0-4.7-1.7-5.5-4.1l-3.2 2.5c1.6 3.1 4.9 5.2 8.7 5.2Z" opacity=".95" />
    <path fill="#4285F4" d="M21.2 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.4-1.1 2.4-2.1 3.1l2.9 2.4c1.7-1.6 3-4 3-7.8Z" opacity=".95" />
  </svg>
);

const HIGHLIGHTS = [
  {
    icon: <Subtitles className="w-4 h-4" />,
    tone: "bg-rose-500/15 text-rose-700 dark:bg-rose-400/20 dark:text-rose-200",
    title: "Phụ đề Nhật–Việt & Furigana đồng bộ",
    desc: "Bấm bất kỳ từ nào ngay trên video để tra nghĩa tức thì.",
  },
  {
    icon: <BookOpen className="w-4 h-4" />,
    tone: "bg-sky-500/15 text-sky-700 dark:bg-sky-400/20 dark:text-sky-200",
    title: "Lưu câu & từ vào Sổ tay",
    desc: "Mọi từ vựng và mẫu câu yêu thích tự động theo tài khoản.",
  },
  {
    icon: <Layers3 className="w-4 h-4" />,
    tone: "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-200",
    title: "Ôn tập Flashcard SM-2 & Luyện thi JLPT",
    desc: "Theo dõi chuỗi ngày học và đồng bộ trên mọi thiết bị.",
  },
];

/** Trang đăng nhập & hồ sơ tách riêng hoàn toàn (không chung sidebar/header chính). */
export const AuthScreen: React.FC<{ state: AppState }> = ({ state }) => {
  const { profile } = state;
  const [name, setName] = useState("");
  const [level, setLevel] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setName(profile?.displayName ?? "");
    setLevel(profile?.jlptLevel ?? "");
  }, [profile?.displayName, profile?.jlptLevel]);

  const dirty = (profile?.displayName ?? "") !== name.trim() || (profile?.jlptLevel ?? "") !== level;

  const backTarget = state.previousScreen === "Auth" ? "Home" : state.previousScreen;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!dirty || saving) return;
    setSaving(true);
    const ok = await state.updateProfile({
      displayName: name.trim() === "" ? null : name.trim().slice(0, 80),
      jlptLevel: level === "" ? null : level,
    });
    setSaving(false);
    if (ok) state.notify("Đã lưu hồ sơ");
  };

  const remove = async () => {
    setDeleting(true);
    await state.deleteAccount();
    setDeleting(false);
  };

  return (
    <div className="min-h-[100dvh] w-full relative flex flex-col overflow-x-clip">
      {state.siteSettings.kanjiBackground && <SakuraDriftBackdrop />}

      {/* Thanh điều hướng tối giản riêng của trang Đăng nhập */}
      <header className="relative z-20 flex items-center justify-between gap-4 px-5 sm:px-8 py-4 max-w-5xl w-full mx-auto">
        <Brand size="md" showSubtitle onClick={() => state.navigate("Home")} />
        <div className="flex items-center gap-2.5">
          <GlassButton
            material="clear"
            size="md"
            onClick={() => state.navigate(backTarget)}
            icon={<ArrowLeft />}
            iconPosition="start"
            className="text-fg"
          >
            Quay lại
          </GlassButton>
          <IconButton
            ariaLabel="Cài đặt trang web"
            icon={<Settings className="w-4 h-4" />}
            onClick={state.openSettings}
          />
        </div>
      </header>

      {/* Khối chính giữa trang */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 pb-10 pt-2">
        <GlassPanel
          variant="elevated"
          radius={30}
          className="kotoba-animate-modal relative overflow-hidden w-full max-w-4xl grid grid-cols-1 lg:grid-cols-[1.05fr_1fr]"
        >
          {/* Cột trái: Showcase Kotoba × Puku */}
          <div className="relative flex flex-col justify-between bg-gradient-to-br from-rose-500/[0.08] via-amber-500/[0.06] to-sky-500/[0.10] border-b lg:border-b-0 lg:border-r border-[var(--glass-border)]">
            <div className="relative h-48 sm:h-56 overflow-hidden">
              <img
                srcSet={heroSrcSet}
                sizes="(min-width: 1024px) 460px, min(896px, 100vw - 32px)"
                src="/kotoba-hero-puku.jpg"
                alt="Linh thú Puku đồng hành học tiếng Nhật trên Kotoba"
                className="w-full h-full object-cover object-center"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-slate-950/20 to-transparent"
              />
              <div className="absolute inset-x-5 bottom-4 flex items-end justify-between gap-3">
                <div>
                  <span
                    lang="ja"
                    className="inline-block px-2.5 py-0.5 rounded-full bg-white/85 text-[#9c2317] text-xs font-bold font-jp mb-1.5"
                  >
                    毎日少しずつ
                  </span>
                  <p className="text-lg sm:text-xl font-bold text-white leading-snug">
                    Học tiếng Nhật tự nhiên mỗi ngày
                  </p>
                </div>
              </div>
            </div>

            <div className="p-6 flex flex-col gap-4">
              {HIGHLIGHTS.map((item) => (
                <div key={item.title} className="flex items-start gap-3">
                  <span className={`w-8 h-8 rounded-[10px] shrink-0 flex items-center justify-center ${item.tone}`}>
                    {item.icon}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink">{item.title}</p>
                    <p className="text-xs text-muted leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Cột phải: Form Đăng nhập hoặc Hồ sơ tài khoản */}
          <div className="relative p-6 sm:p-8 flex flex-col justify-center gap-5">
            <ScreentoneAccent className="absolute top-0 right-0 w-40 h-28" />

            {state.isLoggedIn ? (
              <>
                <div className="relative z-10 flex items-center gap-4">
                  <span className="w-14 h-14 rounded-full bg-brand-tint text-lg font-bold text-on-brand-tint flex items-center justify-center shrink-0">
                    {getInitials(state.userName)}
                  </span>
                  <div className="min-w-0">
                    <h1 className="md-headline-small md-em text-ink truncate">{state.userName}</h1>
                    <p className="text-sm text-muted">
                      {profile?.role === "EDITOR" ? "Biên tập viên" : "Học viên"} · Tiến độ và Sổ tay được đồng bộ
                    </p>
                  </div>
                </div>

                <form onSubmit={save} className="relative z-10 flex flex-col gap-4">
                  <TextField
                    id="profile-name"
                    label="Tên hiển thị"
                    value={name}
                    onChange={setName}
                    placeholder="Tên của bạn (tối đa 80 ký tự)"
                  />
                  <GlassSelect
                    label="Trình độ tiếng Nhật"
                    size="lg"
                    value={level || UNSET_LEVEL}
                    active={Boolean(level)}
                    onValueChange={(next) => setLevel(!next || next === UNSET_LEVEL ? "" : next)}
                    options={LEVELS.map((value) => ({
                      value: value || UNSET_LEVEL,
                      label: value === "" ? "Chưa chọn" : value,
                    }))}
                  />
                  <Button type="submit" variant="primary" size="lg" fullWidth disabled={!dirty || saving}>
                    {saving ? "Đang lưu…" : "Lưu hồ sơ"}
                  </Button>
                </form>

                <div className="relative z-10 flex flex-col gap-2">
                  <Button variant="tonal" size="lg" fullWidth onClick={() => state.navigate("Notebook")}>
                    Mở Sổ tay
                  </Button>
                  {profile?.role === "EDITOR" && (
                    <GlassButton
                      asChild
                      material="clear"
                      size="lg"
                      className="w-full text-fg"
                    >
                      <a href="/editorial">Mở trang biên tập</a>
                    </GlassButton>
                  )}
                  <Button variant="ghost" size="md" fullWidth onClick={state.logout}>
                    Đăng xuất
                  </Button>
                </div>

                <div className="relative z-10 pt-4 border-t border-line flex flex-col gap-2">
                  {confirmDelete ? (
                    <>
                      <p className="text-sm text-muted">
                        Xóa tài khoản sẽ xóa liên kết Google, hồ sơ, Sổ tay và tiến độ xem. Không thể hoàn tác.
                      </p>
                      <div className="flex gap-2">
                        <Button variant="destructive" size="md" onClick={remove} disabled={deleting}>
                          {deleting ? "Đang xóa…" : "Xóa vĩnh viễn"}
                        </Button>
                        <Button variant="ghost" size="md" onClick={() => setConfirmDelete(false)} disabled={deleting}>
                          Hủy
                        </Button>
                      </div>
                    </>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)} className="self-start text-danger">
                      Xóa tài khoản…
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <div className="relative z-10 flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <span className="inline-flex items-center gap-1.5 w-fit px-3 py-1 rounded-full bg-brand-tint text-on-brand-tint text-xs font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Tài khoản Kotoba
                  </span>
                  <h1 className="md-headline-medium md-em text-ink">Đăng nhập</h1>
                  <p className="text-sm font-medium text-muted leading-relaxed">
                    Đăng nhập nhanh bằng Google để lưu từ vựng, câu phụ đề, flashcard và tiến độ xem trên mọi thiết bị.
                  </p>
                </div>

                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  iconLeft={
                    <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center">
                      <GoogleIcon />
                    </span>
                  }
                  onClick={state.login}
                  disabled={state.authStatus === "loading"}
                >
                  Đăng nhập bằng Google
                </Button>

                <div className="rounded-[16px] border border-[var(--glass-border)] bg-white/40 dark:bg-white/5 p-4 flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-300 shrink-0 mt-0.5" />
                  <p className="text-xs text-muted leading-relaxed">
                    Lần đầu đăng nhập, Kotoba tự tạo tài khoản học viên. Chúng tôi chỉ lưu mã định danh Google, không
                    lưu mật khẩu.{" "}
                    <a href="/privacy" className="text-focus font-semibold hover:underline">
                      Xem chính sách quyền riêng tư
                    </a>
                  </p>
                </div>
              </div>
            )}
          </div>
        </GlassPanel>
      </main>
    </div>
  );
};
