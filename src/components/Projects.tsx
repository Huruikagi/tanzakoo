import { t, systemMessage } from "@/lib/i18n";
import { useTranslation } from "react-i18next";
import { useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { FolderOpen, Plus, NotebookPen, Save, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWorkspace } from "@/lib/workspace";
import { native } from "@/lib/api";
import { MarkdownEditor } from "./MarkdownEditor";
import { Markdown } from "./Markdown";
import { ProposalCard, Proposals } from "./Proposals";
import { editDraft } from "@/lib/draft";
import { ReferenceMaterials } from "./ReferenceMaterials";

export function Projects() {
  useTranslation();
  const { snapshot, busy, switching, loaded, changeProject } = useWorkspace(
    useShallow((s) => ({
      snapshot: s.snapshot,
      busy: s.busy,
      switching: s.switching,
      loaded: s.loaded,
      changeProject: s.changeProject,
    })),
  );
  const [creating, setCreating] = useState(false);
  const disabled = !native || !loaded || !!busy || switching;
  const pending = snapshot.memoryProposals.filter((p) => p.state === "pending").length;
  return (
    <div
      className="project-controls"
      title={busy ? t("AIの応答中はプロジェクトを切り替えられません") : undefined}
    >
      <FolderOpen size={15} aria-hidden="true" />
      <Select
        value={snapshot.project.id}
        disabled={disabled}
        onValueChange={(id) => void changeProject(id)}
      >
        <SelectTrigger aria-label={t("プロジェクト")} size="sm">
          <SelectValue placeholder={t("プロジェクト")} />
        </SelectTrigger>
        <SelectContent>
          {snapshot.projects.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogTrigger asChild>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t("新しいプロジェクト")}
            disabled={disabled}
          >
            <Plus />
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("新しいプロジェクト")}</DialogTitle>
            <DialogDescription>
              {t("ボード・会話・メモリを、このプロジェクト専用に保存します。")}
            </DialogDescription>
          </DialogHeader>
          <CreateProject onCreated={() => setCreating(false)} />
        </DialogContent>
      </Dialog>
      <ReferenceMaterials key={`materials-${snapshot.project.id}`} />
      <Dialog key={snapshot.project.id}>
        <DialogTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            disabled={!native || !loaded || switching}
            aria-label={t("プロジェクトメモリ")}
          >
            <NotebookPen />
            {t("メモリ")}
            {pending > 0 && <span className="proposal-count">{pending}</span>}
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-[740px]">
          <DialogHeader>
            <DialogTitle>{t("プロジェクトメモリ")}</DialogTitle>
            <DialogDescription>
              {t("目的・制約・進め方など、会話をまたいでAIと共有したい前提を書いておけます。")}
            </DialogDescription>
          </DialogHeader>
          <ProjectMemory />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CreateProject({ onCreated }: { onCreated: () => void }) {
  useTranslation();
  const [name, setName] = useState("");
  const [memory, setMemory] = useState("");
  const [error, setError] = useState("");
  const { createProject, switching } = useWorkspace(
    useShallow((s) => ({ createProject: s.createProject, switching: s.switching })),
  );
  async function create() {
    if (await createProject(name, memory)) onCreated();
    else setError(useWorkspace.getState().error ?? t("作成できませんでした。"));
  }
  return (
    <form
      className="project-form"
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
    >
      <label htmlFor="new-project-name">{t("プロジェクト名")}</label>
      <Input
        id="new-project-name"
        value={name}
        maxLength={200}
        onChange={(e) => setName(e.target.value)}
        disabled={switching}
      />
      <label htmlFor="new-project-memory">{t("プロジェクトメモリ（任意）")}</label>
      <Textarea
        id="new-project-memory"
        value={memory}
        onChange={(e) => setMemory(e.target.value)}
        disabled={switching}
        placeholder={t("何を作るか、誰のためか、大切にしたいこと…")}
        rows={6}
      />
      {error && <p role="alert">{systemMessage(error)}</p>}
      <Button type="submit" disabled={!name.trim() || switching}>
        {switching ? t("作成しています…") : t("作成して開く")}
      </Button>
    </form>
  );
}

function ProjectMemory() {
  useTranslation();
  const { snapshot, projectDrafts, act, busy, switching, needsPermission } = useWorkspace(
    useShallow((s) => ({
      snapshot: s.snapshot,
      projectDrafts: s.projectDrafts,
      act: s.act,
      busy: s.busy,
      switching: s.switching,
      needsPermission: s.permissions.length > 0,
    })),
  );
  const project = snapshot.project;
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [request, setRequest] = useState<"running" | { message: string } | null>(null);
  const proposalsRef = useRef<HTMLElement>(null);
  const { value, dirty, stale, update, reset } = editDraft(
    { name: project.name, memory: project.memory, revision: project.revision },
    projectDrafts[project.id],
    (next) => {
      useWorkspace.getState().draftProject(project.id, next);
      setMessage("");
      if (request !== "running") setRequest(null);
    },
  );
  const proposals = snapshot.memoryProposals.filter((p) => p.state === "pending").reverse();
  const hasCards = snapshot.cards.some((card) => !card.deleted);
  function suggestionHint() {
    if (request === "running") return needsPermission ? t("操作の確認を待っています") : null;
    if (request) return systemMessage(request.message);
    if (!hasCards) return t("ボードにカードを追加すると利用できます。");
    if (dirty) return t("依頼する前に、下書きを保存するか取り消してください。");
    if (busy) return t("AIの処理が終わってから依頼できます。");
    if (snapshot.autoCommitEnabled)
      return t("オートコミットがオンです。応答完了時にメモリの変更を自動適用します。");
    return t("現在のチャットでAIに依頼します。適用するまでメモリは変わりません。");
  }
  async function suggestMemory() {
    const workspace = useWorkspace.getState();
    setMessage("");
    setRequest("running");
    workspace.setChatOpen(true);
    const sent = await workspace.send(
      t(
        "カードからプロジェクトメモリの変更を提案してください。get_boardで保存済みの全カードと現在のメモリを読み、今後の会話でも共有したい目的・制約・進め方を整理してください。未決事項や未適用の提案は確定扱いせず、既存の有効な内容を残してください。変更があれば、根拠のカードを理由に添えてpropose_memory_changeで1件にまとめてください。変更が不要なら理由だけ答えてください。カードの追加・変更・移動は不要です。",
      ),
      workspace.newChatAgent,
      { useReferences: false },
    );
    const latest = useWorkspace.getState();
    if (!sent || latest.error) {
      setRequest({ message: latest.chatError ?? latest.error ?? t("操作に失敗しました。") });
      return;
    }
    const previousIds = new Set(snapshot.memoryProposals.map((p) => p.id));
    const added = latest.snapshot.memoryProposals.filter((p) => !previousIds.has(p.id));
    if (added.some((p) => p.state === "autoApplied")) {
      setRequest({ message: t("プロジェクトメモリに変更を自動適用しました") });
      return;
    }
    const pending = added.filter((p) => p.state === "pending");
    if (!pending.length) setRequest({ message: t("新しい変更提案はありません。") });
    else if (snapshot.autoCommitEnabled && pending.length > 1)
      setRequest({ message: t("メモリの提案が複数あります。内容を確認してください。") });
    else setRequest(null);
    if (pending.length && !latest.projectDrafts[project.id])
      requestAnimationFrame(() => proposalsRef.current?.scrollIntoView({ block: "start" }));
  }
  async function save() {
    setSaving(true);
    const result = await act({
      type: "updateProject",
      name: value.name,
      memory: value.memory,
      revision: value.revision,
    });
    if (result) {
      reset();
      setMessage(t("保存しました。"));
    } else setMessage(useWorkspace.getState().error ?? t("保存できませんでした。"));
    setSaving(false);
  }
  async function resolve(id: string, apply: boolean) {
    setSaving(true);
    const result = await act({ type: "resolveMemoryProposal", id, apply });
    setMessage(
      result
        ? apply
          ? t("メモリに適用しました。")
          : t("提案を却下しました。")
        : (useWorkspace.getState().error ?? t("操作に失敗しました。")),
    );
    setSaving(false);
  }
  return (
    <div className="project-memory-scroll">
      <div className="project-form" inert={saving}>
        <label htmlFor="project-name">{t("プロジェクト名")}</label>
        <Input
          id="project-name"
          value={value.name}
          maxLength={200}
          onChange={(e) => update({ name: e.target.value })}
        />
        <Tabs defaultValue="edit">
          <TabsList>
            <TabsTrigger value="edit">{t("編集")}</TabsTrigger>
            <TabsTrigger value="preview">{t("プレビュー")}</TabsTrigger>
          </TabsList>
          <TabsContent value="edit">
            <MarkdownEditor
              label={t("プロジェクトメモリ本文")}
              value={value.memory}
              onChange={(memory) => update({ memory })}
              onSelection={() => {}}
            />
          </TabsContent>
          <TabsContent value="preview">
            <Markdown>{value.memory || t("まだメモリはありません。")}</Markdown>
          </TabsContent>
        </Tabs>
        <div className="project-save">
          <span className="hint muted">
            {dirty && t("未保存の変更は、アプリを閉じると失われます")}
          </span>
          <Button size="sm" variant="ghost" disabled={!dirty} onClick={reset}>
            {t("取り消す")}
          </Button>
          <Button
            size="sm"
            disabled={!dirty || stale || !value.name.trim()}
            onClick={() => void save()}
          >
            <Save />
            {t("保存")}
          </Button>
        </div>
        {stale && (
          <p role="alert">
            {t(
              "ほかの操作でメモリが更新されました。下書きを控えてから「取り消す」で最新の内容を確認してください。",
            )}
          </p>
        )}
      </div>
      <output aria-live="polite">{systemMessage(message)}</output>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={!hasCards || dirty || saving || request === "running" || !!busy || switching}
          onClick={() => void suggestMemory()}
        >
          <Sparkles />
          {request === "running" ? t("提案を作成中…") : t("カードから変更を提案")}
        </Button>
        <output className="text-xs text-muted-foreground" aria-live="polite">
          {suggestionHint()}
        </output>
        {request && (
          <DialogClose asChild>
            <Button size="sm" variant="link">
              {t("チャットを見る")}
            </Button>
          </DialogClose>
        )}
      </div>
      <Proposals count={proposals.length} ref={proposalsRef}>
        {proposals.map((p) => (
          <ProposalCard
            key={p.id}
            reason={p.reason}
            fields={[{ label: t("メモリ"), before: p.beforeMemory, after: p.memory }]}
            after={<Markdown>{p.memory || t("（空）")}</Markdown>}
            outdated={
              p.baseRevision !== project.revision
                ? t("提案後にメモリが変わったため適用できません。")
                : null
            }
            dirty={dirty}
            disabled={saving}
            onResolve={(apply) => void resolve(p.id, apply)}
          />
        ))}
      </Proposals>
      <DeleteProject disabled={saving} />
    </div>
  );
}

function DeleteProject({ disabled }: { disabled: boolean }) {
  useTranslation();
  const { snapshot, busy, switching, deleteProject } = useWorkspace(
    useShallow((s) => ({
      snapshot: s.snapshot,
      busy: s.busy,
      switching: s.switching,
      deleteProject: s.deleteProject,
    })),
  );
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const blocked = disabled || !!busy || switching;
  async function remove() {
    setError("");
    if (!(await deleteProject(snapshot.project.id))) {
      setError(useWorkspace.getState().error ?? t("処理が終わってから削除してください。"));
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!switching) {
          setOpen(next);
          setError("");
        }
      }}
    >
      <div className="mt-6 border-t pt-4">
        <DialogTrigger asChild>
          <Button variant="destructive" size="sm" disabled={blocked}>
            <Trash2 />
            {t("プロジェクトを削除")}
          </Button>
        </DialogTrigger>
        {busy && <p className="hint muted">{t("AIの処理が終わってから削除できます。")}</p>}
      </div>
      <DialogContent showCloseButton={!switching}>
        <DialogHeader>
          <DialogTitle>
            {t("「{{value0}}」を削除しますか？", { value0: snapshot.project.name })}
          </DialogTitle>
          <DialogDescription>
            {t(
              "このプロジェクトのカード・会話・メモリ・変更提案と未保存の下書きを削除します。元に戻せません。{{value0}}",
              {
                value0:
                  snapshot.projects.length === 1
                    ? t("削除後は空のプロジェクトを開きます。")
                    : t("削除後は別のプロジェクトを開きます。"),
              },
            )}
          </DialogDescription>
        </DialogHeader>
        {error && <p role="alert">{systemMessage(error)}</p>}
        <DialogFooter>
          <Button variant="outline" disabled={switching} onClick={() => setOpen(false)}>
            {t("キャンセル")}
          </Button>
          <Button variant="destructive" disabled={blocked} onClick={() => void remove()}>
            {switching ? t("削除しています…") : t("削除する")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
