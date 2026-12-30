use super::*;

#[test]
fn legacy_cards_and_pending_proposals_default_to_no_questions() {
    let f = Fixture::new();
    let card = f
        .store
        .create_card("通知".into(), "".into(), "user")
        .unwrap();
    let proposal = f
        .store
        .propose(&card.id, 1, card.title.clone(), "朝".into(), "変更".into())
        .unwrap();
    let db = f.store.connect().unwrap();
    for (kind, key, mut data) in [
        ("card", &card.id, serde_json::json!(card)),
        ("proposal", &proposal.id, serde_json::json!(proposal)),
    ] {
        data.as_object_mut().unwrap().remove("questions");
        data.as_object_mut().unwrap().remove("beforeQuestions");
        put(&db, kind, key, &data).unwrap();
    }
    f.store.resolve(&proposal.id, true).unwrap();
    let saved = f.store.snapshot().unwrap().cards.remove(0);
    assert_eq!(saved.body, "朝");
    assert!(saved.questions.is_empty());
}

#[test]
fn questions_are_revisioned_card_content_and_exported_separately() {
    let f = Fixture::new();
    let store = &f.store;
    let mut card = store
        .create_with_questions(
            "通知".into(),
            "朝".into(),
            "user",
            vec!["何時".into(), "休日も送るか".into()],
            false,
        )
        .unwrap();
    assert!(
        store
            .create_with_questions(
                card.title.clone(),
                card.body.clone(),
                "codex",
                vec!["新しい問い".into()],
                false,
            )
            .is_err()
    );
    assert_eq!(store.snapshot().unwrap().cards.len(), 1);
    card.status = CardStatus::Decided;
    let mut card = store.update_card(card).unwrap();
    let proposal = store
        .propose(
            &card.id,
            card.revision,
            card.title.clone(),
            "朝9時".into(),
            "具体化".into(),
        )
        .unwrap();
    assert_eq!(proposal.questions, card.questions);
    card.questions[0].resolved = true;
    card.body = "朝8時".into();
    let mut saved = store.update_card(card).unwrap();
    assert!(store.resolve(&proposal.id, true).is_err());
    let export = crate::export::MarkdownExport::from_snapshot(store.snapshot().unwrap()).unwrap();
    let result = export.write_to(&f.dir).unwrap();
    let dir = std::path::PathBuf::from(result.path);
    let text = std::fs::read_dir(dir.join("decisions"))
        .unwrap()
        .map(|e| std::fs::read_to_string(e.unwrap().path()).unwrap())
        .collect::<String>();
    assert!(text.contains("朝8時\n\n## 未決事項（決定には含まれません）\n\n- 休日も送るか"));
    assert!(!text.contains("何時"));
    saved.questions.push(saved.questions[0].clone());
    assert!(store.update_card(saved).is_err());
}

#[test]
fn existing_topics_can_be_flagged_by_proposal_and_follow_title_edits() {
    let f = Fixture::new();
    let card = f
        .store
        .create_card("ゲスト利用を認めるか".into(), String::new(), "user")
        .unwrap();
    let p = f
        .store
        .propose_with_questions(
            &card.id,
            1,
            card.title.clone(),
            String::new(),
            "未決".into(),
            QuestionChanges {
                open_topic: true,
                add: vec![card.title.clone()],
                ..Default::default()
            },
        )
        .unwrap();
    assert!(p.before_questions.is_empty());
    assert_eq!(p.questions.len(), 1);
    assert!(f.store.snapshot().unwrap().cards[0].questions.is_empty());
    f.store.resolve(&p.id, true).unwrap();
    let mut saved = f.store.snapshot().unwrap().cards.remove(0);
    saved.title = "ゲスト利用の可否".into();
    let saved = f.store.update_card(saved).unwrap();
    assert_eq!(saved.questions[0].text, saved.title);
    assert_eq!(saved.questions[0].id, p.questions[0].id);
    let old: CardQuestion =
        serde_json::from_value(serde_json::json!({"id":"q","text":"旧データ","resolved":false}))
            .unwrap();
    assert!(!old.topic);
}

#[test]
fn identical_retry_is_idempotent_and_empty_title_rejected() {
    let f = Fixture::new();
    let a = f
        .store
        .create_card("環境".into(), "Web?".into(), "codex")
        .unwrap();
    let b = f
        .store
        .create_card("環境".into(), "Web?".into(), "codex")
        .unwrap();
    assert_eq!(a.id, b.id);
    assert!(f.store.create_card(" ".into(), "".into(), "user").is_err());
}
