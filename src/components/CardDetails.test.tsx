import { beforeEach, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CardDetails } from "./CardDetails";
import { PendingProposals } from "./PendingProposals";
import { useWorkspace } from "@/lib/workspace";
import { emptySnapshot, api } from "@/lib/api";
import type { Card } from "@/bindings/Card";
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  emptySnapshot: {
    project: { id: "a", name: "A", memory: "", revision: 1 },
    projects: [],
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
  api: { action: vi.fn() },
}));
vi.mock("./MarkdownEditor", () => ({
  MarkdownEditor: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <textarea aria-label="カード本文" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
const card: Card = {
  id: "a",
  title: "通知",
  body: "毎朝",
  status: "idea",
  revision: 1,
  position: 1,
  source: "codex",
  questions: [],
  deleted: false,
  createdAt: 1,
  updatedAt: 1,
};
beforeEach(() => {
  vi.resetAllMocks();
  Element.prototype.scrollTo = vi.fn();
  useWorkspace.setState({
    selected: card.id,
    proposalNavigation: null,
    drafts: {},
    references: [],
    snapshot: {
      ...emptySnapshot,
      cards: [card],
      proposals: [
        {
          id: "p",
          cardId: card.id,
          baseRevision: 1,
          beforeTitle: "通知",
          beforeQuestions: [],
          questions: [],
          beforeBody: "毎朝",
          title: "通知",
          body: "毎夕",
          reason: "利用時間に合わせる",
          state: "pending",
          createdAt: 1,
        },
      ],
    },
  });
});
it("navigates to proposals on each pending item click, but not on ordinary selection or refresh", async () => {
  const user = userEvent.setup();
  render(
    <>
      <CardDetails />
      <PendingProposals />
    </>,
  );
  expect(Element.prototype.scrollTo).not.toHaveBeenCalled();
  const item = within(screen.getByRole("region", { name: "未承認のカード変更" })).getByRole(
    "button",
    { name: card.title },
  );
  await user.click(item);
  await waitFor(() => expect(Element.prototype.scrollTo).toHaveBeenCalledTimes(1));
  expect(useWorkspace.getState().proposalNavigation).toBeNull();
  act(() => {
    const snapshot = useWorkspace.getState().snapshot;
    useWorkspace.setState({ snapshot: { ...snapshot, proposals: [...snapshot.proposals] } });
    useWorkspace.getState().select(card.id);
  });
  expect(Element.prototype.scrollTo).toHaveBeenCalledTimes(1);
  await user.click(item);
  await waitFor(() => expect(Element.prototype.scrollTo).toHaveBeenCalledTimes(2));
  expect(api.action).not.toHaveBeenCalled();
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(card.title);
  await user.clear(screen.getByLabelText("タイトル"));
  await user.type(screen.getByLabelText("タイトル"), "新しいタイトル");
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("新しいタイトル");
  expect(Element.prototype.scrollTo).toHaveBeenCalledTimes(2);
});
it("marks the main topic without retyping it and follows title edits", async () => {
  const user = userEvent.setup();
  render(<CardDetails />);
  await user.click(screen.getByRole("button", { name: "カード自体を未決にする" }));
  expect(screen.getByText("カードの主題 · 通知")).toBeVisible();
  expect(screen.queryByLabelText("未決事項 1")).toBeNull();
  await user.type(screen.getByLabelText("タイトル"), "の可否");
  expect(screen.getByText("カードの主題 · 通知の可否")).toBeVisible();
  expect(useWorkspace.getState().drafts.a.questions).toEqual([
    { id: expect.any(String), text: "通知の可否", topic: true, resolved: false },
  ]);
  await user.click(screen.getByRole("button", { name: "主題の未決マークを外す" }));
  expect(screen.queryByText("未決 1件")).toBeNull();
});

it("edits questions in the card draft and saves the conclusion and history together", async () => {
  const user = userEvent.setup();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  render(<CardDetails />);
  await user.click(screen.getByRole("button", { name: "未決事項を追加" }));
  const input = screen.getByLabelText("未決事項 1");
  expect(input).toHaveFocus();
  const save = screen.getByRole("button", { name: "保存" });
  expect(save).toBeDisabled();
  await user.type(input, "休日も送るか");
  expect(screen.getByRole("button", { name: "適用する" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "AIと話し合う" })).toBeDisabled();
  const question = useWorkspace.getState().drafts.a.questions[0];
  await user.click(screen.getByRole("button", { name: "解決" }));
  await user.type(screen.getByLabelText(/本文に追記/), "休日は送らない。");
  await user.click(screen.getByRole("button", { name: "解決済みにする" }));
  expect(screen.getByText("解決済み 1件")).toBeVisible();
  expect(api.action).not.toHaveBeenCalled();
  const saved = {
    ...card,
    body: "毎朝\n\n休日は送らない。",
    questions: [{ ...question, resolved: true }],
  };
  vi.mocked(api.action).mockResolvedValue({ ...emptySnapshot, cards: [{ ...saved, revision: 2 }] });
  await user.click(save);
  expect(api.action).toHaveBeenCalledWith({ type: "updateCard", card: saved }, "a");
  await user.click(screen.getByText("解決済み 1件"));
  await user.click(screen.getByRole("button", { name: "未決に戻す" }));
  expect(screen.getByLabelText("未決事項 1")).toHaveValue("休日も送るか");
  expect(screen.getByLabelText("カード本文")).toHaveValue(saved.body);
  await user.click(screen.getByRole("button", { name: "取り消す" }));
  expect(screen.queryByLabelText("未決事項 1")).toBeNull();
});

it("shows question proposals separately from the saved questions and starts a focused chat", async () => {
  const user = userEvent.setup();
  const snapshot = useWorkspace.getState().snapshot;
  const q = { id: "q", text: "休日も送るか", topic: false, resolved: false };
  const send = vi.spyOn(useWorkspace.getState(), "send").mockResolvedValue(true);
  useWorkspace.setState({
    snapshot: {
      ...snapshot,
      cards: [{ ...card, questions: [q] }],
      proposals: [
        { ...snapshot.proposals[0], beforeQuestions: [q], questions: [{ ...q, resolved: true }] },
      ],
    },
  });
  render(<CardDetails />);
  expect(screen.getByLabelText("未決事項の差分")).toHaveTextContent("解決済み");
  await user.click(screen.getByRole("button", { name: "AIと話し合う" }));
  expect(send).toHaveBeenCalledWith(expect.stringContaining(q.text), "codex", {
    cardReference: { cardId: card.id, title: card.title, revision: 1, quote: q.text },
  });
  expect(useWorkspace.getState().chatOpen).toBe(true);
  send.mockRestore();
});
it("shows a proposal separately and only applies after clicking Apply", async () => {
  const user = userEvent.setup();
  render(<CardDetails />);
  expect(screen.getByLabelText("カード本文")).toHaveValue("毎朝");
  expect(screen.getByLabelText("本文の差分")).toHaveTextContent("毎夕");
  expect(api.action).not.toHaveBeenCalled();
  vi.mocked(api.action).mockResolvedValue({
    ...emptySnapshot,
    cards: [{ ...card, body: "毎夕", revision: 2 }],
  });
  await user.click(screen.getByRole("button", { name: "適用する" }));
  expect(api.action).toHaveBeenCalledWith({ type: "resolveProposal", id: "p", apply: true }, "a");
  expect(screen.getByLabelText("カード本文")).toHaveValue("毎夕");
});
it("attaches the saved card and disables proposal apply while there is an unsaved draft", async () => {
  const user = userEvent.setup();
  render(<CardDetails />);
  await user.click(screen.getByRole("button", { name: "会話に参照" }));
  expect(useWorkspace.getState().references[0]).toMatchObject({ cardId: "a", revision: 1 });
  await user.type(screen.getByLabelText("カード本文"), "の予定");
  expect(screen.getByRole("button", { name: "適用する" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "会話に参照" })).toBeDisabled();
});
it("replaces the displayed proposal while keeping the saved card as the comparison base", async () => {
  const user = userEvent.setup();
  render(<CardDetails />);
  const snapshot = useWorkspace.getState().snapshot;
  const previous = snapshot.proposals[0]!;
  const latest = { ...previous, id: "latest", body: "平日の毎夕", reason: "曜日も指定" };
  act(() => {
    useWorkspace.setState({
      snapshot: {
        ...snapshot,
        proposals: [{ ...previous, state: "superseded" }, latest],
      },
    });
  });
  expect(screen.queryByText("毎夕")).not.toBeInTheDocument();
  expect(screen.getByLabelText("本文の差分")).toHaveTextContent("平日の毎夕");
  expect(screen.getByLabelText("カード本文")).toHaveValue("毎朝");
  expect(within(screen.getByRole("article")).getByLabelText("本文の差分")).toHaveTextContent(
    "毎朝",
  );
  expect(screen.getAllByRole("button", { name: "適用する" })).toHaveLength(1);
  expect(api.action).not.toHaveBeenCalled();
  vi.mocked(api.action).mockResolvedValue({
    ...snapshot,
    cards: [{ ...card, body: latest.body, revision: 2 }],
    proposals: [{ ...latest, state: "applied" }],
  });
  await user.click(screen.getByRole("button", { name: "適用する" }));
  expect(api.action).toHaveBeenCalledWith(
    { type: "resolveProposal", id: "latest", apply: true },
    "a",
  );
});
