use super::*;

#[test]
fn lan_credentials_are_scoped_to_the_configured_local_origin() {
    let auth = "Basic aToxMjM0NTY3ODlhYmNkZWYw";
    let session = "a".repeat(64);
    let make = |ip: &str| Access::lan(auth.into(), &session, "desk.local".into(), ip.into());
    assert!(make("0.0.0.0").is_err());
    assert!(make("8.8.8.8").is_err());
    let access = make("192.168.3.46").unwrap();
    let mut headers = HeaderMap::new();
    headers.insert("host", "desk.local:8443".parse().unwrap());
    headers.insert("tailscale-user-login", "me@example.com".parse().unwrap());
    assert!(!access.allows(&headers, &Method::GET));
    headers.insert("authorization", auth.parse().unwrap());
    assert!(access.allows(&headers, &Method::GET));
    headers.insert("x-tanzakoo", "mobile".parse().unwrap());
    headers.insert("origin", "https://desk.local:8443".parse().unwrap());
    assert!(access.allows(&headers, &Method::POST));
    headers.remove("authorization");
    headers.insert("cookie", "__Host-tanzakoo=old".parse().unwrap());
    assert!(!access.allows(&headers, &Method::POST));
    headers.insert(
        "cookie",
        format!("a=b; __Host-tanzakoo={session}").parse().unwrap(),
    );
    assert!(access.allows(&headers, &Method::POST));
    headers.insert("host", "192.168.3.46:8443".parse().unwrap());
    assert!(!access.allows(&headers, &Method::POST));
    headers.insert("origin", "https://192.168.3.46:8443".parse().unwrap());
    assert!(access.allows(&headers, &Method::POST));
    headers.insert("host", "other.local:8443".parse().unwrap());
    assert!(!access.allows(&headers, &Method::GET));
}

#[test]
fn requires_an_unambiguous_owner_and_same_origin_post() {
    let access = Access::new("me@example.com".into(), "desktop.home.ts.net".into()).unwrap();
    let mut headers = HeaderMap::new();
    assert!(!access.allows(&headers, &Method::GET));
    headers.insert("tailscale-user-login", "other@example.com".parse().unwrap());
    assert!(!access.allows(&headers, &Method::GET));
    headers.insert("tailscale-user-login", "me@example.com".parse().unwrap());
    assert!(access.allows(&headers, &Method::GET));
    headers.insert(
        "origin",
        "https://desktop.home.ts.net:8443".parse().unwrap(),
    );
    assert!(!access.allows(&headers, &Method::POST));
    headers.insert("x-tanzakoo", "mobile".parse().unwrap());
    assert!(access.allows(&headers, &Method::POST));
    assert!(!access.allows(&headers, &Method::OPTIONS));
    headers.insert("origin", "https://desktop.home.ts.net".parse().unwrap());
    assert!(!access.allows(&headers, &Method::POST));
    headers.append("tailscale-user-login", "other@example.com".parse().unwrap());
    assert!(!access.allows(&headers, &Method::GET));
    assert!(Access::new("".into(), "desktop.home.ts.net".into()).is_err());
    assert!(Access::new("me".into(), "example.org".into()).is_err());
}

#[test]
fn does_not_offer_desktop_management_or_unapproved_agents() {
    for op in [
        "deleteProject",
        "configureAgent",
        "setConsent",
        "answerPermission",
        "planConnection",
    ] {
        assert!(serde_json::from_value::<Operation>(json!({"type":op})).is_err());
    }
    assert!(!permitted(&BoardAction::ConfigureAgent {
        config: agent::default_config("codex")
    }));
    assert!(!permitted(&BoardAction::ConfigureAutoCommit {
        enabled: true
    }));
    assert!(!permitted(&BoardAction::AutoCommitProposals {
        message_id: "turn".into(),
        ids: vec!["proposal".into()],
        memory_id: Some("memory".into())
    }));
    assert!(!permitted(&BoardAction::UpdateProject {
        name: "x".into(),
        memory: "".into(),
        revision: 1
    }));
    for agent in ["claude-api", "claude", "copilot", "unknown"] {
        assert!(!supported(agent));
        assert!(!permitted(&BoardAction::NewConversation {
            agent: agent.into()
        }));
    }
    for agent in ["claude-personal", "codex"] {
        assert!(supported(agent));
        assert!(permitted(&BoardAction::NewConversation {
            agent: agent.into()
        }));
    }
}

#[test]
fn mobile_view_excludes_local_configuration_and_session_details() {
    let root = std::env::temp_dir().join(format!(
        "tanzakoo-mobile-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    let projects = crate::projects::Projects::open(root).unwrap();
    let store = projects.active_store().unwrap();
    let c = store.create_conversation("codex").unwrap();
    store.save_session(&c.id, "private-session".into()).unwrap();
    let mut s = store.snapshot().unwrap();
    s.agents.push(AgentConfig {
        id: "codex".into(),
        command: "private-command".into(),
        args: vec![],
    });
    s.materials.push(ReferenceMaterial {
        id: "material".into(),
        path: "private-path".into(),
        kind: MaterialKind::File,
    });
    let data = view(s);
    assert_eq!(data["conversations"][0]["id"], c.id);
    assert!(!data.to_string().contains("private-"));
    assert!(data.get("materials").is_none() && data.get("agents").is_none());
}
