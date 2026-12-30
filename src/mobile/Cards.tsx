import { t } from "../lib/i18n";
import { useState } from "react";
import { Check, ChevronRight, Plus } from "lucide-react";
import type { Card } from "../bindings/Card";
import type { Controls } from "./use-companion";
import { CardQuestions, NewTopicFlag } from "../components/CardQuestions";
import {
  invalidQuestions,
  matchesCard,
  openCount,
  questionSummary,
  cardChanged,
  questionReference,
  retitle,
} from "../lib/card-questions";
import type { CardReference } from "../bindings/CardReference";

function columns() {
  return {
    idea: t("アイデアの山"),
    explore: t("検討する"),
    discuss: t("話し合う"),
    decided: t("決めたこと"),
  };
}

export function Cards({
  view,
  change,
  writing,
  discuss,
}: Controls & { discuss?: (ref: CardReference) => void }) {
  const [edit, setEdit] = useState<Card | "new">();
  const [filter, setFilter] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(false);
  if (edit) {
    const card = edit === "new" ? null : edit;
    const savedCard = card && view.cards.find((c) => c.id === card.id);
    return (
      <main>
        <h1>{card ? t("カードを編集") : t("カードを追加")}</h1>
        <form
          className="sheet"
          onSubmit={async (e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            const title = String(fields.get("title"));
            const body = String(fields.get("body"));
            const status = fields.get("status") as Card["status"];
            const saved = await change({
              type: "board",
              action: card
                ? { type: "updateCard", card: { ...card, title, body, status } }
                : { type: "createCard", title, body, topicOpen: fields.has("topicOpen") },
            });
            if (saved) {
              setFilter("");
              setOnlyOpen(false);
              setEdit(undefined);
            }
          }}
        >
          <label>
            {t("タイトル")}
            <input
              name="title"
              value={card?.title ?? newTitle}
              onChange={(e) => {
                if (card) setEdit({ ...card, ...retitle(card.questions, e.target.value) });
                else setNewTitle(e.target.value);
              }}
              maxLength={200}
              required
              readOnly={writing}
            />
          </label>
          {card && (
            <label>
              {t("置き場所")}
              <select
                name="status"
                value={card.status}
                onChange={(e) => setEdit({ ...card, status: e.target.value as Card["status"] })}
                disabled={writing}
              >
                {Object.entries(columns()).map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t("本文")}
            <textarea
              name="body"
              rows={9}
              value={card?.body}
              onChange={(e) => {
                if (card) setEdit({ ...card, body: e.target.value });
              }}
              readOnly={writing}
            />
          </label>
          {!card && <NewTopicFlag title={newTitle} disabled={writing} />}
          {card && (
            <CardQuestions
              title={card.title}
              questions={card.questions}
              body={card.body}
              canDiscuss={
                !!savedCard &&
                savedCard.revision === card.revision &&
                savedCard.status === card.status &&
                !cardChanged(savedCard, card)
              }
              onDiscuss={
                discuss &&
                ((q) => {
                  discuss(questionReference(card, q));
                  setEdit(undefined);
                })
              }
              disabled={writing}
              onChange={(questions, conclusion) =>
                setEdit({
                  ...card,
                  questions,
                  body: conclusion
                    ? [card.body, conclusion].filter(Boolean).join("\n\n")
                    : card.body,
                })
              }
            />
          )}
          <div className="toolbar">
            <button type="button" disabled={writing} onClick={() => setEdit(undefined)}>
              {t("キャンセル")}
            </button>
            <button
              className="primary"
              disabled={writing || (!!card && invalidQuestions(card.questions))}
            >
              <Check size={18} />
              {t("保存")}
            </button>
          </div>
        </form>
      </main>
    );
  }
  const requests = [
    ...view.proposals.map((p) => ({
      ...p,
      type: "resolveProposal" as const,
      before: [p.beforeTitle, p.beforeBody, questionSummary(p.beforeQuestions)].join("\n"),
      after: [p.title, p.body, questionSummary(p.questions)].join("\n"),
    })),
    ...view.memoryProposals.map((p) => ({
      ...p,
      type: "resolveMemoryProposal" as const,
      title: t("プロジェクトメモリ"),
      before: p.beforeMemory,
      after: p.memory,
    })),
  ];
  const filtered = view.cards.filter((c) => matchesCard(c, filter, onlyOpen));
  return (
    <main>
      <div className="toolbar">
        <h1>{t("カード")}</h1>
        <button
          className="primary"
          onClick={() => {
            setNewTitle("");
            setEdit("new");
          }}
        >
          <Plus size={18} />
          {t("追加")}
        </button>
      </div>
      {requests.length > 0 && (
        <h2>
          {t("変更提案")} · {requests.length}
        </h2>
      )}
      {requests.map((p) => (
        <details className="sheet" key={p.id}>
          <summary>{p.title}</summary>
          <p>{p.reason}</p>
          <small>{t("変更前")}</small>
          <div className="prose">{p.before}</div>
          <small>{t("変更後")}</small>
          <div className="prose">{p.after}</div>
          <div className="toolbar">
            {[false, true].map((apply) => (
              <button
                key={String(apply)}
                className={apply ? "primary" : ""}
                disabled={writing}
                onClick={() =>
                  void change({ type: "board", action: { type: p.type, id: p.id, apply } })
                }
              >
                {apply ? t("承認して適用") : t("見送る")}
              </button>
            ))}
          </div>
        </details>
      ))}
      <input
        type="search"
        aria-label={t("カードを検索")}
        placeholder={t("カードを探す")}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <button
        type="button"
        className={onlyOpen ? "primary" : ""}
        aria-pressed={onlyOpen}
        onClick={() => setOnlyOpen(!onlyOpen)}
      >
        {t("未決事項あり")}
      </button>
      {!filtered.length && (
        <p className="hint">
          {filter || onlyOpen
            ? t("一致するカードがありません。")
            : t("「追加」から最初のアイデアを残しましょう。")}
        </p>
      )}
      {Object.entries(columns()).map(([status, name]) => {
        const cards = filtered
          .filter((c) => c.status === status)
          .sort((a, b) => a.position - b.position);
        return (
          cards.length > 0 && (
            <section key={status}>
              <h2>
                {name} · {cards.length}
              </h2>
              {cards.map((c) => (
                <button className="row" key={c.id} onClick={() => setEdit(c)}>
                  <span>
                    {c.title}
                    {openCount(c) > 0 && (
                      <small>{t("未決 {{value0}}件", { value0: openCount(c) })}</small>
                    )}
                    {c.body && (
                      <small>
                        {c.body.slice(0, 65)}
                        {c.body.length > 65 ? "…" : ""}
                      </small>
                    )}
                  </span>
                  <ChevronRight size={18} />
                </button>
              ))}
            </section>
          )
        );
      })}
    </main>
  );
}
