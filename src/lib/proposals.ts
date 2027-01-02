import { t } from "@/lib/i18n";
import { cardChanged } from "./card-questions";
import type { Card } from "@/bindings/Card";
import type { Proposal } from "@/bindings/Proposal";
import type { Workspace } from "./workspace/types";

export function autoCommitMemoryId(
  { snapshot, projectDrafts }: Pick<Workspace, "snapshot" | "projectDrafts">,
  messageId: string,
): string | null {
  const { project, memoryProposals } = snapshot;
  if (projectDrafts[project.id]) return null;
  const candidates = memoryProposals.filter(
    (p) =>
      p.messageId === messageId && p.state === "pending" && p.baseRevision === project.revision,
  );
  // Each proposal replaces the entire memory. Leave competing versions for review.
  return candidates.length === 1 ? candidates[0].id : null;
}

export function proposalBlockReason(
  proposal: Proposal,
  card: Card | undefined,
  draft: Pick<Card, "title" | "body" | "questions"> | undefined,
): string | null {
  if (!card || card.deleted) return t("アーカイブ済み");
  if (proposal.baseRevision !== card.revision) return t("カードが更新されています");
  if (draft && cardChanged(draft, card)) return t("未保存の編集があります");
  return null;
}
