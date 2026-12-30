import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, it, expect, vi } from "vitest";
import { emptySnapshot } from "../lib/api";
import { useCompanion, type View } from "./use-companion";
import { Chat } from "./Chat";
import { Cards } from "./Cards";

const initial: View = {
  ...emptySnapshot,
  project: { ...emptySnapshot.project, id: "proj" },
  consents: ["codex"],
  conversations: [{ id: "c", title: "壁打ち", agent: "codex" }],
};
function Harness({ cards = false }) {
  const state = useCompanion();
  const Component = cards ? Cards : Chat;
  return (
    <>
      {state.error && <div role="alert">{state.error}</div>}
      {state.view && <Component {...state} view={state.view} />}
    </>
  );
}

function mock(view: View, mutate: (op: Record<string, unknown>) => Response) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_path, init) => {
      const op = JSON.parse(init.body);
      if (op.type === "progress") return Response.json({ live: null, busy: false });
      if (op.type === "snapshot") return Response.json(view);
      return mutate(op);
    }),
  );
}
afterEach(() => vi.unstubAllGlobals());

it("retains unsent text after a rejected request without replaying it", async () => {
  const user = userEvent.setup();
  const mutate = vi.fn(() => Response.json({ error: "接続を確認してください" }, { status: 400 }));
  mock(initial, mutate);
  render(<Harness />);
  const input = await screen.findByRole("textbox", { name: "メッセージ" });
  await user.type(input, "相談です");
  await user.click(screen.getByRole("button", { name: "送信" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("接続を確認してください");
  expect(input).toHaveValue("相談です");
  expect(mutate).toHaveBeenCalledExactlyOnceWith({
    type: "send",
    uiLanguage: "ja",
    agent: "codex",
    projectId: "proj",
    conversationId: "c",
    text: "相談です",
    references: [],
  });
});

it("sends the selected open question while keeping the chat draft", async () => {
  const user = userEvent.setup();
  const change = vi.fn().mockResolvedValue(initial);
  const clearDiscussion = vi.fn();
  const reference = { cardId: "a", title: "通知", revision: 2, quote: "何時に送るか" };
  const view: View = {
    ...initial,
    cards: [
      {
        id: "a",
        title: reference.title,
        revision: 2,
        body: "朝",
        status: "decided",
        position: 1,
        source: "user",
        deleted: false,
        createdAt: 1,
        updatedAt: 2,
        questions: [{ id: "q", text: reference.quote, topic: false, resolved: false }],
      },
    ],
  };
  render(
    <Chat
      view={view}
      change={change}
      live={null}
      busy={false}
      writing={false}
      offline=""
      error=""
      refresh={vi.fn()}
      dismiss={vi.fn()}
      discussion={reference}
      clearDiscussion={clearDiscussion}
    />,
  );
  const input = screen.getByRole("textbox", { name: "メッセージ" });
  await user.type(input, "別の話");
  await user.click(screen.getByRole("button", { name: "AIと話し合う" }));
  expect(change).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      type: "send",
      references: [reference],
      text: expect.stringContaining(reference.quote),
    }),
  );
  expect(input).toHaveValue("別の話");
  expect(clearDiscussion).toHaveBeenCalledOnce();
});

it("submits the entire batch, without sending the separate chat draft", async () => {
  const user = userEvent.setup();
  const mutate = vi.fn(() => Response.json(null));
  const options = [
    { label: "はい", description: "" },
    { label: "いいえ", description: "" },
  ];
  mock(
    {
      ...initial,
      questions: ["一つ目", "二つ目"].map((question, i) => ({
        id: "q" + i,
        conversationId: "c",
        messageId: "m",
        state: "pending",
        question,
        options,
        selectedOption: null,
        answerText: null,
      })),
    },
    mutate,
  );
  render(<Harness />);
  const input = await screen.findByRole("textbox", { name: "メッセージ" });
  await user.type(input, "下書き");
  await user.click(screen.getAllByLabelText("はい")[0]);
  await user.click(screen.getAllByLabelText("自分で回答する")[1]);
  await user.type(screen.getByRole("textbox", { name: "自由回答" }), "考え中");
  await user.click(screen.getByRole("button", { name: "回答をまとめて送信" }));
  await waitFor(() =>
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "質問への回答",
        questionAnswers: [
          { questionId: "q0", optionIndex: 0, text: null },
          { questionId: "q1", optionIndex: null, text: "考え中" },
        ],
      }),
    ),
  );
  expect(input).toHaveValue("下書き");
});

it("keeps a conflicted card and its open question draft at the original revision", async () => {
  const user = userEvent.setup();
  const card = {
    id: "a",
    title: "元の案",
    revision: 3,
    body: "",
    status: "idea" as const,
    source: "user",
    position: 1,
    questions: [],
    deleted: false,
    createdAt: 1,
    updatedAt: 1,
  };
  const mutate = vi.fn(() => Response.json({ error: "更新されています" }, { status: 400 }));
  mock({ ...initial, cards: [card] }, mutate);
  render(<Harness cards />);
  await user.click(await screen.findByText("元の案"));
  await user.type(screen.getByLabelText("本文"), "草案");
  await user.click(screen.getByRole("button", { name: "未決事項を追加" }));
  await user.type(screen.getByLabelText("未決事項 1"), "どこで使うか");
  await user.click(screen.getByRole("button", { name: "保存" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("更新されています");
  expect(screen.getByLabelText("本文")).toHaveValue("草案");
  expect(screen.getByLabelText("未決事項 1")).toHaveValue("どこで使うか");
  expect(mutate).toHaveBeenCalledWith({
    type: "board",
    projectId: "proj",
    action: {
      type: "updateCard",
      card: {
        ...card,
        body: "草案",
        questions: [
          { id: expect.any(String), text: "どこで使うか", topic: false, resolved: false },
        ],
      },
    },
  });
});
