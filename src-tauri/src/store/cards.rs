use super::*;

fn prepare_questions(title: &str, questions: &mut [CardQuestion]) -> Result<()> {
    let mut has_topic = false;
    for q in questions.iter_mut().filter(|q| q.topic && !q.resolved) {
        if has_topic {
            return Err(invalid("カードの主題は未決事項に一度だけ登録できます。"));
        }
        has_topic = true;
        q.text = title.trim().into();
    }
    let mut ids = std::collections::HashSet::new();
    let mut open = std::collections::HashSet::new();
    if questions.len() > 500
        || questions.iter().any(|q| {
            q.id.trim().is_empty()
                || q.id.len() > 64
                || !ids.insert(&q.id)
                || q.text.trim().is_empty()
                || q.text.chars().count() > 500
                || (!q.resolved && !open.insert(q.text.trim()))
        })
    {
        return Err(invalid(
            "未決事項は各1〜500文字、解決済みを含めて500件までです。重複や空欄を確認してください。",
        ));
    }
    Ok(())
}

pub(super) fn changed_questions(
    db: &Connection,
    title: &str,
    mut questions: Vec<CardQuestion>,
    changes: QuestionChanges,
) -> Result<Vec<CardQuestion>> {
    for key in changes.resolve {
        let q = questions
            .iter_mut()
            .find(|q| q.id == key && !q.resolved)
            .ok_or_else(|| invalid("未決事項のIDを確認してください。"))?;
        q.resolved = true;
    }
    if changes.open_topic && !questions.iter().any(|q| q.topic && !q.resolved) {
        if let Some(q) = questions
            .iter_mut()
            .find(|q| !q.resolved && q.text.trim() == title.trim())
        {
            q.topic = true;
        } else {
            questions.insert(
                0,
                CardQuestion {
                    id: id(db)?,
                    topic: true,
                    text: title.trim().into(),
                    resolved: false,
                },
            );
        }
    }
    if questions.len() + changes.add.len() > 500 {
        return Err(invalid("解決済みを含めて500件までです。"));
    }
    for text in changes.add {
        if text.trim() == title.trim() && questions.iter().any(|q| q.topic && !q.resolved) {
            continue;
        }
        questions.push(CardQuestion {
            id: id(db)?,
            text: text.trim().into(),
            topic: false,
            resolved: false,
        });
    }
    prepare_questions(title, &mut questions)?;
    Ok(questions)
}

impl Store {
    pub fn create_card(&self, title: String, body: String, source: &str) -> Result<Card> {
        self.create_with_questions(title, body, source, vec![], false)
    }
    pub fn create_with_questions(
        &self,
        title: String,
        body: String,
        source: &str,
        add: Vec<String>,
        topic_open: bool,
    ) -> Result<Card> {
        check_text(&title, &body)?;
        let mut db = self.connect()?;
        let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let questions = changed_questions(
            &tx,
            &title,
            vec![],
            QuestionChanges {
                open_topic: topic_open,
                add,
                ..Default::default()
            },
        )?;
        let cards: Vec<Card> = list(&tx, "card")?;
        // Repeated tool retries must not fill the idea pile with identical cards.
        if let Some(card) = cards
            .iter()
            .find(|c| !c.deleted && c.title == title.trim() && c.body == body)
        {
            if questions.iter().any(|q| {
                !card
                    .questions
                    .iter()
                    .any(|existing| existing.text == q.text && existing.topic == q.topic)
            }) {
                return Err(invalid(
                    "同じカードがあります。未決事項の追加は既存カードへの変更として提案してください。",
                ));
            }
            return Ok(card.clone());
        }
        let card = Card {
            id: id(&tx)?,
            title: title.trim().into(),
            body,
            questions,
            status: CardStatus::Idea,
            revision: 1,
            position: cards.iter().map(|c| c.position).fold(0.0, f64::max) + 1.0,
            source: source.into(),
            deleted: false,
            created_at: now(),
            updated_at: now(),
        };
        put(&tx, "card", &card.id, &card)?;
        tx.commit()?;
        Ok(card)
    }
    pub fn update_card(&self, change: Card) -> Result<Card> {
        let Card {
            id,
            revision,
            title,
            body,
            mut questions,
            status,
            position,
            deleted,
            ..
        } = change;
        check_text(&title, &body)?;
        prepare_questions(&title, &mut questions)?;
        if !position.is_finite() {
            return Err(invalid("並び順が不正です。"));
        }
        let mut db = self.connect()?;
        let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let mut card: Card = get(&tx, "card", &id)?;
        if card.revision != revision {
            return Err(invalid(
                "カードが更新されています。最新の内容を確認してください。",
            ));
        }
        discussion::on_manual_change(&tx, &card, &status, deleted)?;
        card.title = title.trim().into();
        card.body = body;
        card.questions = questions;
        card.status = status;
        card.position = position;
        card.deleted = deleted;
        card.revision += 1;
        card.updated_at = now();
        put(&tx, "card", &id, &card)?;
        tx.commit()?;
        Ok(card)
    }
}
