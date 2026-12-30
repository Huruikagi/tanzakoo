import type { Card } from "@/bindings/Card";
import type { CardQuestion } from "@/bindings/CardQuestion";
import type { CardReference } from "@/bindings/CardReference";
import { t } from "./i18n";

type Content = Pick<Card, "title" | "body" | "questions">;
export function cardChanged(a: Content, b: Content) {
  return (
    a.title !== b.title ||
    a.body !== b.body ||
    a.questions.length !== b.questions.length ||
    a.questions.some(({ id, text, resolved, topic }, index) => {
      const other = b.questions[index];
      return (
        id !== other.id ||
        text !== other.text ||
        resolved !== other.resolved ||
        topic !== other.topic
      );
    })
  );
}

export function retitle(questions: CardQuestion[], title: string) {
  return {
    title,
    questions: questions.map((q) => (q.topic && !q.resolved ? { ...q, text: title.trim() } : q)),
  };
}

export function questionReference(card: Card, question: CardQuestion): CardReference {
  return { cardId: card.id, title: card.title, revision: card.revision, quote: question.text };
}

export function discussionPrompt(reference: CardReference) {
  if (reference.quote === reference.title)
    return t("「{{title}}」について、まだ決まっていない点を話し合いたいです。", {
      title: reference.title,
    });
  return t("「{{title}}」の未決事項「{{question}}」について話し合いたいです。", {
    title: reference.title,
    question: reference.quote,
  });
}

export function openCount(card: Pick<Card, "questions">) {
  return card.questions.filter((q) => !q.resolved).length;
}

export function matchesCard(card: Card, search: string, onlyOpen: boolean) {
  if (onlyOpen && !openCount(card)) return false;
  const query = search.trim().toLocaleLowerCase();
  return (
    !query ||
    [card.title, card.body].some((text) => text.toLocaleLowerCase().includes(query)) ||
    card.questions.some(
      (q) => (!onlyOpen || !q.resolved) && q.text.toLocaleLowerCase().includes(query),
    )
  );
}

export function questionSummary(questions: CardQuestion[]) {
  return questions
    .map(
      (q) =>
        `[${q.resolved ? t("解決済み") : t("未決")}] ${q.topic ? t("カードの主題") + " · " : ""}${q.text}`,
    )
    .join("\n");
}

export function invalidQuestions(questions: CardQuestion[]) {
  const open = questions.filter((q) => !q.resolved).map((q) => q.text.trim());
  return open.includes("") || new Set(open).size !== open.length;
}
