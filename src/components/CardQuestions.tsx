import { useRef, useState, type Ref } from "react";
import { Check, CircleHelp, MessagesSquare, Plus, RotateCcw, X } from "lucide-react";
import type { CardQuestion } from "@/bindings/CardQuestion";
import { t } from "@/lib/i18n";
import { invalidQuestions } from "@/lib/card-questions";
import "./card-questions.css";

type Props = {
  ref?: Ref<HTMLElement>;
  questions: CardQuestion[];
  body: string;
  readOnly?: boolean;
  disabled?: boolean;
  onChange: (items: CardQuestion[], conclusion?: string) => void;
  onDiscuss?: (question: CardQuestion) => void;
  canDiscuss?: boolean;
};

export function CardQuestions({
  ref,
  questions,
  body,
  readOnly,
  disabled,
  onChange,
  onDiscuss,
  canDiscuss,
}: Props) {
  const focusId = useRef<string | null>(null);
  const [resolving, setResolving] = useState<CardQuestion | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [conclusion, setConclusion] = useState("");
  const open = questions.filter((q) => !q.resolved);
  const resolved = questions.filter((q) => q.resolved);
  function change(q: CardQuestion, fields: Partial<CardQuestion>, answer?: string) {
    onChange(
      questions.map((item) => (item.id === q.id ? { ...q, ...fields } : item)),
      answer,
    );
  }
  function add() {
    // Match the store's 16-byte hex identifiers, including in custom-scheme webviews.
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    focusId.current = id;
    onChange([...questions, { id, text: "", resolved: false }]);
  }
  if (readOnly && !questions.length) return null;
  return (
    <section ref={ref} tabIndex={-1} className="card-questions" aria-label={t("未決事項")}>
      <div className="question-heading">
        <CircleHelp size={15} />
        <h3>{t("未決事項")}</h3>
        <span>{open.length}</span>
        {!readOnly && (
          <button type="button" disabled={disabled || questions.length >= 500} onClick={add}>
            <Plus size={14} />
            {t("未決事項を追加")}
          </button>
        )}
      </div>
      {open.map((q, i) => (
        <div className="question-item" key={q.id}>
          {readOnly ? (
            <span>{q.text}</span>
          ) : (
            <>
              <textarea
                className="question-text"
                rows={2}
                aria-label={t("未決事項 {{value0}}", { value0: i + 1 })}
                maxLength={500}
                ref={(node) => {
                  if (node && focusId.current === q.id) {
                    focusId.current = null;
                    node.focus();
                  }
                }}
                disabled={disabled}
                placeholder={t("あとで決めたいこと")}
                value={q.text}
                onChange={(e) => change(q, { text: e.target.value })}
              />
              <div className="question-actions">
                {onDiscuss && (
                  <button
                    type="button"
                    disabled={disabled || !canDiscuss}
                    onClick={() => onDiscuss(q)}
                  >
                    <MessagesSquare size={14} />
                    {t("AIと話し合う")}
                  </button>
                )}
                <button
                  type="button"
                  disabled={disabled || !q.text.trim()}
                  onClick={() => {
                    setResolving(q);
                    setConclusion("");
                    dialog.current?.showModal();
                  }}
                >
                  <Check size={14} />
                  {t("解決")}
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={t("未決事項 {{value0}}を削除", { value0: i + 1 })}
                  title={t("削除")}
                  onClick={() => onChange(questions.filter((item) => item.id !== q.id))}
                >
                  <X size={14} />
                </button>
              </div>
            </>
          )}
        </div>
      ))}
      {!readOnly && invalidQuestions(questions) && (
        <output>{t("空欄や重複がないように入力してください。")}</output>
      )}
      {resolved.length > 0 && (
        <details>
          <summary>{t("解決済み {{value0}}件", { value0: resolved.length })}</summary>
          {resolved.map((q) => (
            <div key={q.id} className="question-history">
              <span>{q.text}</span>
              {!readOnly && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => change(q, { resolved: false })}
                >
                  <RotateCcw size={13} />
                  {t("未決に戻す")}
                </button>
              )}
            </div>
          ))}
        </details>
      )}
      <dialog ref={dialog} aria-label={t("未決事項を解決")} onClose={() => setResolving(null)}>
        <strong>{resolving?.text}</strong>
        <label>
          {t("本文に追記する結論（記載済みなら空欄）")}
          <textarea value={conclusion} onChange={(e) => setConclusion(e.target.value)} rows={3} />
        </label>
        <div className="question-actions">
          <button type="button" onClick={() => dialog.current?.close()}>
            {t("キャンセル")}
          </button>
          <button
            type="button"
            disabled={
              disabled ||
              (!body.trim() && !conclusion.trim()) ||
              !open.some((q) => q.id === resolving?.id && q.text === resolving.text)
            }
            onClick={() => {
              if (resolving) change(resolving, { resolved: true }, conclusion.trim());
              dialog.current?.close();
            }}
          >
            {t("解決済みにする")}
          </button>
        </div>
      </dialog>
    </section>
  );
}
