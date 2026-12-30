import { t } from "../lib/i18n";
import { useState } from "react";
import { Check, ChevronRight, Plus } from "lucide-react";
import type { Card } from "../bindings/Card";
import type { Controls } from "./use-companion";

function columns() {
  return {
    idea: t("アイデアの山"),
    explore: t("検討する"),
    discuss: t("話し合う"),
    decided: t("決めたこと"),
  };
}

export function Cards({ view, change, writing }: Controls) {
  const [edit, setEdit] = useState<Card | "new">();
  const [filter, setFilter] = useState("");
  if (edit) {
    const card = edit === "new" ? null : edit;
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
                : { type: "createCard", title, body },
            });
            if (saved) {
              setFilter("");
              setEdit(undefined);
            }
          }}
        >
          <label>
            {t("タイトル")}
            <input
              name="title"
              defaultValue={card?.title}
              maxLength={200}
              required
              readOnly={writing}
            />
          </label>
          {card && (
            <label>
              {t("置き場所")}
              <select name="status" defaultValue={card.status} disabled={writing}>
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
            <textarea name="body" rows={9} defaultValue={card?.body} readOnly={writing} />
          </label>
          <div className="toolbar">
            <button type="button" disabled={writing} onClick={() => setEdit(undefined)}>
              {t("キャンセル")}
            </button>
            <button className="primary" disabled={writing}>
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
      before: p.beforeTitle + "\n" + p.beforeBody,
      after: p.title + "\n" + p.body,
    })),
    ...view.memoryProposals.map((p) => ({
      ...p,
      type: "resolveMemoryProposal" as const,
      title: t("プロジェクトメモリ"),
      before: p.beforeMemory,
      after: p.memory,
    })),
  ];
  const filtered = view.cards.filter((c) =>
    (c.title + " " + c.body).toLowerCase().includes(filter.trim().toLowerCase()),
  );
  return (
    <main>
      <div className="toolbar">
        <h1>{t("カード")}</h1>
        <button className="primary" onClick={() => setEdit("new")}>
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
        placeholder={t("タイトル・本文を検索")}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {!filtered.length && (
        <p className="hint">
          {filter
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
