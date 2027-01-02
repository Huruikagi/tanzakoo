import { memo, Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Paperclip } from "lucide-react";
import { t, systemMessage } from "@/lib/i18n";
import { agentLabel } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import type { Snapshot } from "@/bindings/Snapshot";
import { Markdown } from "./Markdown";
import { DiscussionNotice } from "./DiscussionNotice";
import { QuestionChoices } from "./QuestionChoices";
import { AutoCommitNotice } from "./AutoCommit";

export const ChatHistory = memo(function ChatHistory({
  snapshot,
  conversation,
  agent,
  disabled,
}: {
  snapshot: Snapshot;
  conversation: string | null;
  agent: string;
  disabled: boolean;
}) {
  useTranslation();
  const messages = snapshot.messages.filter((m) => m.conversationId === conversation);
  // Display turn results after the last message, even if there was no assistant text.
  const turnEnds = new Map<string, string>();
  const questionsByMessage = new Map<string, typeof snapshot.questions>();
  const commitsByMessage = new Map<string, typeof snapshot.proposals>();
  const memoryByMessage = new Map<string, (typeof snapshot.memoryProposals)[number]>();
  let turnId: string | undefined;
  for (const message of messages) {
    if (message.role === "user") turnId = message.id;
    if (turnId) turnEnds.set(turnId, message.id);
  }
  for (const p of snapshot.proposals) {
    if (p.state !== "autoApplied" || !p.messageId) continue;
    const end = turnEnds.get(p.messageId);
    if (end) commitsByMessage.set(end, [...(commitsByMessage.get(end) ?? []), p]);
  }
  for (const p of snapshot.memoryProposals) {
    if (p.state !== "autoApplied" || !p.messageId) continue;
    const end = turnEnds.get(p.messageId);
    if (end) memoryByMessage.set(end, p);
  }
  for (const q of snapshot.questions) {
    if (q.state === "pending" || q.conversationId !== conversation) continue;
    const end = turnEnds.get(q.messageId);
    if (end) questionsByMessage.set(end, [...(questionsByMessage.get(end) ?? []), q]);
  }

  return (
    <>
      {" "}
      {messages.map((m) => (
        <Fragment key={m.id}>
          <article className={`message message-${m.role}`}>
            <div className="message-label">
              {m.role === "user"
                ? t("あなた")
                : m.role === "error"
                  ? t("エラー")
                  : agentLabel(agent)}
            </div>
            {m.references.length > 0 && (
              <div className="message-references">
                {m.references.map((r, index) => (
                  <button
                    key={index}
                    className="reference-chip"
                    title={r.quote || r.title}
                    onClick={() => useWorkspace.getState().select(r.cardId)}
                  >
                    <Paperclip size={11} />
                    {r.title}
                    {r.quote && t(" · 引用")}
                  </button>
                ))}
              </div>
            )}
            <Markdown>{m.role === "error" ? systemMessage(m.text) : m.text}</Markdown>
          </article>
          {snapshot.discussions
            .filter((d) => d.conversationId === conversation && d.messageId === m.id)
            .map((d) => (
              <DiscussionNotice key={d.id} discussion={d} />
            ))}
          {(commitsByMessage.has(m.id) || memoryByMessage.has(m.id)) && (
            <AutoCommitNotice
              proposals={commitsByMessage.get(m.id) ?? []}
              memory={memoryByMessage.get(m.id)}
            />
          )}
          {!!questionsByMessage.get(m.id)?.length && (
            <QuestionChoices
              key={`${snapshot.project.id}:${questionsByMessage.get(m.id)![0]!.messageId}`}
              questions={questionsByMessage.get(m.id)!}
              disabled={disabled}
            />
          )}
        </Fragment>
      ))}
    </>
  );
});
