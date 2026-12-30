import { t } from "@/lib/i18n";
import { cardChanged } from "./card-questions";
import type { Card } from "@/bindings/Card";
import type { Proposal } from "@/bindings/Proposal";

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
