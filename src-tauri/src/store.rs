use crate::model::*;
mod cards;
mod connections;
mod conversations;
mod discussion;
mod materials;
mod project;
mod proposals;
mod questions;
#[cfg(test)]
mod tests;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Serialize, de::DeserializeOwned};
use std::{
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    #[error("保存先にアクセスできません: {0}")]
    Io(#[from] std::io::Error),
    #[error("保存に失敗しました: {0}")]
    Sql(#[from] rusqlite::Error),
    #[error("データを読み取れません: {0}")]
    Json(#[from] serde_json::Error),
    #[error("{0}")]
    Invalid(String),
}
impl StoreError {
    /// Encode only app-owned storage failures. Domain validation keeps its
    /// existing message until each caller has a stable diagnostic code.
    pub fn system_message(&self) -> String {
        use crate::system_message::{Code, detail};
        match self {
            Self::Io(error) => detail(Code::StorageAccess, &error.to_string(), &self.to_string()),
            Self::Sql(error) => detail(Code::StorageWrite, &error.to_string(), &self.to_string()),
            Self::Json(error) => detail(Code::StorageRead, &error.to_string(), &self.to_string()),
            Self::Invalid(message) => message.clone(),
        }
    }
}
pub type Result<T> = std::result::Result<T, StoreError>;

#[cfg(test)]
mod system_message_tests {
    use super::*;

    #[test]
    fn native_storage_failure_has_a_stable_code_and_unmodified_detail() {
        let error = StoreError::Io(std::io::Error::new(
            std::io::ErrorKind::PermissionDenied,
            "file 日本語",
        ));
        let wire = error.system_message();
        let payload: serde_json::Value =
            serde_json::from_str(wire.strip_prefix("@tanzakoo/system:").unwrap()).unwrap();
        assert_eq!(payload["code"], "storage_access");
        assert_eq!(payload["args"]["detail"], "file 日本語");
        assert_eq!(payload["fallback"], error.to_string());
    }
}

#[derive(Clone)]
pub struct Store {
    path: PathBuf,
    proposal_message_id: Option<String>,
}

fn now() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs_f64()
        * 1000.0
}
fn invalid(message: &str) -> StoreError {
    StoreError::Invalid(message.into())
}
fn check_text(title: &str, body: &str) -> Result<()> {
    if title.trim().is_empty() || title.chars().count() > 200 || body.len() > 100_000 {
        return Err(invalid(
            "タイトルは1〜200文字、本文は100KB以内にしてください。",
        ));
    }
    Ok(())
}
fn get<T: DeserializeOwned>(db: &Connection, kind: &str, id: &str) -> Result<T> {
    let value: String = db
        .query_row(
            "SELECT data FROM records WHERE kind=?1 AND id=?2",
            params![kind, id],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| invalid("対象が見つかりません。再読み込みしてください。"))?;
    Ok(serde_json::from_str(&value)?)
}
fn put<T: Serialize>(db: &Connection, kind: &str, id: &str, value: &T) -> Result<()> {
    db.execute("INSERT INTO records(kind,id,data) VALUES (?1,?2,?3) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data", params![kind,id,serde_json::to_string(value)?])?;
    Ok(())
}
fn list<T: DeserializeOwned>(db: &Connection, kind: &str) -> Result<Vec<T>> {
    let mut statement = db.prepare("SELECT data FROM records WHERE kind=?1 ORDER BY rowid")?;
    let rows = statement.query_map([kind], |r| r.get::<_, String>(0))?;
    rows.map(|row| Ok(serde_json::from_str(&row?)?)).collect()
}
fn keyed<T: DeserializeOwned>(db: &Connection, kind: &str) -> Result<Vec<(String, T)>> {
    let mut statement = db.prepare("SELECT id,data FROM records WHERE kind=?1 ORDER BY rowid")?;
    let rows = statement.query_map([kind], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
    })?;
    rows.map(|row| {
        let (id, data) = row?;
        Ok((id, serde_json::from_str(&data)?))
    })
    .collect()
}
fn id(db: &Connection) -> Result<String> {
    Ok(db.query_row("SELECT lower(hex(randomblob(16)))", [], |r| r.get(0))?)
}

impl Store {
    /// Bound by the host when starting the MCP server, never by tool arguments.
    pub fn for_proposals_from(mut self, message_id: Option<String>) -> Self {
        self.proposal_message_id = message_id;
        self
    }

    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        let store = Self {
            path: path.as_ref().to_owned(),
            proposal_message_id: None,
        };
        let db = store.connect()?;
        db.execute_batch("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS records(kind TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(kind,id)); PRAGMA user_version=1;")?;
        let project = Project {
            id: id(&db)?,
            name: "マイプロジェクト".into(),
            memory: String::new(),
            revision: 1,
        };
        db.execute(
            "INSERT OR IGNORE INTO records(kind,id,data) VALUES ('project','current',?1)",
            [serde_json::to_string(&project)?],
        )?;
        Ok(store)
    }
    pub fn path(&self) -> &Path {
        &self.path
    }
    fn connect(&self) -> Result<Connection> {
        let db = Connection::open(&self.path)?;
        db.busy_timeout(Duration::from_secs(5))?;
        Ok(db)
    }
    pub fn snapshot(&self) -> Result<Snapshot> {
        let mut db = self.connect()?;
        let tx = db.transaction()?;
        let mut chat_settings: std::collections::BTreeMap<String, ChatSettings> =
            keyed(&tx, "chatSettings")?.into_iter().collect();
        let snapshot = Snapshot {
            auto_commit_enabled: proposals::auto_commit_enabled(&tx)?,
            external_agents_available: crate::external_agents::available(),
            personal_claude_available: crate::external_agents::personal_available(),
            project: get(&tx, "project", "current")?,
            materials: list(&tx, "material")?,
            projects: vec![],
            memory_proposals: list(&tx, "memoryProposal")?,
            cards: list(&tx, "card")?,
            proposals: list(&tx, "proposal")?,
            conversations: list(&tx, "conversation")?,
            messages: list(&tx, "message")?,
            discussions: list(&tx, "discussion")?,
            questions: list(&tx, "question")?,
            agents: list(&tx, "agent")?,
            chat_settings: chat_settings.remove("codex").unwrap_or_default(),
            external_chat_settings: chat_settings
                .into_iter()
                .filter(|(id, _)| crate::external_agents::is_external(id))
                .collect(),
            external_connection_checks: self.external_connection_checks(&tx)?,
            consents: vec![],
        };
        tx.commit()?;
        Ok(snapshot)
    }
    pub fn set_agent(&self, config: AgentConfig) -> Result<()> {
        if !["codex", "claude"].contains(&config.id.as_str())
            && !crate::external_agents::is_external(&config.id)
            || config.command.trim().is_empty()
        {
            return Err(invalid("起動設定が不正です。"));
        }
        let mut db = self.connect()?;
        let tx = db.transaction()?;
        if crate::external_agents::is_external(&config.id) {
            crate::external_agents::validate(&config).map_err(|e| invalid(&e))?;
            let previous = list::<AgentConfig>(&tx, "agent")?
                .into_iter()
                .find(|a| a.id == config.id);
            if previous
                .as_ref()
                .is_none_or(|a| a.command != config.command || a.args != config.args)
            {
                for mut conversation in list::<Conversation>(&tx, "conversation")? {
                    if conversation.agent == config.id {
                        conversation.session_id = None;
                        put(&tx, "conversation", &conversation.id, &conversation)?;
                    }
                }
                // Another CLI may name its models differently.
                tx.execute(
                    "DELETE FROM records WHERE kind='chatSettings' AND id=?1",
                    [&config.id],
                )?;
                tx.execute(
                    "DELETE FROM records WHERE kind='connectionCheck' AND id=?1",
                    [&config.id],
                )?;
            }
        }
        put(&tx, "agent", &config.id, &config)?;
        tx.commit()?;
        Ok(())
    }
    pub fn set_chat_settings(&self, agent: &str, settings: ChatSettings) -> Result<()> {
        if agent != "codex" && !crate::external_agents::is_external(agent) {
            return Err(invalid("接続先が不正です。"));
        }
        if [&settings.model, &settings.reasoning_effort]
            .into_iter()
            .flatten()
            .any(|value| value.trim().is_empty() || value.len() > 200)
        {
            return Err(invalid(
                "モデルと推論強度は1〜200バイトで指定してください。",
            ));
        }
        put(&self.connect()?, "chatSettings", agent, &settings)
    }
}
