import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { externalAgent } from "./external-agents";
import { currentLocale } from "./i18n";
import type { Snapshot } from "@/bindings/Snapshot";
import type { BoardAction } from "@/bindings/BoardAction";
import type { CardReference } from "@/bindings/CardReference";
import type { ConnectionStatus } from "@/bindings/ConnectionStatus";
import type { ChatOption } from "@/bindings/ChatOption";
import type { ExportResult } from "@/bindings/ExportResult";
import type { DeleteProjectResult } from "@/bindings/DeleteProjectResult";
import type { QuestionAnswer } from "@/bindings/QuestionAnswer";
import type { ReviewStatus } from "@/bindings/ReviewStatus";
import type { PlanStatus } from "@/bindings/PlanStatus";
import type { NotificationMode } from "@/bindings/NotificationMode";
import type { NotificationSettings } from "@/bindings/NotificationSettings";
import type { NotificationPermission } from "@/bindings/NotificationPermission";
import type { NotificationTarget } from "@/bindings/NotificationTarget";
export type PlanAction = "list" | "restore" | "login" | "select" | "logout" | "usage";

export type AgentEvent = {
  conversationId: string;
  kind: string;
  text: string;
  detail: unknown;
};
export const native = isTauri();
/** Matches `agent_setup::CLAUDE_UNAVAILABLE`: this build offers no Claude connection. */
export const CLAUDE_UNAVAILABLE = "@tanzakoo/claude-unavailable";
/** Keep the stored engine id while showing the user's connection in the UI. */
export const agentLabel = (agent?: string) =>
  agent === "claude"
    ? "Claude"
    : agent === "cursor"
      ? "Cursor CLI"
      : agent === "gemini"
        ? "Gemini CLI"
        : (externalAgent(agent ?? "")?.name ?? "ChatGPT");
export const agentUnavailable = (snapshot: Snapshot, agent: string) =>
  (agent === "claude-personal" && !snapshot.personalClaudeAvailable) ||
  (agent !== "codex" && !(snapshot.externalAgentsAvailable && externalAgent(agent))) ||
  snapshot.agents.some((a) => a.id === agent && a.command === CLAUDE_UNAVAILABLE);
export const emptySnapshot: Snapshot = {
  autoCommitEnabled: false,
  externalAgentsAvailable: false,
  personalClaudeAvailable: false,
  materials: [],
  project: { id: "", name: "マイプロジェクト", memory: "", revision: 1 },
  projects: [],
  memoryProposals: [],
  cards: [],
  proposals: [],
  conversations: [],
  messages: [],
  discussions: [],
  questions: [],
  agents: [],
  chatSettings: { model: null, reasoningEffort: null },
  externalChatSettings: {},
  externalConnectionChecks: {},
  consents: [],
};
export const api = {
  notificationSettings: () => invoke<NotificationSettings>("notification_settings"),
  configureNotifications: (mode: NotificationMode) =>
    invoke<NotificationSettings>("configure_notifications", { mode }),
  testNotification: () =>
    invoke<NotificationPermission>("test_notification", { uiLanguage: currentLocale() }),
  subscribeNotifications: (handler: (target: NotificationTarget) => void) =>
    native
      ? listen<NotificationTarget>("notification-activated", (e) => handler(e.payload))
      : Promise.resolve(() => {}),
  planConnection: (projectId: string, action: PlanAction, accountId: string | null = null) =>
    invoke<PlanStatus>("plan_connection", { projectId, action, accountId }),
  reviewStatus: () =>
    native ? invoke<ReviewStatus | null>("get_review_status") : Promise.resolve(null),
  reviewConnection: (
    projectId: string,
    action: "connect" | "check" | "disconnect",
    code: string | null = null,
    consent = false,
  ) => invoke<ReviewStatus | null>("review_connection", { projectId, action, code, consent }),
  addMaterials: (projectId: string, kind: "file" | "folder") =>
    invoke<Snapshot>("add_reference_materials", { projectId, kind, uiLanguage: currentLocale() }),
  removeMaterial: (projectId: string, materialId: string) =>
    invoke<Snapshot>("remove_reference_material", { projectId, materialId }),
  exportDecisions: (projectId: string) =>
    invoke<ExportResult | null>("export_decisions", { projectId, uiLanguage: currentLocale() }),
  snapshot: () => (native ? invoke<Snapshot>("get_snapshot") : Promise.resolve(emptySnapshot)),
  action: (action: BoardAction, projectId: string) =>
    invoke<Snapshot>("board_action", { action, projectId }),
  switchProject: (projectId: string) => invoke<Snapshot>("switch_project", { projectId }),
  deleteProject: (projectId: string) =>
    invoke<DeleteProjectResult>("delete_project", { projectId }),
  createProject: (name: string, memory: string) =>
    invoke<Snapshot>("create_project", { name, memory }),
  send: (
    conversationId: string,
    text: string,
    references: CardReference[],
    projectId: string,
    questionAnswers?: QuestionAnswer[],
  ) =>
    invoke<string | null>("send_prompt", {
      conversationId,
      text,
      references,
      projectId,
      questionAnswers,
      uiLanguage: currentLocale(),
    }),
  setConsent: (agent: string, granted: boolean) =>
    invoke<Snapshot>("set_consent", { agent, granted }),
  connection: (projectId: string, agent: string, action: "check" | "login" | "logout") =>
    invoke<ConnectionStatus>("agent_connection", { projectId, agent, action }),
  cancel: () => invoke<void>("cancel_prompt"),
  chatOptions: (projectId: string, agent: string, model: string | null) =>
    invoke<ChatOption[]>("chat_options", { projectId, agent, model }),
  permission: (id: string, option: string | null) =>
    invoke<void>("answer_permission", { id, option }),
  subscribe: (handler: (event: AgentEvent) => void) =>
    native
      ? listen<AgentEvent>("agent-event", (e) => handler(e.payload))
      : Promise.resolve(() => {}),
};
