import { t } from "../lib/i18n";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, MessageCirclePlus, Paperclip, X } from "lucide-react";
import type { CardReference } from "../bindings/CardReference";
import type { ChoiceQuestion } from "../bindings/ChoiceQuestion";
import type { QuestionAnswer } from "../bindings/QuestionAnswer";
import type { Controls } from "./use-companion";
import { discussionPrompt } from "../lib/card-questions";

const agents = new Map([
  ["codex", "ChatGPT"],
  ["claude-personal", "Claude (Personal)"],
]);
type Draft = { text: string; reference?: CardReference };

function Questions({
  questions,
  disabled,
  send,
}: {
  questions: ChoiceQuestion[];
  disabled: boolean;
  send: (answers: QuestionAnswer[]) => void;
}) {
  const [custom, setCustom] = useState<Record<string, boolean>>({});
  return (
    <form
      className="sheet"
      aria-label={t("回答待ち")}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        send(
          questions.map((q) => {
            const other = data.get(q.id) === "other";
            return {
              questionId: q.id,
              text: other ? String(data.get(q.id + "-text")).trim() : null,
              optionIndex: other ? null : Number(data.get(q.id)),
            };
          }),
        );
      }}
    >
      {questions.map((q) => (
        <fieldset key={q.id}>
          <legend>{q.question}</legend>
          {q.options.map((option, index) => (
            <label className="option" key={option.label}>
              <input
                type="radio"
                name={q.id}
                value={index}
                required
                onChange={() => setCustom({ ...custom, [q.id]: false })}
              />
              <span>
                {option.label}
                <small>{option.description}</small>
              </span>
            </label>
          ))}
          <label className="option">
            <input
              type="radio"
              name={q.id}
              value="other"
              onChange={() => setCustom({ ...custom, [q.id]: true })}
            />
            {t("自分で回答する")}
          </label>
          <textarea
            aria-label={t("自由回答")}
            hidden={!custom[q.id]}
            required={!!custom[q.id]}
            name={q.id + "-text"}
            maxLength={2000}
            rows={2}
          />
        </fieldset>
      ))}
      <button className="primary" disabled={disabled}>
        {t("回答をまとめて送信")}
      </button>
    </form>
  );
}

export function Chat({
  view,
  live,
  writing,
  busy,
  change,
  discussion,
  clearDiscussion,
}: Controls & { discussion?: CardReference; clearDiscussion?: () => void }) {
  const { conversations, messages, questions, cards, consents } = view;
  const [selected, setSelected] = useState(
    () => live?.conversationId ?? messages.at(-1)?.conversationId ?? conversations.at(-1)?.id,
  );
  const conversation = conversations.find((c) => c.id === selected);
  const [creating, setCreating] = useState(!conversation);
  const [agent, setAgent] = useState("codex");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [attaching, setAttaching] = useState(false);
  const id = conversation?.id ?? "";
  const draft = drafts[id] ?? { text: "" };
  const update = (patch: Partial<Draft>) =>
    setDrafts((all) => ({ ...all, [id]: { ...draft, ...patch } }));
  const history = messages.filter((m) => m.conversationId === id);
  const pending = questions.filter((q) => q.conversationId === id && q.state === "pending");
  const label = agents.get(conversation?.agent ?? "");
  const canSend = !!label && consents.includes(conversation?.agent ?? "");
  const streaming = live?.conversationId === id ? live.text : null;
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    follow.current = true;
  }, [id]);
  useEffect(() => {
    const el = log.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [id, history.length, streaming, pending.length, creating]);

  async function send(answers?: QuestionAnswer[], topic?: CardReference) {
    if (!conversation || !canSend || busy || writing || (!answers && !topic && !draft.text.trim()))
      return;
    const saved = await change({
      type: "send",
      agent: conversation.agent,
      conversationId: id,
      text: topic ? discussionPrompt(topic) : answers ? t("質問への回答") : draft.text,
      references: topic ? [topic] : !answers && draft.reference ? [draft.reference] : [],
      questionAnswers: answers,
    });
    if (saved) {
      follow.current = true;
      if (topic) clearDiscussion?.();
      else if (!answers) update({ text: "", reference: undefined });
    }
  }

  if (creating || !conversation)
    return (
      <main>
        <h1>{t("新しい壁打ち")}</h1>
        <div className="sheet">
          <label>
            {t("AI接続")}
            <select value={agent} onChange={(e) => setAgent(e.target.value)}>
              {Array.from(agents, ([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {!consents.includes(agent) && (
            <p>{t("PCのAI接続設定で接続と送信への同意を済ませてください。")}</p>
          )}
          <button
            className="primary"
            disabled={writing || busy || !consents.includes(agent)}
            onClick={async () => {
              const snapshot = await change({
                type: "board",
                action: { type: "newConversation", agent },
              });
              if (snapshot) {
                setSelected(snapshot.conversations.at(-1)?.id);
                setCreating(false);
              }
            }}
          >
            {t("会話を作成")}
          </button>
          {conversation && <button onClick={() => setCreating(false)}>{t("会話に戻る")}</button>}
        </div>
        {conversations.length > 0 && <h2>{t("これまでの会話")}</h2>}
        {conversations
          .slice()
          .reverse()
          .map((c) => (
            <button
              className="row"
              key={c.id}
              disabled={writing}
              onClick={() => {
                setSelected(c.id);
                setCreating(false);
              }}
            >
              {c.title}
              <small>{agents.get(c.agent) ?? c.agent}</small>
            </button>
          ))}
      </main>
    );

  return (
    <main className="chat">
      <div className="toolbar">
        <select
          aria-label={t("会話")}
          value={id}
          disabled={writing}
          onChange={(e) => setSelected(e.target.value)}
        >
          {conversations
            .slice()
            .reverse()
            .map((c) => (
              <option value={c.id} key={c.id}>
                {c.title}
              </option>
            ))}
        </select>
        <button aria-label={t("新しい壁打ち")} disabled={writing} onClick={() => setCreating(true)}>
          <MessageCirclePlus />
        </button>
      </div>
      <div
        className="history"
        ref={log}
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {!history.length && (
          <p className="hint">
            {t("考えていることを{{agent}}に話してみましょう。", {
              agent: label ?? conversation.agent,
            })}
          </p>
        )}
        {history.map((m) => (
          <article key={m.id} className={m.role}>
            <small>
              {m.role === "user"
                ? t("あなた")
                : m.role === "error"
                  ? t("送信エラー")
                  : (label ?? conversation.agent)}
            </small>
            {m.references.map((r, i) => (
              <small key={i}>↳ {r.title}</small>
            ))}
            <div className="prose">{m.text}</div>
          </article>
        ))}
        {streaming !== null && (
          <article>
            <small>
              {label} · {t("応答中")}
            </small>
            <div className="prose">{streaming || t("考えています…")}</div>
          </article>
        )}
        {pending.length > 0 && (
          <Questions
            key={pending[0].id}
            questions={pending}
            disabled={writing || busy || !canSend}
            send={(answers) => void send(answers)}
          />
        )}
      </div>
      {!canSend ? (
        <p className="hint">
          {label ? t("PCでAIへの送信に同意してください。") : t("この会話は閲覧のみです。")}
        </p>
      ) : (
        <form
          className="composer"
          aria-label={t("メッセージ")}
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          {discussion && (
            <div>
              <small>{discussionPrompt(discussion)}</small>
              <div className="toolbar">
                <button type="button" onClick={clearDiscussion}>
                  {t("キャンセル")}
                </button>
                <button
                  type="button"
                  disabled={
                    busy ||
                    writing ||
                    !cards.some(
                      (c) => c.id === discussion.cardId && c.revision === discussion.revision,
                    )
                  }
                  onClick={() => void send(undefined, discussion)}
                >
                  {t("AIと話し合う")}
                </button>
              </div>
            </div>
          )}
          {draft.reference && (
            <button
              type="button"
              className="attachment"
              onClick={() => update({ reference: undefined })}
            >
              {draft.reference.title}
              <X size={16} />
            </button>
          )}
          {attaching && (
            <select
              aria-label={t("参照するカード")}
              value=""
              onChange={(e) => {
                const c = cards.find((c) => c.id === e.target.value);
                if (c)
                  update({
                    reference: { cardId: c.id, title: c.title, revision: c.revision, quote: "" },
                  });
                setAttaching(false);
              }}
            >
              <option value="">{t("カードを選ぶ")}</option>
              {cards.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          )}
          <div className="toolbar">
            <button
              type="button"
              aria-label={t("カードを参照")}
              aria-expanded={attaching}
              disabled={!cards.length || writing}
              onClick={() => setAttaching(!attaching)}
            >
              <Paperclip size={20} />
            </button>
            <textarea
              aria-label={t("メッセージ")}
              name="message"
              rows={2}
              required
              readOnly={writing}
              placeholder={
                conversation.agent === "claude-personal" ? t("Claude に送る") : t("ChatGPT に送る")
              }
              value={draft.text}
              onChange={(e) => update({ text: e.target.value })}
            />
            <button
              className="primary"
              aria-label={t("送信")}
              disabled={busy || writing || !draft.text.trim()}
            >
              <ArrowUp />
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
