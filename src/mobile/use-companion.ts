import { currentLocale, systemMessage, t } from "../lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Snapshot } from "../bindings/Snapshot";
import type { BoardAction } from "../bindings/BoardAction";
import type { Message } from "../bindings/Message";
import type { QuestionAnswer } from "../bindings/QuestionAnswer";

export type View = Pick<
  Snapshot,
  | "project"
  | "projects"
  | "messages"
  | "cards"
  | "proposals"
  | "memoryProposals"
  | "questions"
  | "consents"
> & {
  conversations: Pick<Snapshot["conversations"][number], "id" | "title" | "agent">[];
};
type Progress = { busy: boolean; live: { conversationId: string; text: string } | null };
type Mutation =
  | {
      type: "board";
      action: Extract<
        BoardAction,
        {
          type:
            | "createCard"
            | "updateCard"
            | "resolveProposal"
            | "resolveMemoryProposal"
            | "newConversation";
        }
      >;
    }
  | { type: "switch"; projectId: string }
  | ({ type: "send"; agent: string; questionAnswers?: QuestionAnswer[] } & Pick<
      Message,
      "conversationId" | "text" | "references"
    >);

async function request<T>(body: object): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch("/api", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Tanzakoo": "mobile" },
      body: JSON.stringify(body),
      signal: controller.signal,
      redirect: "error",
    });
    if (response.status === 401 || response.status === 403)
      throw new Error(t("ログインと接続先を確認してください。"));
    if (!response.ok) {
      const problem = await response.json().catch(() => null);
      throw new Error(
        systemMessage(problem?.error ?? t("PCでTanzakooの起動と接続を確認してください。")),
      );
    }
    return await response.json();
  } finally {
    window.clearTimeout(timeout);
  }
}

export function useCompanion() {
  const [view, setView] = useState<View>();
  const [progress, setProgress] = useState<Progress>({ busy: false, live: null });
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState("");
  const locked = useRef(false);
  const generation = useRef(0);
  const refresh = useCallback(async (full = true) => {
    if (locked.current) return;
    const ticket = ++generation.current;
    try {
      const status = await request<Progress>({ type: "progress" });
      if (ticket !== generation.current) return;
      const snapshot = full || !status.busy ? await request<View>({ type: "snapshot" }) : null;
      if (ticket !== generation.current) return;
      if (snapshot) setView(snapshot);
      setProgress(status);
      setOffline("");
    } catch (e) {
      if (ticket === generation.current)
        setOffline(e instanceof TypeError ? t("PCに再接続しています…") : String(e));
    }
  }, []);
  useEffect(() => {
    let stopped = false;
    const invalidate = () => {
      generation.current++;
    };
    let timer: number;
    const resume = () => {
      window.clearTimeout(timer);
      if (document.hidden) {
        invalidate();
        return;
      }
      void refresh().then(schedule);
    };
    function schedule() {
      window.clearTimeout(timer);
      if (stopped || document.hidden) return;
      timer = window.setTimeout(
        () => void refresh(!progress.busy || !!offline).then(schedule),
        offline ? 5000 : progress.busy ? 1200 : 15000,
      );
    }
    resume();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", resume);
    return () => {
      stopped = true;
      invalidate();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("pageshow", resume);
    };
  }, [refresh, progress.busy, offline]);

  async function change(action: Mutation) {
    if (locked.current || !view) return;
    generation.current++;
    locked.current = true;
    setWriting(true);
    setError("");
    try {
      const snapshot = await request<View | null>({
        projectId: view.project.id,
        ...action,
        ...(action.type === "send" ? { uiLanguage: currentLocale() } : {}),
      });
      if (snapshot) setView(snapshot);
      else setProgress({ busy: true, live: null });
      return snapshot ?? view;
    } catch (e) {
      setError(
        e instanceof TypeError || e instanceof DOMException
          ? t("結果を確認できません。再送前に履歴を更新してください。")
          : String(e),
      );
      return;
    } finally {
      locked.current = false;
      setWriting(false);
      if (action.type === "send" || action.type === "switch") void refresh();
    }
  }
  return {
    view,
    ...progress,
    writing,
    error,
    offline,
    refresh,
    change,
    dismiss: () => setError(""),
  };
}

export type Controls = ReturnType<typeof useCompanion> & { view: View };
