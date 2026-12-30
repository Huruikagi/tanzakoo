import { t } from "@/lib/i18n";
import { useTranslation } from "react-i18next";
import { useState, type Ref } from "react";
import { useShallow } from "zustand/react/shallow";
import { DragDropProvider, DragOverlay, useDroppable, type DragEndEvent } from "@dnd-kit/react";
import { useSortable } from "@dnd-kit/react/sortable";
import { Check, CircleHelp, GripVertical, Plus, Search, Sparkles } from "lucide-react";
import { matchesCard, openCount } from "@/lib/card-questions";
import { NewTopicFlag } from "./CardQuestions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { Card } from "@/bindings/Card";
import { columns, moveCard, useWorkspace } from "@/lib/workspace";
import { native } from "@/lib/api";
import { ArchiveShelf, ARCHIVE_TARGET } from "./ArchiveShelf";

function Topic({ card, index }: { card: Card; index: number }) {
  useTranslation();
  const { ref, handleRef, isDragging, isDropTarget } = useSortable({
    id: card.id,
    index,
    group: card.status,
  });
  return (
    <TopicView
      card={card}
      ref={ref}
      handleRef={handleRef}
      className={`${isDragging ? "dragging" : ""} ${isDropTarget && !isDragging ? "drop-target" : ""}`}
    />
  );
}
function TopicView({
  card,
  ref,
  handleRef,
  className = "",
}: {
  card: Card;
  ref?: Ref<HTMLElement>;
  handleRef?: Ref<HTMLButtonElement>;
  className?: string;
}) {
  useTranslation();
  const selected = useWorkspace((s) => s.selected === card.id);
  const remaining = openCount(card);
  const proposals = useWorkspace(
    (s) => s.snapshot.proposals.filter((p) => p.cardId === card.id && p.state === "pending").length,
  );
  return (
    <article ref={ref} className={`topic ${selected ? "selected" : ""} ${className}`}>
      <button
        ref={handleRef}
        className="drag-handle"
        aria-label={t("{{value0}}を並べ替える", { value0: card.title })}
      >
        <GripVertical size={14} />
      </button>
      <button
        className="topic-open"
        onClick={() => useWorkspace.getState().select(card.id)}
        aria-pressed={selected}
      >
        <h3>{card.title}</h3>
        {card.body && <p>{card.body}</p>}
      </button>
      {(remaining > 0 || proposals > 0) && (
        <div className="topic-bottom">
          {remaining > 0 && (
            <span className="open-count">
              <CircleHelp size={12} />
              {t("未決 {{value0}}件", { value0: remaining })}
            </span>
          )}
          {proposals > 0 && (
            <span className="proposal-dot">
              {t("{{value0}}件の変更提案", { value0: proposals })}
            </span>
          )}
        </div>
      )}
    </article>
  );
}
function Column({ column, cards }: { column: (typeof columns)[number]; cards: Card[] }) {
  useTranslation();
  const { ref, isDropTarget } = useDroppable({ id: column.id });
  return (
    <section
      ref={ref}
      className={`board-column column-${column.id} ${isDropTarget ? "drop-target" : ""}`}
      aria-label={t(column.title)}
    >
      <header className="column-header">
        <div>
          <span className="column-number">{column.number}</span>
          <h2>{t(column.title)}</h2>
          <span className="column-count">{cards.length}</span>
        </div>
        {column.id === "idea" && <BroadenTopics />}
      </header>
      <div className="column-cards">
        {cards.map((card, index) => (
          <Topic key={card.id} card={card} index={index} />
        ))}
        {cards.length === 0 && <div className="column-empty" />}
      </div>
    </section>
  );
}
function BroadenTopics() {
  useTranslation();
  const { busy, switching, broadenTopics } = useWorkspace(
    useShallow((s) => ({ busy: s.busy, switching: s.switching, broadenTopics: s.broadenTopics })),
  );
  return (
    <Button
      className="mt-2.5 w-full"
      variant="outline"
      size="sm"
      disabled={!native || !!busy || switching}
      title={t("既存カードを見て、新しい切り口の候補を3〜5枚ほど追加します")}
      onClick={() => void broadenTopics()}
    >
      <Sparkles />
      {t("話題を広げる")}
    </Button>
  );
}
export function Board() {
  useTranslation();
  const { snapshot, act } = useWorkspace(useShallow((s) => ({ snapshot: s.snapshot, act: s.act })));
  const empty = snapshot.cards.every((c) => c.deleted);
  const [search, setSearch] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [open, setOpen] = useState(false);
  const [pendingMove, setPendingMove] = useState<Card | null>(null);
  const [dragging, setDragging] = useState(false);
  const archivePending = useWorkspace((s) => s.archivePending);
  // Preview only the placement. The saved snapshot remains authoritative for card content.
  const placedCards = snapshot.cards.map((card) =>
    card.id === pendingMove?.id
      ? { ...card, status: pendingMove.status, position: pendingMove.position }
      : card,
  );
  const cards = placedCards.filter((c) => !c.deleted && matchesCard(c, search, onlyOpen));
  function onDragEnd(event: DragEndEvent) {
    setDragging(false);
    if (
      pendingMove ||
      archivePending ||
      event.canceled ||
      !event.operation.source ||
      !event.operation.target
    )
      return;
    const { source, target } = event.operation;
    if (target.id === ARCHIVE_TARGET) {
      void useWorkspace.getState().setArchived(String(source.id), true);
      return;
    }
    if (source.id === target.id) return;
    let status: Card["status"] | undefined;
    let index = 0;
    const targetCard = snapshot.cards.find((c) => c.id === target.id && !c.deleted);
    if (targetCard) {
      status = targetCard.status;
      index = snapshot.cards
        .filter((c) => !c.deleted && c.status === status)
        .sort((a, b) => a.position - b.position)
        .findIndex((c) => c.id === targetCard.id);
    }
    if (columns.some((c) => c.id === target.id)) {
      status = target.id as Card["status"];
      index = snapshot.cards.filter(
        (c) => !c.deleted && c.status === status && c.id !== source.id,
      ).length;
    }
    if (!status || !columns.some((c) => c.id === status)) return;
    const next = moveCard(snapshot.cards, String(source.id), status, index);
    if (next) {
      setPendingMove(next);
      // act reports save failures and retains the previous snapshot, so clearing the
      // preview either reveals the committed position or rolls back the move.
      void act({ type: "updateCard", card: next }).finally(() => setPendingMove(null));
    }
  }
  async function create(topicOpen: boolean) {
    const result = await act({ type: "createCard", title, body: "", topicOpen });
    if (result) {
      const created = result.cards.find((c) => c.title === title.trim() && !c.deleted && !c.body);
      if (created) useWorkspace.getState().select(created.id);
      setOnlyOpen(false);
      setSearch("");
      setTitle("");
      setOpen(false);
    }
  }
  return (
    <div className="board-pane">
      <h1 className="sr-only">{snapshot.project.name}</h1>
      <div className="board-toolbar">
        <div className="search-field">
          <Search size={14} />
          <Input
            aria-label={t("カードを検索")}
            placeholder={t("カードを探す")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Button
          size="sm"
          variant={onlyOpen ? "secondary" : "outline"}
          aria-pressed={onlyOpen}
          onClick={() => setOnlyOpen(!onlyOpen)}
        >
          {onlyOpen ? <Check /> : <CircleHelp />}
          {t("未決事項あり")}
        </Button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="outline" size="sm" disabled={!native}>
              <Plus />
              {t("カード")}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("新しいカード")}</DialogTitle>
              <DialogDescription>{t("タイトルだけでも追加できます。")}</DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void create(new FormData(e.currentTarget).has("topicOpen"));
              }}
            >
              <Input
                aria-label={t("新しいカードのタイトル")}
                placeholder={t("例：どんな場面で使う？")}
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <NewTopicFlag title={title} />
              <div className="dialog-actions">
                <Button type="submit" disabled={!title.trim()}>
                  {t("追加")}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      {!empty && cards.length === 0 && (
        <output className="board-welcome">{t("一致するカードがありません。")}</output>
      )}
      {empty && (
        <div className="board-welcome">
          <p>{t("カードを作るか、AIと話して論点を出してみましょう。")}</p>
          <div className="connection-actions">
            <Button size="sm" disabled={!native} onClick={() => setOpen(true)}>
              {t("最初のカードを作る")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => useWorkspace.getState().setChatOpen(true)}
            >
              {t("AIと考える")}
            </Button>
          </div>
        </div>
      )}
      {/* Keep React in charge of DOM order while the asynchronous SQLite save is pending. */}
      <DragDropProvider
        onBeforeDragStart={(event) => {
          if (pendingMove || archivePending) event.preventDefault();
        }}
        onDragStart={() => setDragging(true)}
        onDragOver={(event) => event.preventDefault()}
        onDragEnd={onDragEnd}
      >
        <div className="board-grid">
          {columns.map((column) => (
            <Column
              key={column.id}
              column={column}
              cards={cards
                .filter((c) => c.status === column.id)
                .sort((a, b) => a.position - b.position)}
            />
          ))}
        </div>
        <ArchiveShelf dragging={dragging} />
        {/* Cross-column moves unmount the source. Never animate toward that stale element. */}
        <DragOverlay dropAnimation={null}>
          {(source) => {
            const card = snapshot.cards.find((card) => card.id === source.id);
            return card ? (
              <div aria-hidden="true" inert>
                <TopicView card={card} className="dragging" />
              </div>
            ) : null;
          }}
        </DragOverlay>
      </DragDropProvider>
    </div>
  );
}
