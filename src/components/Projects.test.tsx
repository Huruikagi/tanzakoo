import { beforeEach, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Projects } from "./Projects";
import { api, emptySnapshot } from "@/lib/api";
import { setLanguage } from "@/lib/i18n";
import { useWorkspace } from "@/lib/workspace";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  native: true,
  emptySnapshot: {
    project: { id: "a", name: "アプリA", memory: "個人用", revision: 1 },
    projects: [{ id: "a", name: "アプリA" }],
    memoryProposals: [],
    cards: [],
    proposals: [],
    conversations: [],
    messages: [],
    discussions: [],
    questions: [],
    agents: [],
    consents: [],
  },
  api: {
    action: vi.fn(),
    createProject: vi.fn(),
    switchProject: vi.fn(),
    deleteProject: vi.fn(),
    send: vi.fn(),
    snapshot: vi.fn(),
  },
}));
vi.mock("./MarkdownEditor", () => ({
  MarkdownEditor: ({
    value,
    onChange,
    label,
  }: {
    value: string;
    onChange: (value: string) => void;
    label: string;
  }) => <textarea aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />,
}));
beforeEach(() => {
  vi.resetAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  useWorkspace.setState({
    snapshot: {
      ...emptySnapshot,
      cards: [
        {
          id: "card",
          title: "通知",
          body: "通知なし",
          status: "decided",
          revision: 1,
          position: 1,
          source: "user",
          questions: [],
          deleted: false,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      consents: ["codex"],
      conversations: [{ id: "chat", title: "相談", agent: "codex", sessionId: null, createdAt: 1 }],
      memoryProposals: [
        {
          id: "p",
          baseRevision: 1,
          beforeMemory: "個人用",
          memory: "個人用。通知なし",
          reason: "方針を記録",
          state: "pending",
        },
      ],
    },
    loaded: true,
    switching: false,
    busy: null,
    chatOpen: false,
    chatError: null,
    conversation: "chat",
    references: [],
    planStatus: {
      available: true,
      accounts: [],
      active: { id: "a", label: "A", signedIn: true },
      warning: null,
    },
    projectDrafts: {},
    error: null,
  });
});
it.each([false, true])(
  "shows the proposed diff without applying it (editing during the request: %s)",
  async (editing) => {
    const user = userEvent.setup();
    const { snapshot, attach } = useWorkspace.getState();
    attach(snapshot.cards[0], "送信前の引用");
    const { references } = useWorkspace.getState();
    useWorkspace.setState({ snapshot: { ...snapshot, memoryProposals: [] }, chatOpen: false });
    let finish!: () => void;
    vi.mocked(api.send).mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve("turn");
      }),
    );
    vi.mocked(api.snapshot).mockResolvedValue(snapshot);
    render(<Projects />);
    await user.click(screen.getByRole("button", { name: "プロジェクトメモリ" }));
    await user.click(screen.getByRole("button", { name: "カードから変更を提案" }));
    expect(screen.getByRole("button", { name: "提案を作成中…" })).toBeDisabled();
    expect(api.send).toHaveBeenCalledWith(
      "chat",
      expect.stringMatching(/get_board.*未決事項.*propose_memory_change/),
      [],
      "a",
    );
    expect(useWorkspace.getState().references).toEqual(references);
    const editor = screen.getByLabelText("プロジェクトメモリ本文");
    if (editing) await user.type(editor, "の予定");
    await act(async () => finish());
    expect(screen.getByLabelText("メモリの差分")).toHaveTextContent("個人用。通知なし");
    expect(api.action).not.toHaveBeenCalled();
    if (editing) {
      expect(editor).toHaveValue("個人用の予定");
      expect(screen.getByRole("button", { name: "適用する" })).toBeDisabled();
      expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    } else {
      expect(editor).toHaveValue("個人用");
      await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    }
  },
);
it.each([false, true])(
  "auto-commits a new memory suggestion unless edited during the turn (editing: %s)",
  async (editing) => {
    const user = userEvent.setup();
    const { snapshot } = useWorkspace.getState();
    const proposal = { ...snapshot.memoryProposals[0], messageId: "turn" };
    const base = { ...snapshot, autoCommitEnabled: true, memoryProposals: [] };
    useWorkspace.setState({ snapshot: base });
    vi.mocked(api.snapshot).mockResolvedValue({ ...base, memoryProposals: [proposal] });
    vi.mocked(api.action).mockResolvedValue({
      ...base,
      project: { ...snapshot.project, revision: 2, memory: proposal.memory },
      memoryProposals: [{ ...proposal, state: "autoApplied" }],
    });
    let finish!: () => void;
    vi.mocked(api.send).mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve("turn");
      }),
    );
    render(<Projects />);
    await user.click(screen.getByRole("button", { name: "プロジェクトメモリ" }));
    expect(screen.getByText(/オートコミットがオン/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "カードから変更を提案" }));
    const editor = screen.getByLabelText("プロジェクトメモリ本文");
    if (editing) await user.type(editor, "の予定");
    await act(async () => finish());
    if (editing) {
      expect(api.action).not.toHaveBeenCalled();
      expect(editor).toHaveValue("個人用の予定");
      expect(screen.getByLabelText("メモリの差分")).toBeVisible();
    } else {
      expect(api.action).toHaveBeenCalledExactlyOnceWith(
        { type: "autoCommitProposals", ids: [], memoryId: "p", messageId: "turn" },
        "a",
      );
      expect(editor).toHaveValue(proposal.memory);
      expect(screen.getByText("プロジェクトメモリに変更を自動適用しました")).toBeVisible();
      expect(screen.queryByText("新しい変更提案はありません。")).not.toBeInTheDocument();
    }
  },
);
it("explains missing consent and opens the chat without sending", async () => {
  const user = userEvent.setup();
  useWorkspace.setState(({ snapshot }) => ({ snapshot: { ...snapshot, consents: [] } }));
  render(<Projects />);
  await user.click(screen.getByRole("button", { name: "プロジェクトメモリ" }));
  await user.click(screen.getByRole("button", { name: "カードから変更を提案" }));
  expect(screen.getByText("AIへの送信に同意してください。")).toBeVisible();
  expect(api.send).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "チャットを見る" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(useWorkspace.getState().chatOpen).toBe(true);
});
it("uses the UI language and does not count a previous proposal as a new one", async () => {
  setLanguage("en");
  const user = userEvent.setup();
  vi.mocked(api.snapshot).mockResolvedValue(useWorkspace.getState().snapshot);
  render(<Projects />);
  await user.click(screen.getByRole("button", { name: "Project memory" }));
  await user.click(screen.getByRole("button", { name: "Suggest changes from cards" }));
  expect(api.send).toHaveBeenCalledWith(
    "chat",
    expect.stringContaining("Suggest updates to project memory"),
    [],
    "a",
  );
  expect(screen.getByText("No new changes were proposed.")).toBeVisible();
});
it("disables suggestions when all cards are archived", async () => {
  const user = userEvent.setup();
  useWorkspace.setState(({ snapshot }) => ({
    snapshot: { ...snapshot, cards: snapshot.cards.map((card) => ({ ...card, deleted: true })) },
  }));
  render(<Projects />);
  await user.click(screen.getByRole("button", { name: "プロジェクトメモリ" }));
  expect(screen.getByRole("button", { name: "カードから変更を提案" })).toBeDisabled();
});
it("keeps memory unchanged until approval and prevents applying over a draft", async () => {
  const user = userEvent.setup();
  render(<Projects />);
  await user.click(screen.getByRole("button", { name: "プロジェクトメモリ" }));
  expect(screen.getByLabelText("プロジェクトメモリ本文")).toHaveValue("個人用");
  expect(screen.getByLabelText("メモリの差分")).toHaveTextContent("個人用。通知なし");
  await user.click(screen.getByRole("tab", { name: "変更後" }));
  expect(screen.getByText("個人用。通知なし")).toBeVisible();
  expect(api.action).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText("プロジェクトメモリ本文"), "の予定");
  expect(screen.getByRole("button", { name: "適用する" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "カードから変更を提案" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "取り消す" }));
  expect(screen.getByRole("button", { name: "カードから変更を提案" })).toBeEnabled();
  vi.mocked(api.action).mockResolvedValue({
    ...emptySnapshot,
    project: { ...emptySnapshot.project, memory: "個人用。通知なし", revision: 2 },
  });
  await user.click(screen.getByRole("button", { name: "適用する" }));
  expect(api.action).toHaveBeenCalledWith(
    { type: "resolveMemoryProposal", id: "p", apply: true },
    "a",
  );
  expect(screen.getByLabelText("プロジェクトメモリ本文")).toHaveValue("個人用。通知なし");
});
it("creates a project with its initial memory and switches to the empty board", async () => {
  const user = userEvent.setup();
  render(<Projects />);
  await user.click(screen.getByRole("button", { name: "新しいプロジェクト" }));
  await user.type(screen.getByLabelText("プロジェクト名"), "アプリB");
  await user.type(screen.getByLabelText("プロジェクトメモリ（任意）"), "家族で使う");
  vi.mocked(api.createProject).mockResolvedValue({
    ...emptySnapshot,
    project: { id: "b", name: "アプリB", memory: "家族で使う", revision: 2 },
  });
  await user.click(screen.getByRole("button", { name: "作成して開く" }));
  expect(api.createProject).toHaveBeenCalledWith("アプリB", "家族で使う");
  expect(useWorkspace.getState().snapshot.project.id).toBe("b");
  expect(useWorkspace.getState().conversation).toBeNull();
});

it("confirms the project and deletion scope, supports cancellation, and deletes only on confirmation", async () => {
  const user = userEvent.setup();
  render(<Projects />);
  await user.click(screen.getByRole("button", { name: "プロジェクトメモリ" }));
  await user.click(screen.getByRole("button", { name: "プロジェクトを削除" }));
  expect(screen.getByRole("heading", { name: "「アプリA」を削除しますか？" })).toBeVisible();
  expect(screen.getByText(/元に戻せません/)).toHaveTextContent("空のプロジェクト");
  expect(api.deleteProject).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "キャンセル" }));
  expect(api.deleteProject).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "プロジェクトを削除" }));
  vi.mocked(api.deleteProject).mockResolvedValue({
    snapshot: { ...emptySnapshot, project: { ...emptySnapshot.project, id: "b", name: "B" } },
    warning: null,
  });
  await user.click(screen.getByRole("button", { name: "削除する" }));
  expect(api.deleteProject).toHaveBeenCalledWith("a");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("keeps the confirmation and project visible after a failure", async () => {
  const user = userEvent.setup();
  render(<Projects />);
  await user.click(screen.getByRole("button", { name: "プロジェクトメモリ" }));
  await user.click(screen.getByRole("button", { name: "プロジェクトを削除" }));
  vi.mocked(api.deleteProject).mockRejectedValue("保存に失敗しました");
  await user.click(screen.getByRole("button", { name: "削除する" }));
  expect(screen.getByRole("alert")).toHaveTextContent("保存に失敗しました");
  expect(useWorkspace.getState().snapshot.project.id).toBe("a");
  expect(screen.getByRole("button", { name: "削除する" })).toBeEnabled();
});

it("disables deletion while the agent is running", async () => {
  useWorkspace.setState({ busy: { kind: "chat", conversation: "c" } });
  const user = userEvent.setup();
  render(<Projects />);
  await user.click(screen.getByRole("button", { name: "プロジェクトメモリ" }));
  expect(screen.getByRole("button", { name: "プロジェクトを削除" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "カードから変更を提案" })).toBeDisabled();
});
