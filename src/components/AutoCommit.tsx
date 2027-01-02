import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Zap } from "lucide-react";
import type { Proposal } from "@/bindings/Proposal";
import type { MemoryProposal } from "@/bindings/MemoryProposal";
import { native } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useWorkspace } from "@/lib/workspace";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { cardProposalFields } from "./Proposals";
import { TextDiff } from "./TextDiff";

export function AutoCommitMenu() {
  useTranslation();
  const enabled = useWorkspace((s) => s.snapshot.autoCommitEnabled);
  const locked = useWorkspace((s) => !!s.busy || s.switching);
  const [saving, setSaving] = useState(false);
  async function configure(enabled: boolean) {
    setSaving(true);
    await useWorkspace.getState().act({ type: "configureAutoCommit", enabled });
    setSaving(false);
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="xs"
          variant={enabled ? "secondary" : "ghost"}
          disabled={!native || locked || saving}
        >
          <Zap fill={enabled ? "currentColor" : "none"} />
          {enabled ? t("オートコミット ON") : t("オートコミット")}
          <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuCheckboxItem
          checked={!!enabled}
          disabled={locked || saving}
          onCheckedChange={(checked) => void configure(checked)}
        >
          {t("カードとメモリを自動適用")}
        </DropdownMenuCheckboxItem>
        <DropdownMenuLabel>
          {t(
            "このプロジェクトでPCから送信すると、応答完了時にカードとプロジェクトメモリの新しい変更提案を適用します。未保存の編集がある場合はその対象を除きます。",
          )}
        </DropdownMenuLabel>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AutoCommitNotice({
  proposals,
  memory,
}: {
  proposals: Proposal[];
  memory?: MemoryProposal;
}) {
  useTranslation();
  const [open, setOpen] = useState(false);
  const summary = !memory
    ? t("カード{{count}}件に変更を自動適用しました", { count: proposals.length })
    : proposals.length
      ? t("カード{{count}}件とメモリに変更を自動適用しました", { count: proposals.length })
      : t("プロジェクトメモリに変更を自動適用しました");
  return (
    <details className="my-2 text-xs" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer text-primary">{summary}</summary>
      {open && memory && (
        <article className="proposal">
          <p className="proposal-reason">{memory.reason}</p>
          <TextDiff label={t("メモリ")} before={memory.beforeMemory} after={memory.memory} />
        </article>
      )}
      {open &&
        proposals.map((p) => (
          <article className="proposal" key={p.id}>
            <Button
              size="choice"
              variant="link"
              onClick={() => useWorkspace.getState().select(p.cardId)}
            >
              {p.title}
            </Button>
            <p className="proposal-reason">{p.reason}</p>
            {cardProposalFields(p).map((field) => (
              <TextDiff key={field.label} {...field} />
            ))}
          </article>
        ))}
    </details>
  );
}
