import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GlassButton } from "@/components/liquid-glass";
import {
  ArrowRight, BookOpen, Brain, Check, CheckCircle2, Clock3, HelpCircle, Layers3, Pencil, Plus, RotateCw, Target, Trash2, Volume2,
} from "lucide-react";
import { Button, EmptyState, IconButton, ProgressBar, SearchField } from "../components/DesignSystem";
import { EditorialIllustration, HankoStamp } from "../components/kotoba-visuals";
import type { AppState } from "../components/appState";
import { ApiBookmarkItem, ApiCard, ApiCardInput, ApiDeck, ApiError, ApiRating, ApiStarterDeck, endpoints } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { ErrorState, GridSkeleton, LoginPrompt } from "./common";
import {
  BackButton, LevelBadge, Modal, PageHeading, Panel, SectionTitle, StatTile, formatDateTime, inputClass,
  screenWrapper, speakJapanese, useClock,
} from "./study-ui";

type View = { kind: "library" } | { kind: "deck"; id: string } | { kind: "starter"; deck: ApiStarterDeck } | {
  kind: "session";
  cards: ApiCard[];
  back: View;
};

const statusLabel = { learning: "Đang học", reviewing: "Đang ôn", mastered: "Đã thuộc" } as const;

export const FlashcardsScreen: React.FC<{ state: AppState; isMobile: boolean }> = ({ state, isMobile }) => {
  const [view, setView] = useState<View>({ kind: "library" });
  const [helpOpen, setHelpOpen] = useState(false);
  const wrapper = screenWrapper(isMobile);

  if (!state.isLoggedIn) {
    return (
      <div className={wrapper}>
        <PageHeading
          title="Ôn tập"
          titleAdornment={<DueHelpButton onClick={() => setHelpOpen(true)} />}
        />
        {state.authStatus === "loading" ? (
          <GridSkeleton count={3} />
        ) : (
          <LoginPrompt
            description="Đăng nhập bằng Google để tạo bộ thẻ, ôn theo lịch lặp lại ngắt quãng (SM-2) và đồng bộ trên mọi thiết bị."
            onLogin={state.login}
          />
        )}
        {helpOpen && <DueHelpModal onClose={() => setHelpOpen(false)} />}
      </div>
    );
  }

  const go = (next: View) => {
    setView(next);
    window.scrollTo({ top: 0 });
  };

  const screen = (() => {
    switch (view.kind) {
      case "deck":
        return <DeckDetail key={view.id} id={view.id} state={state} wrapper={wrapper} go={go} onOpenHelp={() => setHelpOpen(true)} />;
      case "starter":
        return <StarterPreview deck={view.deck} state={state} wrapper={wrapper} go={go} />;
      case "session":
        return (
          <ReviewSession cards={view.cards} state={state} wrapper={wrapper} onClose={() => go(view.back)} />
        );
      default:
        return <Library state={state} wrapper={wrapper} isMobile={isMobile} go={go} onOpenHelp={() => setHelpOpen(true)} />;
    }
  })();

  return (
    <>
      {screen}
      {helpOpen && <DueHelpModal onClose={() => setHelpOpen(false)} />}
    </>
  );
};

/* ------------------------------------------------------------------ Giải thích cơ chế đến hạn */

const DueHelpButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label="Giải thích cơ chế đến hạn khi ôn tập"
    title="Cơ chế đến hạn hoạt động như thế nào?"
    className="kotoba-glass-control kotoba-glass-button inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
  >
    <HelpCircle className="w-4 h-4" />
  </button>
);

const DueHelpModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <Modal
    title="Cơ chế “đến hạn” khi ôn tập"
    description="Hệ thống tự động hẹn lịch ôn lại từng từ đúng lúc bạn sắp quên (lặp lại ngắt quãng SM-2) — bạn không cần tự đặt hạn thủ công."
    size="lg"
    onClose={onClose}
    footer={
      <Button rendering="css" onClick={onClose}>
        Đã hiểu
      </Button>
    }
  >
    <div className="flex flex-col gap-4 text-sm text-fg leading-relaxed">
      <div className="rounded-[16px] border border-[var(--glass-border)] bg-canvas/60 p-4 flex flex-col gap-2">
        <p className="font-bold text-ink">1. Sổ tay và Bộ thẻ ôn tập tách biệt</p>
        <p className="text-muted">
          Từ vựng bạn lưu khi xem video sẽ nằm ở <strong className="text-fg">Sổ tay</strong> và chưa có lịch ôn.
          Khi bạn thêm từ vào một <strong className="text-fg">bộ thẻ</strong> trong mục Ôn tập, thẻ đó mới được tạo lịch nhắc tự động.
        </p>
      </div>

      <div className="rounded-[16px] border border-[var(--glass-border)] bg-canvas/60 p-4 flex flex-col gap-2">
        <p className="font-bold text-ink">2. Thẻ mới thêm sẽ “đến hạn” ngay lập tức</p>
        <p className="text-muted">
          Mỗi thẻ mới tạo hoặc mới chọn từ Sổ tay vào bộ đều sẵn sàng để bạn bấm <strong className="text-fg">Ôn ngay</strong>.
        </p>
      </div>

      <div className="rounded-[16px] border border-[var(--glass-border)] bg-canvas/60 p-4 flex flex-col gap-2.5">
        <p className="font-bold text-ink">3. Tự giãn lịch theo mức độ nhớ sau mỗi lần ôn</p>
        <ul className="grid gap-1.5 text-muted">
          <li>
            <strong className="text-on-danger-tint">Quên:</strong> đặt lại từ đầu, hẹn gặp lại sau <strong className="text-fg">1 phút</strong>.
          </li>
          <li>
            <strong className="text-fg">Khó:</strong> giãn nhẹ (<strong className="text-fg">1 ngày</strong>, các lần sau ~1,2× khoảng cũ).
          </li>
          <li>
            <strong className="text-success">Nhớ:</strong> giãn chuẩn (<strong className="text-fg">1 ngày → 6 ngày → vài tuần</strong>).
          </li>
          <li>
            <strong className="text-brand-ink">Dễ:</strong> giãn nhanh hơn (tối thiểu <strong className="text-fg">4 ngày</strong>).
          </li>
        </ul>
      </div>

      <div className="rounded-[16px] border border-[var(--glass-border)] bg-canvas/60 p-4 flex flex-col gap-2">
        <p className="font-bold text-ink">4. Khi nào thẻ hiện lại là “đến hạn”?</p>
        <p className="text-muted">
          Sau khi ôn xong, thẻ tạm ẩn khỏi hàng đợi cho tới đúng ngày giờ hệ thống đã hẹn. Tới mốc đó, thẻ tự động hiện lại trong mục <strong className="text-fg">đến hạn</strong> để bạn ôn tiếp.
        </p>
      </div>
    </div>
  </Modal>
);

/* ------------------------------------------------------------------ Thư viện bộ thẻ */

const Library: React.FC<{
  state: AppState;
  wrapper: string;
  isMobile: boolean;
  go: (view: View) => void;
  onOpenHelp: () => void;
}> = ({
  state,
  wrapper,
  isMobile,
  go,
  onOpenHelp,
}) => {
  const decks = useAsync((signal) => endpoints.decks(signal), [], true, endpoints.peekDecks());
  const starters = useAsync((signal) => endpoints.starterDecks(signal), [], true, endpoints.peekStarterDecks());
  const [creating, setCreating] = useState(false);
  const [starting, setStarting] = useState(false);
  const stats = decks.data?.stats;

  const reviewAll = async () => {
    setStarting(true);
    try {
      const { cards } = await endpoints.due();
      if (cards.length) go({ kind: "session", cards, back: { kind: "library" } });
      else state.notify("Không có thẻ nào đến hạn.");
    } catch (error) {
      state.fail(error);
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className={wrapper}>
      <PageHeading
        title="Ôn tập"
        titleAdornment={<DueHelpButton onClick={onOpenHelp} />}
        subtitle="Flashcard lặp lại ngắt quãng (SM-2): thẻ khó gặp lại sớm, thẻ dễ giãn dần."
        actions={
          <>
            <Button
              variant="primary"
              iconLeft={<Brain className="w-4 h-4" />}
              disabled={!stats?.due || starting}
              loading={starting}
              onClick={reviewAll}
            >
              {stats?.due ? `Ôn ${stats.due} thẻ đến hạn` : "Chưa có thẻ đến hạn"}
            </Button>
            <Button variant="tonal" iconLeft={<Plus className="w-4 h-4" />} onClick={() => setCreating(true)}>
              Tạo bộ thẻ
            </Button>
          </>
        }
      />

      {decks.error ? (
        <ErrorState error={decks.error} onRetry={decks.reload} />
      ) : !decks.data ? (
        <GridSkeleton count={4} itemClassName="h-32 w-full" />
      ) : (
        <>
          <Panel className="p-5 grid gap-5 lg:grid-cols-2">
            <div className="grid grid-cols-2 gap-3">
              <StatTile icon={<Layers3 className="w-5 h-5" />} label="Tổng số thẻ" value={stats!.cards} />
              <StatTile icon={<Clock3 className="w-5 h-5" />} label="Đến hạn" value={stats!.due} />
              <StatTile icon={<Brain className="w-5 h-5" />} label="Lượt ôn" value={stats!.reviews} />
              <StatTile icon={<Target className="w-5 h-5" />} label="Nhớ được" value={`${stats!.accuracy}%`} />
            </div>
            <div className="grid grid-cols-1 gap-3 content-center">
              {(["learning", "reviewing", "mastered"] as const).map((status) => (
                <ProgressBar
                  key={status}
                  label={`${statusLabel[status]} · ${stats![status]}`}
                  percent={stats!.cards ? Math.round((stats![status] / stats!.cards) * 100) : 0}
                  size="md"
                />
              ))}
            </div>
          </Panel>

          <SectionTitle>Bộ thẻ của tôi</SectionTitle>
          {decks.data.decks.length === 0 ? (
            <EmptyState
              title="Chưa có bộ thẻ nào"
              description="Tạo bộ thẻ riêng, thêm từ từ Sổ tay, hoặc thêm một bộ mẫu bên dưới."
              actionLabel="Tạo bộ thẻ đầu tiên"
              onAction={() => setCreating(true)}
            />
          ) : (
            <div className={`grid gap-4 ${isMobile ? "grid-cols-1" : "md:grid-cols-2 xl:grid-cols-3"}`}>
              {decks.data.decks.map((deck) => (
                <button
                  key={deck.id}
                  type="button"
                  onMouseEnter={() => endpoints.prefetchDeck(deck.id)}
                  onFocus={() => endpoints.prefetchDeck(deck.id)}
                  onClick={() => go({ kind: "deck", id: deck.id })}
                  className="kotoba-glass kotoba-glass-button text-left p-5 rounded-[18px] hover:border-brand/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="w-11 h-11 rounded-[12px] bg-brand-tint text-on-brand-tint flex items-center justify-center">
                      <Layers3 className="w-5 h-5" />
                    </span>
                    {deck.dueCount > 0 ? (
                      <span className="text-xs font-semibold text-brand-ink">{deck.dueCount} đến hạn</span>
                    ) : (
                      <span className="text-xs text-success">Đã ôn xong</span>
                    )}
                  </div>
                  <h3 className="font-semibold text-fg">{deck.name}</h3>
                  <p className="text-xs text-muted line-clamp-2 min-h-8">{deck.description || "Bộ thẻ cá nhân"}</p>
                  <p className="text-xs text-muted">{deck.cardCount} thẻ</p>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      <SectionTitle>Bộ thẻ mẫu</SectionTitle>
      {starters.error ? (
        <ErrorState error={starters.error} onRetry={starters.reload} />
      ) : !starters.data ? (
        <GridSkeleton count={3} itemClassName="h-28 w-full" />
      ) : (
        <div className={`grid gap-4 ${isMobile ? "grid-cols-1" : "md:grid-cols-2 xl:grid-cols-3"}`}>
          {starters.data.decks.map((deck) => (
            <button
              key={deck.id}
              type="button"
              onClick={() => go({ kind: "starter", deck })}
              className="kotoba-glass kotoba-glass-button text-left p-5 rounded-[18px] hover:border-brand/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-fg">{deck.title}</h3>
                <LevelBadge level={deck.level} />
              </div>
              <p className="text-xs text-muted">{deck.description}</p>
              <p className="text-xs text-brand-ink font-semibold inline-flex items-center gap-1">
                {deck.words.length} thẻ · Xem <ArrowRight className="w-3.5 h-3.5" />
              </p>
            </button>
          ))}
        </div>
      )}

      {creating && (
        <DeckForm
          onClose={() => setCreating(false)}
          onSaved={(deck) => {
            setCreating(false);
            go({ kind: "deck", id: deck.id });
          }}
          state={state}
        />
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ Bộ mẫu */

const StarterPreview: React.FC<{ deck: ApiStarterDeck; state: AppState; wrapper: string; go: (view: View) => void }> = ({
  deck,
  state,
  wrapper,
  go,
}) => {
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try {
      const created = await endpoints.importStarter(deck.id);
      state.notify(`Đã thêm bộ “${deck.title}”`);
      go({ kind: "deck", id: created.id });
    } catch (error) {
      state.fail(error);
      setBusy(false);
    }
  };
  return (
    <div className={wrapper}>
      <BackButton label="Ôn tập" onClick={() => go({ kind: "library" })} />
      <PageHeading
        title={deck.title}
        subtitle={deck.description}
        actions={
          <Button iconLeft={<Plus className="w-4 h-4" />} loading={busy} disabled={busy} onClick={add}>
            Thêm vào bộ thẻ của tôi
          </Button>
        }
      />
      <div className="flex items-center gap-2">
        <LevelBadge level={deck.level} />
        <span className="text-sm text-muted">{deck.words.length} thẻ · bộ mẫu</span>
      </div>
      <Panel className="divide-y divide-line">
        {deck.words.map((word) => (
          <div key={word.word} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <ruby lang="ja" className="font-jp text-xl text-fg">
              {word.word}
              <rt>{word.reading}</rt>
            </ruby>
            <span className="text-sm text-muted">{word.meaning}</span>
          </div>
        ))}
      </Panel>
    </div>
  );
};

/* ------------------------------------------------------------------ Chi tiết bộ thẻ */

const cardsPerPage = 40;

const DeckDetail: React.FC<{
  id: string;
  state: AppState;
  wrapper: string;
  go: (view: View) => void;
  onOpenHelp: () => void;
}> = ({
  id,
  state,
  wrapper,
  go,
  onOpenHelp,
}) => {
  const detail = useAsync((signal) => endpoints.deck(id, signal), [id], true, endpoints.peekDeck(id));
  const now = useClock();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const listHeader = React.useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [cardForm, setCardForm] = useState<ApiCard | "new" | null>(null);
  const [deleting, setDeleting] = useState<ApiCard | "deck" | null>(null);
  const [importingModalOpen, setImportingModalOpen] = useState(false);

  const deck = detail.data;
  const due = useMemo(
    () => (deck && now ? deck.cards.filter((card) => new Date(card.dueAt).getTime() <= now) : []),
    [deck, now],
  );
  const nextDueAt = useMemo(() => {
    if (!deck || !deck.cards.length || due.length > 0) return null;
    let earliest = Infinity;
    for (const card of deck.cards) {
      const ts = new Date(card.dueAt).getTime();
      if (Number.isFinite(ts) && ts < earliest) earliest = ts;
    }
    return Number.isFinite(earliest) ? earliest : null;
  }, [deck, due.length]);
  const existingEntryIds = useMemo(
    () => new Set((deck?.cards ?? []).map((card) => card.entryId).filter((id): id is string => Boolean(id))),
    [deck],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (deck?.cards ?? []).filter((card) =>
      `${card.word} ${card.reading} ${card.meaning}`.toLowerCase().includes(q),
    );
  }, [deck, query]);

  // Only page the rendered list. Search and the review queue must see the entire deck.
  const pages = Math.max(1, Math.ceil(filtered.length / cardsPerPage));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * cardsPerPage, currentPage * cardsPerPage);
  const changePage = (next: number) => {
    setPage(next);
    listHeader.current?.scrollIntoView({ block: "start" });
    listHeader.current?.focus({ preventScroll: true });
  };

  if (detail.error) {
    return (
      <div className={wrapper}>
        <BackButton label="Ôn tập" onClick={() => go({ kind: "library" })} />
        <ErrorState error={detail.error} onRetry={detail.reload} />
      </div>
    );
  }
  if (!deck) {
    return (
      <div className={wrapper}>
        <GridSkeleton count={3} itemClassName="h-24 w-full" />
      </div>
    );
  }

  const confirmDelete = async () => {
    const target = deleting;
    setDeleting(null);
    try {
      if (target === "deck") {
        await endpoints.deleteDeck(deck.id);
        state.notify("Đã xóa bộ thẻ");
        go({ kind: "library" });
      } else if (target) {
        await endpoints.deleteCard(target.id);
        state.notify("Đã xóa thẻ");
        detail.reload();
      }
    } catch (error) {
      state.fail(error);
    }
  };

  return (
    <div className={wrapper}>
      <BackButton label="Ôn tập" onClick={() => go({ kind: "library" })} />
      <PageHeading
        title={deck.name}
        subtitle={deck.description || "Bộ thẻ cá nhân"}
        actions={
          <>
            <Button variant="secondary" iconLeft={<Pencil className="w-4 h-4" />} onClick={() => setEditing(true)}>
              Sửa bộ
            </Button>
            <Button variant="tonal" iconLeft={<Plus className="w-4 h-4" />} onClick={() => setCardForm("new")}>
              Thêm thẻ
            </Button>
          </>
        }
      />

      <Panel className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="w-14 h-14 rounded-[16px] bg-brand-tint text-on-brand-tint flex items-center justify-center shrink-0">
            <Brain className="w-7 h-7" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-lg font-semibold text-fg">
                {deck.cards.length === 0
                  ? "Chưa có thẻ nào"
                  : due.length > 0
                    ? `${due.length} thẻ đến hạn`
                    : "Đã ôn xong hôm nay"}
              </p>
              <DueHelpButton onClick={onOpenHelp} />
            </div>
            <p className="text-sm text-muted">
              {deck.cards.length === 0
                ? "Thêm thẻ tay hoặc chọn từ Sổ tay để bắt đầu ôn"
                : nextDueAt !== null
                  ? `${deck.cards.length} thẻ trong bộ · Lần ôn tiếp theo: ${formatDateTime(nextDueAt)}`
                  : `${deck.cards.length} thẻ trong bộ`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            iconLeft={<BookOpen className="w-4 h-4" />}
            onClick={() => setImportingModalOpen(true)}
          >
            Thêm từ Sổ tay
          </Button>
          <Button
            iconRight={<ArrowRight className="w-4 h-4" />}
            disabled={!due.length}
            onClick={() => go({ kind: "session", cards: due, back: { kind: "deck", id: deck.id } })}
          >
            Ôn ngay
          </Button>
        </div>
      </Panel>

      <div ref={listHeader} tabIndex={-1} className="scroll-mt-24 flex flex-wrap items-center justify-between gap-3">
        <SectionTitle>Các thẻ</SectionTitle>
        <div className="w-full sm:w-72">
          <SearchField value={query} onChange={(value) => { setQuery(value); setPage(1); }} placeholder="Tìm thẻ…" />
        </div>
      </div>

      {deck.cards.length === 0 ? (
        <EmptyState
          title="Bộ thẻ còn trống"
          description="Thêm thẻ bằng tay hoặc chép các từ đã lưu trong Sổ tay khi xem video."
          actionLabel="Thêm thẻ"
          onAction={() => setCardForm("new")}
        />
      ) : filtered.length === 0 ? (
        <EmptyState title="Không tìm thấy thẻ" description="Thử từ khóa khác." />
      ) : (
        <Panel className="divide-y divide-line">
          {visible.map((card) => {
            const isDue = now > 0 && new Date(card.dueAt).getTime() <= now;
            return (
              <div key={card.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <ruby lang="ja" className="font-jp text-xl font-medium text-fg">
                      {card.word}
                      <rt>{card.reading}</rt>
                    </ruby>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-elevated text-muted">
                      {statusLabel[card.status]}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-muted">{card.meaning}</p>
                  <p className="mt-1 text-[11px] text-muted">
                    {isDue ? "Đến hạn ôn" : `Ôn lại: ${formatDateTime(card.dueAt)}`}
                  </p>
                </div>
                <div className="flex gap-1">
                  <IconButton
                    rendering="css"
                    ariaLabel="Sửa thẻ"
                    variant="ghost"
                    icon={<Pencil className="w-4 h-4" />}
                    onClick={() => setCardForm(card)}
                  />
                  <IconButton
                    rendering="css"
                    ariaLabel="Xóa thẻ"
                    variant="ghost"
                    icon={<Trash2 className="w-4 h-4 text-danger" />}
                    onClick={() => setDeleting(card)}
                  />
                </div>
              </div>
            );
          })}
        </Panel>
      )}

      {pages > 1 && (
        <nav aria-label="Phân trang thẻ" className="flex flex-wrap items-center justify-center gap-3">
          <Button variant="secondary" disabled={currentPage === 1} onClick={() => changePage(currentPage - 1)}>
            Trước
          </Button>
          <span className="text-sm text-muted" aria-live="polite">Trang {currentPage}/{pages}</span>
          <Button variant="secondary" disabled={currentPage === pages} onClick={() => changePage(currentPage + 1)}>
            Sau
          </Button>
        </nav>
      )}

      <div>
        <Button variant="ghost" iconLeft={<Trash2 className="w-4 h-4" />} onClick={() => setDeleting("deck")}>
          Xóa bộ thẻ
        </Button>
      </div>

      {editing && (
        <DeckForm
          deck={deck}
          state={state}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            detail.reload();
          }}
        />
      )}
      {cardForm && (
        <CardForm
          deckId={deck.id}
          card={cardForm === "new" ? undefined : cardForm}
          state={state}
          onClose={() => setCardForm(null)}
          onSaved={() => {
            setCardForm(null);
            detail.reload();
          }}
        />
      )}
      {importingModalOpen && (
        <ImportBookmarksModal
          deckId={deck.id}
          existingEntryIds={existingEntryIds}
          state={state}
          onClose={() => setImportingModalOpen(false)}
          onImported={(added) => {
            setImportingModalOpen(false);
            state.notify(added ? `Đã thêm ${added} từ từ Sổ tay` : "Không có từ mới nào được thêm");
            detail.reload();
          }}
        />
      )}
      {deleting && (
        <Modal
          title={deleting === "deck" ? "Xóa bộ thẻ?" : "Xóa thẻ?"}
          description={
            deleting === "deck"
              ? "Mọi thẻ và lịch ôn trong bộ này sẽ bị xóa."
              : `Thẻ “${deleting.word}” và lịch ôn của nó sẽ bị xóa.`
          }
          onClose={() => setDeleting(null)}
          footer={
            <>
              <Button rendering="css" variant="secondary" onClick={() => setDeleting(null)}>
                Hủy
              </Button>
              <Button rendering="css" variant="destructive" onClick={confirmDelete}>
                Xóa
              </Button>
            </>
          }
        />
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ Chọn từ từ Sổ tay */

type WordBookmark = Extract<ApiBookmarkItem, { kind: "word"; available: true }>;

function bookmarkMeaning(item: WordBookmark): string {
  const vi = item.entry.glosses.find((g) => g.lang === "vi")?.text;
  if (vi) return vi;
  return item.entry.glosses
    .map((g) => g.text)
    .filter(Boolean)
    .slice(0, 3)
    .join("; ");
}

const ImportBookmarksModal: React.FC<{
  deckId: string;
  existingEntryIds: Set<string>;
  state: AppState;
  onClose: () => void;
  onImported: (added: number) => void;
}> = ({ deckId, existingEntryIds, state, onClose, onImported }) => {
  const [items, setItems] = useState<WordBookmark[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [submitting, setSubmitting] = useState(false);

  const loadPage = useCallback(async (targetPage: number, append: boolean, signal?: AbortSignal) => {
    if (append) setLoadingMore(true);
    else {
      setLoading(true);
      setError(null);
    }
    try {
      const res = await endpoints.bookmarks(targetPage, signal, { kind: "word", limit: 50 });
      if (signal?.aborted) return;
      const words = res.items.filter((item): item is WordBookmark => item.kind === "word" && item.available);
      setItems((prev) => {
        if (!append) return words;
        const seen = new Set(prev.map((x) => x.entry.id));
        return [...prev, ...words.filter((x) => !seen.has(x.entry.id))];
      });
      setPage(targetPage);
      setHasMore(res.hasMore);
    } catch (err) {
      if (signal?.aborted) return;
      if (append) state.fail(err);
      else setError(err);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [state]);

  useEffect(() => {
    const controller = new AbortController();
    void loadPage(1, false, controller.signal);
    return () => controller.abort();
  }, [loadPage]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const haystack = `${item.entry.headword} ${item.entry.readings.join(" ")} ${bookmarkMeaning(item)} ${item.source?.episodeTitle ?? ""}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [items, search]);

  const selectableVisible = useMemo(
    () => filtered.filter((item) => !existingEntryIds.has(item.entry.id)),
    [filtered, existingEntryIds],
  );

  const allVisibleSelected =
    selectableVisible.length > 0 && selectableVisible.every((item) => selected.has(item.entry.id));

  const toggleOne = (entryId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(entryId)) next.delete(entryId);
      else next.add(entryId);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const item of selectableVisible) next.delete(item.entry.id);
      } else {
        for (const item of selectableVisible) next.add(item.entry.id);
      }
      return next;
    });
  };

  const submit = async () => {
    if (selected.size === 0 || submitting) return;
    setSubmitting(true);
    try {
      const { added } = await endpoints.importBookmarks(deckId, [...selected]);
      onImported(added);
    } catch (err) {
      state.fail(err);
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="Chọn từ từ Sổ tay"
      description="Tích chọn các từ vựng bạn muốn đưa vào bộ thẻ này. Các từ đã có sẵn trong bộ sẽ được bỏ qua."
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button rendering="css" variant="secondary" onClick={onClose} disabled={submitting}>
            Hủy
          </Button>
          <Button
            rendering="css"
            disabled={selected.size === 0 || submitting}
            loading={submitting}
            onClick={() => void submit()}
          >
            {selected.size > 0 ? `Thêm ${selected.size} từ đã chọn` : "Thêm từ đã chọn"}
          </Button>
        </>
      }
    >
      {error ? (
        <ErrorState error={error} onRetry={() => void loadPage(1, false)} />
      ) : loading ? (
        <GridSkeleton count={3} className="flex flex-col gap-2" itemClassName="h-16 w-full" />
      ) : items.length === 0 ? (
        <EmptyState
          title="Sổ tay chưa có từ vựng nào"
          description="Khi xem video, bấm vào từ bất kỳ trong phụ đề rồi lưu lại để xuất hiện ở đây."
        />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex-1 min-w-[200px]">
              <SearchField value={search} onChange={setSearch} placeholder="Tìm từ vựng trong Sổ tay…" />
            </div>
            {selectableVisible.length > 0 && (
              <Button rendering="css" size="sm" variant="secondary" onClick={toggleAllVisible}>
                {allVisibleSelected ? "Bỏ chọn" : `Chọn tất cả (${selectableVisible.length})`}
              </Button>
            )}
          </div>

          {filtered.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">Không tìm thấy từ vựng phù hợp.</p>
          ) : (
            <div className="flex flex-col divide-y divide-line rounded-[16px] border border-[var(--glass-border)] bg-canvas/50">
              {filtered.map((item) => {
                const entryId = item.entry.id;
                const alreadyInDeck = existingEntryIds.has(entryId);
                const checked = !alreadyInDeck && selected.has(entryId);
                const reading = item.entry.readings[0];
                const meaning = bookmarkMeaning(item);
                return (
                  <label
                    key={item.key}
                    className={`flex items-start gap-3 px-4 py-3 text-left transition-colors ${
                      alreadyInDeck
                        ? "opacity-55 cursor-not-allowed"
                        : "cursor-pointer hover:bg-elevated/60"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={alreadyInDeck}
                      onChange={() => !alreadyInDeck && toggleOne(entryId)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border transition-colors ${
                        alreadyInDeck
                          ? "border-line bg-elevated text-muted"
                          : checked
                            ? "border-brand bg-brand text-on-brand"
                            : "border-line bg-surface"
                      }`}
                    >
                      {(checked || alreadyInDeck) && <Check className="w-3.5 h-3.5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span lang="ja" className="font-jp text-lg font-semibold text-fg">
                            {item.entry.headword}
                          </span>
                          {reading && reading !== item.entry.headword && (
                            <span lang="ja" className="font-jp text-xs text-muted">
                              {reading}
                            </span>
                          )}
                        </div>
                        {alreadyInDeck && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-elevated text-muted">
                            Đã có trong bộ
                          </span>
                        )}
                      </div>
                      {meaning && <p className="mt-0.5 text-sm text-muted line-clamp-2">{meaning}</p>}
                      {item.source?.episodeTitle && (
                        <p className="mt-0.5 text-[11px] text-muted/80 truncate">
                          Nguồn: {item.source.episodeTitle}
                        </p>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          )}

          {hasMore && (
            <div className="flex justify-center pt-1">
              <Button
                rendering="css"
                size="sm"
                variant="secondary"
                loading={loadingMore}
                disabled={loadingMore}
                onClick={() => void loadPage(page + 1, true)}
              >
                Tải thêm từ trong Sổ tay
              </Button>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};

/* ------------------------------------------------------------------ Biểu mẫu */

const Field: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  max: number;
  lang?: string;
  multiline?: boolean;
  autoFocus?: boolean;
  required?: boolean;
}> = ({ label, value, onChange, max, lang, multiline, autoFocus, required }) => (
  <label className="flex flex-col gap-1.5 text-sm font-medium text-fg">
    <span>{label}</span>
    {multiline ? (
      <textarea
        rows={3}
        maxLength={max}
        className={inputClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    ) : (
      <input
        lang={lang}
        autoFocus={autoFocus}
        required={required}
        maxLength={max}
        className={`${inputClass} ${lang === "ja" ? "font-jp" : ""}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    )}
  </label>
);

const DeckForm: React.FC<{
  deck?: ApiDeck;
  state: AppState;
  onClose: () => void;
  onSaved: (deck: ApiDeck) => void;
}> = ({ deck, state, onClose, onSaved }) => {
  const [name, setName] = useState(deck?.name ?? "");
  const [description, setDescription] = useState(deck?.description ?? "");
  const [busy, setBusy] = useState(false);
  const submit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const body = { name: name.trim(), description: description.trim() };
      onSaved(deck ? await endpoints.updateDeck(deck.id, body) : await endpoints.createDeck(body));
    } catch (error) {
      state.fail(error);
      setBusy(false);
    }
  };
  return (
    <Modal
      title={deck ? "Sửa bộ thẻ" : "Tạo bộ thẻ"}
      onClose={onClose}
      footer={
        <>
          <Button rendering="css" variant="secondary" onClick={onClose}>
            Hủy
          </Button>
          <Button rendering="css" disabled={!name.trim() || busy} loading={busy} onClick={() => void submit()}>
            {deck ? "Lưu" : "Tạo bộ thẻ"}
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <Field label="Tên bộ thẻ" value={name} onChange={setName} max={80} autoFocus required />
        <Field label="Mô tả" value={description} onChange={setDescription} max={300} multiline />
      </form>
    </Modal>
  );
};

const CardForm: React.FC<{
  deckId: string;
  card?: ApiCard;
  state: AppState;
  onClose: () => void;
  onSaved: () => void;
}> = ({ deckId, card, state, onClose, onSaved }) => {
  const [input, setInput] = useState<ApiCardInput>({
    word: card?.word ?? "",
    reading: card?.reading ?? "",
    meaning: card?.meaning ?? "",
  });
  const [busy, setBusy] = useState(false);
  const valid = input.word.trim() && input.reading.trim() && input.meaning.trim();
  const submit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    try {
      const body = { word: input.word.trim(), reading: input.reading.trim(), meaning: input.meaning.trim() };
      if (card) await endpoints.updateCard(card.id, body);
      else await endpoints.addCard(deckId, body);
      state.notify(card ? "Đã lưu thẻ" : "Đã thêm thẻ");
      onSaved();
    } catch (error) {
      state.fail(error);
      setBusy(false);
    }
  };
  return (
    <Modal
      title={card ? "Sửa thẻ" : "Thêm thẻ"}
      onClose={onClose}
      footer={
        <>
          <Button rendering="css" variant="secondary" onClick={onClose}>
            Hủy
          </Button>
          <Button rendering="css" disabled={!valid || busy} loading={busy} onClick={() => void submit()}>
            {card ? "Lưu" : "Thêm thẻ"}
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <Field
          label="Từ (mặt chữ)"
          lang="ja"
          value={input.word}
          onChange={(word) => setInput((v) => ({ ...v, word }))}
          max={200}
          autoFocus
          required
        />
        <Field
          label="Cách đọc"
          lang="ja"
          value={input.reading}
          onChange={(reading) => setInput((v) => ({ ...v, reading }))}
          max={200}
          required
        />
        <Field
          label="Nghĩa tiếng Việt"
          value={input.meaning}
          onChange={(meaning) => setInput((v) => ({ ...v, meaning }))}
          max={500}
          required
        />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
};

/* ------------------------------------------------------------------ Phiên ôn */

const ratings: { id: ApiRating; label: string; className: string }[] = [
  { id: "AGAIN", label: "Quên", className: "border-danger/40 bg-danger-tint text-on-danger-tint" },
  { id: "HARD", label: "Khó", className: "border-line bg-elevated text-fg" },
  { id: "GOOD", label: "Nhớ", className: "border-success/40 bg-success-tint text-success" },
  { id: "EASY", label: "Dễ", className: "border-brand/40 bg-brand-tint text-on-brand-tint" },
];

const ReviewSession: React.FC<{ cards: ApiCard[]; state: AppState; wrapper: string; onClose: () => void }> = ({
  cards,
  state,
  wrapper,
  onClose,
}) => {
  // Retrying after a lost response must reuse the same ID and the version originally shown.
  const [queue] = useState(() => cards.map((card) => ({ ...card, reviewId: crypto.randomUUID() })));
  const sending = useRef(false);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [exitDir, setExitDir] = useState<"left" | "right" | null>(null);
  const [busy, setBusy] = useState(false);
  const card = queue[index];

  const rate = useCallback(
    async (rating: ApiRating) => {
      if (!flipped || !card || busy || sending.current) return;
      sending.current = true;
      setBusy(true);
      const dir: "left" | "right" = rating === "AGAIN" || rating === "HARD" ? "left" : "right";
      setExitDir(dir);
      try {
        await Promise.all([
          endpoints.review(card, rating, card.reviewId),
          new Promise<void>((resolve) => window.setTimeout(resolve, 210)),
        ]);
        setFlipped(false);
        setExitDir(null);
        setIndex((i) => i + 1);
      } catch (error) {
        setExitDir(null);
        if (error instanceof ApiError && error.status === 409) onClose();
        state.fail(error);
      } finally {
        sending.current = false;
        setBusy(false);
      }
    },
    [busy, card, flipped, state, onClose],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest("input, textarea, select, [role='dialog']")) return;
      if (event.code === "Space" && (!(event.target instanceof Element) || event.target.tagName !== "BUTTON")) {
        event.preventDefault();
        if (card) setFlipped((f) => !f);
      }
      const rating = ratings[Number(event.key) - 1];
      if (rating) {
        event.preventDefault();
        void rate(rating.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [card, rate]);

  if (!card) {
    return (
      <div className={wrapper}>
        <Panel className="relative overflow-hidden mx-auto w-full max-w-2xl p-10 flex flex-col items-center text-center gap-4">
          <div className="absolute top-6 right-6 pointer-events-none">
            <HankoStamp text="済" size={72} animated />
          </div>
          <EditorialIllustration variant="celebration" className="w-52 h-32 shrink-0" />
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-success-tint text-success text-xs font-bold">
            <CheckCircle2 className="w-4 h-4" /> Hoàn tất lịch hôm nay
          </span>
          <h1 className="md-headline-small md-em text-ink">Hoàn thành phiên ôn</h1>
          <p className="text-muted">Bạn vừa ôn {index} thẻ. Lịch ôn tiếp theo đã được cập nhật.</p>
          <Button iconRight={<ArrowRight className="w-4 h-4" />} onClick={onClose}>
            Tiếp tục
          </Button>
        </Panel>
      </div>
    );
  }

  const intervalLabel = (rating: ApiRating) =>
    rating === "AGAIN" ? "1 phút" : `${card.intervals[rating]} ngày`;
  const remainingCards = queue.length - index - 1;

  return (
    <div className={`${wrapper} max-w-3xl`}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-muted">
          Thẻ {index + 1} / {queue.length}
        </span>
        <Button variant="ghost" size="sm" onClick={onClose}>
          Kết thúc
        </Button>
      </div>
      <ProgressBar percent={Math.round((index / queue.length) * 100)} />

      <div className="kotoba-flashcard-stack py-3">
        {remainingCards >= 2 && (
          <div
            aria-hidden="true"
            className="kotoba-glass pointer-events-none absolute inset-x-6 top-6 bottom-0 rounded-[28px] opacity-45 scale-[0.94] translate-y-2"
          />
        )}
        {remainingCards >= 1 && (
          <div
            aria-hidden="true"
            className="kotoba-glass pointer-events-none absolute inset-x-3 top-4 bottom-1 rounded-[28px] opacity-70 scale-[0.97] translate-y-1"
          />
        )}

        <button
          key={card.id}
          type="button"
          onClick={() => !busy && setFlipped((f) => !f)}
          aria-pressed={flipped}
          aria-label="Lật thẻ"
          className="relative z-10 block w-full text-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus rounded-[28px]"
        >
          <span
            className={`kotoba-flashcard-inner grid ${flipped ? "is-flipped" : ""} ${
              exitDir === "left" ? "is-exit-left" : exitDir === "right" ? "is-exit-right" : ""
            }`}
          >
            {/* Mặt trước */}
            <span className="kotoba-flashcard-face kotoba-glass kotoba-glass-elevated kotoba-genko-paper rounded-[28px] p-4 sm:p-8 flex flex-col items-center justify-center gap-5">
              <span className="text-xs font-semibold uppercase tracking-widest text-muted">Mặt trước</span>
              <span lang="ja" className="font-jp text-4xl sm:text-6xl font-semibold text-fg break-words">
                {card.word}
              </span>
              <span className="text-sm text-muted inline-flex items-center gap-2">
                <RotateCw className="w-4 h-4" /> Nhớ nghĩa rồi bấm để lật (phím Space)
              </span>
            </span>

            {/* Mặt sau */}
            <span className="kotoba-flashcard-face kotoba-flashcard-back kotoba-glass kotoba-glass-elevated kotoba-genko-paper rounded-[28px] p-4 sm:p-8 flex flex-col items-center justify-center gap-4 border-brand/30">
              <span className="text-xs font-semibold uppercase tracking-widest text-brand-ink">Đáp án</span>
              <span lang="ja" className="font-jp text-3xl sm:text-5xl font-semibold text-fg break-words">
                {card.word}
              </span>
              <span lang="ja" className="font-jp text-lg text-muted">
                {card.reading}
              </span>
              <span className="text-2xl font-bold text-ink">{card.meaning}</span>
            </span>
          </span>
        </button>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted">Phím 1–4 để đánh giá sau khi lật.</p>
        <IconButton
          ariaLabel="Nghe phát âm"
          icon={<Volume2 className="w-4 h-4" />}
          onClick={() => {
            if (!speakJapanese(card.reading || card.word)) state.notify("Trình duyệt không hỗ trợ đọc tiếng Nhật.");
          }}
        />
      </div>

      {flipped ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {ratings.map((rating, i) => (
            <GlassButton
              key={rating.id}
              material="tinted"
              size="lg"
              disabled={busy}
              onClick={() => void rate(rating.id)}
              className={`w-full !h-auto min-h-20 rounded-[12px] border p-3 text-sm font-bold flex-col gap-0.5 ${rating.className}`}
            >
              <span>
                <span className="mr-2 text-xs opacity-60">{i + 1}</span>
                {rating.label}
              </span>
              <span className="block mt-1 text-xs font-normal">{intervalLabel(rating.id)}</span>
            </GlassButton>
          ))}
        </div>
      ) : (
        <Button fullWidth size="lg" iconRight={<RotateCw className="w-4 h-4" />} onClick={() => setFlipped(true)}>
          Lật thẻ
        </Button>
      )}
    </div>
  );
};
