use rmcp::schemars;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct DeleteProjectResult {
    pub snapshot: Snapshot,
    pub warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub enum CardStatus {
    Idea,
    Explore,
    Discuss,
    Decided,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct Card {
    pub id: String,
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub questions: Vec<CardQuestion>,
    pub status: CardStatus,
    pub revision: u32,
    pub position: f64,
    pub source: String,
    pub deleted: bool,
    pub created_at: f64,
    pub updated_at: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct Proposal {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub message_id: Option<String>,
    pub card_id: String,
    pub base_revision: u32,
    pub before_title: String,
    pub before_body: String,
    #[serde(default)]
    pub before_questions: Vec<CardQuestion>,
    #[serde(default)]
    pub questions: Vec<CardQuestion>,
    pub title: String,
    pub body: String,
    pub reason: String,
    pub state: String,
    pub created_at: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[ts(export, export_to = "../../src/bindings/")]
pub struct CardQuestion {
    // The open question follows the card title until it is resolved.
    #[serde(default)]
    pub topic: bool,
    pub id: String,
    pub text: String,
    pub resolved: bool,
}

#[derive(Debug, Default, Deserialize, schemars::JsonSchema)]
pub struct QuestionChanges {
    /// Mark the card's central decision itself open. Resolve it via its saved question ID.
    #[serde(default)]
    pub open_topic: bool,
    /// New open questions, as plain text.
    #[serde(default)]
    pub add: Vec<String>,
    /// IDs of saved open questions whose conclusions are included in the new body.
    #[serde(default)]
    pub resolve: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct CardReference {
    pub card_id: String,
    pub title: String,
    pub revision: u32,
    pub quote: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct Conversation {
    pub id: String,
    pub title: String,
    pub agent: String,
    pub session_id: Option<String>,
    pub created_at: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct Message {
    pub id: String,
    pub conversation_id: String,
    pub role: String,
    pub text: String,
    pub references: Vec<CardReference>,
    pub created_at: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq, schemars::JsonSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct QuestionOption {
    pub label: String,
    pub description: String,
}

#[derive(Debug, Clone, Deserialize, schemars::JsonSchema)]
pub struct QuestionInput {
    pub question: String,
    pub options: Vec<QuestionOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub enum QuestionState {
    Pending,
    Answered,
    Dismissed,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct ChoiceQuestion {
    pub id: String,
    pub conversation_id: String,
    pub message_id: String,
    pub question: String,
    pub options: Vec<QuestionOption>,
    pub state: QuestionState,
    pub selected_option: Option<u32>,
    #[serde(default)]
    pub answer_text: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct QuestionAnswer {
    pub question_id: String,
    pub option_index: Option<u32>,
    pub text: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub enum DiscussionState {
    Suggested,
    Moved,
    Undone,
    Dismissed,
    Superseded,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct Discussion {
    pub id: String,
    pub conversation_id: String,
    pub message_id: String,
    pub card_id: String,
    pub title: String,
    pub reason: String,
    pub previous_status: CardStatus,
    pub previous_position: f64,
    pub card_revision: u32,
    pub state: DiscussionState,
    pub automatic: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct AgentConfig {
    pub id: String,
    pub command: String,
    pub args: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct ChatSettings {
    pub model: Option<String>,
    pub reasoning_effort: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct ChatOptionValue {
    pub value: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct ChatOption {
    pub id: String,
    pub current_value: String,
    pub options: Vec<ChatOptionValue>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct ConnectionStatus {
    pub state: String,
    pub message: String,
    pub can_login: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct ExternalConnectionCheck {
    pub config: AgentConfig,
    pub status: ConnectionStatus,
    pub checked_at: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct Project {
    pub id: String,
    pub name: String,
    pub memory: String,
    pub revision: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct ProjectSummary {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct MemoryProposal {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub message_id: Option<String>,
    pub base_revision: u32,
    pub before_memory: String,
    pub memory: String,
    pub reason: String,
    pub state: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct Snapshot {
    #[serde(default)]
    pub external_agents_available: bool,
    #[serde(default)]
    pub personal_claude_available: bool,
    pub project: Project,
    #[serde(default)]
    pub materials: Vec<ReferenceMaterial>,
    pub projects: Vec<ProjectSummary>,
    pub memory_proposals: Vec<MemoryProposal>,
    pub cards: Vec<Card>,
    pub proposals: Vec<Proposal>,
    pub conversations: Vec<Conversation>,
    pub messages: Vec<Message>,
    pub discussions: Vec<Discussion>,
    #[serde(default)]
    pub questions: Vec<ChoiceQuestion>,
    pub agents: Vec<AgentConfig>,
    pub chat_settings: ChatSettings,
    /// Model and effort chosen for each external CLI, keyed by agent id.
    #[serde(default)]
    pub external_chat_settings: std::collections::BTreeMap<String, ChatSettings>,
    #[serde(default)]
    pub external_connection_checks: std::collections::BTreeMap<String, ExternalConnectionCheck>,
    /// Agents the user has agreed to send project content to. App-wide, not per project.
    pub consents: Vec<String>,
    #[serde(default)]
    pub auto_commit_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub enum MaterialKind {
    File,
    Folder,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub struct ReferenceMaterial {
    pub id: String,
    pub path: String,
    pub kind: MaterialKind,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
#[ts(export, export_to = "../../src/bindings/")]
pub enum BoardAction {
    UpdateProject {
        name: String,
        memory: String,
        revision: u32,
    },
    ResolveMemoryProposal {
        id: String,
        apply: bool,
    },
    CreateCard {
        #[serde(default)]
        topic_open: bool,
        title: String,
        body: String,
    },
    UpdateCard {
        card: Card,
    },
    ResolveProposal {
        id: String,
        apply: bool,
    },
    ApplyProposals {
        ids: Vec<String>,
    },
    ResolveDiscussion {
        id: String,
        action: DiscussionResolution,
    },
    NewConversation {
        agent: String,
    },
    ConfigureAgent {
        config: AgentConfig,
    },
    ConfigureChat {
        /// `codex`, or an external CLI id.
        agent: String,
        settings: ChatSettings,
    },
    ConfigureAutoCommit {
        enabled: bool,
    },
    AutoCommitProposals {
        message_id: String,
        ids: Vec<String>,
        memory_id: Option<String>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/bindings/")]
pub enum DiscussionResolution {
    Accept,
    Dismiss,
    Undo,
}
