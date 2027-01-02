use super::*;

// Keep the original "cards" key so existing projects retain their switch setting.
pub(super) fn auto_commit_enabled(db: &Connection) -> Result<bool> {
    Ok(db.query_row(
        "SELECT EXISTS(SELECT 1 FROM records WHERE kind='autoCommit' AND id='cards' AND data='true')",
        [],
        |row| row.get(0),
    )?)
}

impl Store {
    pub fn configure_auto_commit(&self, enabled: bool) -> Result<()> {
        put(&self.connect()?, "autoCommit", "cards", &enabled)
    }

    pub fn propose(
        &self,
        card_id: &str,
        revision: u32,
        title: String,
        body: String,
        reason: String,
    ) -> Result<Proposal> {
        self.propose_with_questions(
            card_id,
            revision,
            title,
            body,
            reason,
            QuestionChanges::default(),
        )
    }
    pub fn propose_with_questions(
        &self,
        card_id: &str,
        revision: u32,
        title: String,
        body: String,
        reason: String,
        changes: QuestionChanges,
    ) -> Result<Proposal> {
        check_text(&title, &body)?;
        if reason.trim().is_empty() || reason.len() > 10_000 {
            return Err(invalid("変更理由を1〜10000バイトで指定してください。"));
        }
        let mut db = self.connect()?;
        let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let card: Card = get(&tx, "card", card_id)?;
        if card.deleted || card.revision != revision {
            return Err(invalid(
                "対象カードが削除または更新されています。ボードを読み直してください。",
            ));
        }
        if !changes.resolve.is_empty() && body.trim().is_empty() {
            return Err(invalid("未決事項の結論を本文に含めてください。"));
        }
        let questions = cards::changed_questions(&tx, &title, card.questions.clone(), changes)?;
        let proposals: Vec<Proposal> = list(&tx, "proposal")?;
        if let Some(p) = proposals.iter().find(|p| {
            p.state == "pending"
                && p.card_id == card_id
                && p.base_revision == revision
                && p.title == title
                && p.body == body
                // Newly added questions get fresh IDs on tool retries.
                && p.questions.iter().map(|q| (&q.text, q.resolved, q.topic))
                    .eq(questions.iter().map(|q| (&q.text, q.resolved, q.topic)))
                && p.reason == reason
        }) {
            return Ok(p.clone());
        }
        for mut previous in proposals
            .into_iter()
            .filter(|p| p.state == "pending" && p.card_id == card_id)
        {
            previous.state = "superseded".into();
            put(&tx, "proposal", &previous.id, &previous)?;
        }
        let p = Proposal {
            id: id(&tx)?,
            message_id: self.proposal_message_id.clone(),
            card_id: card_id.into(),
            base_revision: revision,
            before_title: card.title,
            before_body: card.body,
            before_questions: card.questions,
            questions,
            title,
            body,
            reason,
            state: "pending".into(),
            created_at: now(),
        };
        put(&tx, "proposal", &p.id, &p)?;
        tx.commit()?;
        Ok(p)
    }
    pub fn resolve(&self, id: &str, apply: bool) -> Result<()> {
        let mut db = self.connect()?;
        let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        resolve_proposal(&tx, id, apply, None)?;
        tx.commit()?;
        Ok(())
    }
    /// Apply exactly the proposals the user saw, atomically. A replaced or stale proposal
    /// rolls back the entire batch, including cards processed earlier in the request.
    pub fn apply_proposals(&self, ids: &[String]) -> Result<()> {
        self.apply_batch(ids, None, None)
    }

    pub fn auto_commit_proposals(
        &self,
        message_id: &str,
        ids: &[String],
        memory_id: Option<&str>,
    ) -> Result<()> {
        self.apply_batch(ids, Some(message_id), memory_id)
    }

    fn apply_batch(
        &self,
        ids: &[String],
        auto_turn: Option<&str>,
        memory_id: Option<&str>,
    ) -> Result<()> {
        if ids.is_empty() && memory_id.is_none() {
            return Err(invalid("承認する提案を指定してください。"));
        }
        let mut db = self.connect()?;
        let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        if auto_turn.is_some() && !auto_commit_enabled(&tx)? {
            return Err(invalid("オートコミットはオフです。"));
        }
        for id in ids {
            resolve_proposal(&tx, id, true, auto_turn)?;
        }
        if let Some(id) = memory_id {
            project::resolve_memory_proposal(&tx, id, true, auto_turn)?;
        }
        tx.commit()?;
        Ok(())
    }
}

fn resolve_proposal(
    tx: &rusqlite::Transaction<'_>,
    id: &str,
    apply: bool,
    auto_turn: Option<&str>,
) -> Result<()> {
    let mut p: Proposal = get(tx, "proposal", id)?;
    if auto_turn.is_some() && p.message_id.as_deref() != auto_turn {
        return Err(invalid("この応答で作成された提案ではありません。"));
    }
    if p.state == "superseded" {
        return Err(invalid(
            "この提案は新しい提案に置き換わっています。最新の提案を確認してください。",
        ));
    }
    if p.state != "pending" {
        return Err(invalid("この提案は処理済みです。"));
    }
    if apply {
        let mut card: Card = get(tx, "card", &p.card_id)?;
        if card.deleted || card.revision != p.base_revision {
            return Err(invalid(
                "提案後にカードが変わっています。再提案を依頼してください。",
            ));
        }
        card.title = p.title.clone();
        card.body = p.body.clone();
        card.questions = p.questions.clone();
        card.revision += 1;
        card.updated_at = now();
        put(tx, "card", &card.id, &card)?;
    }
    p.state = if auto_turn.is_some() {
        "autoApplied"
    } else if apply {
        "applied"
    } else {
        "rejected"
    }
    .into();
    put(tx, "proposal", id, &p)?;
    Ok(())
}
