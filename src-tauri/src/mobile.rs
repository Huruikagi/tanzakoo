//! Personal companion. The desktop always listens on loopback. The launcher
//! either uses Tailscale Serve or terminates TLS on a private LAN interface.
//! Never forward arbitrary Tauri commands or expose CLI settings/session IDs.
use crate::{AppState, agent, commands, model::*};
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, Request, State},
    http::{HeaderMap, Method, StatusCode, header},
    middleware::{self, Next},
    response::{Html, IntoResponse, Response},
    routing::{get, post},
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager};

#[cfg(test)]
mod tests;

#[derive(Clone)]
enum Access {
    Tailscale {
        login: String,
        origin: String,
    },
    Lan {
        authorization: String,
        cookie: String,
        dns: String,
        address: String,
    },
}

impl Access {
    fn new(login: String, host: String) -> Result<Self, &'static str> {
        if login.trim().is_empty()
            || !login.is_ascii()
            || !host.ends_with(".ts.net")
            || !host
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
        {
            return Err("Invalid Tailscale login or DNS name");
        }
        Ok(Self::Tailscale {
            login,
            origin: format!("https://{host}:8443"),
        })
    }

    fn lan(
        authorization: String,
        session: &str,
        host: String,
        address: String,
    ) -> Result<Self, &'static str> {
        let ip = address
            .parse::<std::net::Ipv4Addr>()
            .map_err(|_| "Invalid LAN IP")?;
        if !ip.is_private()
            || !host.ends_with(".local")
            || !host
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
            || !authorization.starts_with("Basic ")
            || authorization.len() < 30
            || session.len() != 64
            || !session.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Err("Invalid LAN configuration");
        }
        Ok(Self::Lan {
            authorization,
            cookie: format!("__Host-tanzakoo={session}"),
            dns: format!("{host}:8443"),
            address: format!("{ip}:8443"),
        })
    }

    fn authenticated(&self, headers: &HeaderMap) -> bool {
        let (name, expected) = match self {
            Self::Tailscale { login, .. } => ("tailscale-user-login", login),
            Self::Lan {
                authorization,
                cookie,
                ..
            } => {
                if headers
                    .get_all(header::COOKIE)
                    .iter()
                    .filter_map(|h| h.to_str().ok())
                    .flat_map(|h| h.split(';'))
                    .any(|pair| pair.trim() == cookie)
                {
                    return true;
                }
                ("authorization", authorization)
            }
        };
        let mut fields = headers.get_all(name).iter();
        fields.next().is_some_and(|v| v == expected) && fields.next().is_none()
    }

    fn allows(&self, headers: &HeaderMap, method: &Method) -> bool {
        let matches = |name: &str, value: &str| {
            let mut fields = headers.get_all(name).iter();
            fields.next().is_some_and(|v| v == value) && fields.next().is_none()
        };
        let origin = match self {
            Self::Tailscale { origin, .. } => origin.as_str(),
            Self::Lan { dns, address, .. } => {
                let Some(host) = [dns, address]
                    .into_iter()
                    .find(|host| matches("host", host))
                else {
                    return false;
                };
                &format!("https://{host}")
            }
        };
        self.authenticated(headers)
            && (method == Method::GET
                || (method == Method::POST
                    && matches("origin", origin)
                    && matches("x-tanzakoo", "mobile")))
    }
}

async fn authorize(State(access): State<Access>, request: Request, next: Next) -> Response {
    let mut response = if access.allows(request.headers(), request.method()) {
        // WebKit cannot always replay a POST body after a Basic challenge.
        // Issue a per-launch, host-only session on the authenticated page load.
        let page = request.method() == Method::GET && request.uri().path() == "/";
        let mut result = next.run(request).await;
        if page && let Access::Lan { cookie, .. } = &access {
            result.headers_mut().insert(
                header::SET_COOKIE,
                format!("{cookie}; Path=/; HttpOnly; Secure; SameSite=Strict")
                    .parse()
                    .unwrap(),
            );
        }
        result
    } else if matches!(access, Access::Lan { .. }) && !access.authenticated(request.headers()) {
        (
            StatusCode::UNAUTHORIZED,
            [(
                header::WWW_AUTHENTICATE,
                "Basic realm=\"Tanzakoo Personal\"",
            )],
        )
            .into_response()
    } else {
        (
            StatusCode::FORBIDDEN,
            "ログインと接続先を確認してください。",
        )
            .into_response()
    };
    let h = response.headers_mut();
    h.insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
    h.insert(header::X_CONTENT_TYPE_OPTIONS, "nosniff".parse().unwrap());
    h.insert(header::REFERRER_POLICY, "no-referrer".parse().unwrap());
    h.insert(header::CONTENT_SECURITY_POLICY,
        "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'".parse().unwrap());
    response
}

#[derive(Clone)]
struct Companion {
    app: AppHandle,
    live: Arc<Mutex<Option<Live>>>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Live {
    conversation_id: String,
    text: String,
}

pub(crate) fn start(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let access = match (
        std::env::var("TANZAKOO_MOBILE_LOGIN").ok(),
        std::env::var("TANZAKOO_LAN_IP").ok(),
    ) {
        (None, None) => return Ok(()),
        (Some(login), None) => Access::new(login, std::env::var("TANZAKOO_MOBILE_HOST")?)?,
        (None, Some(ip)) => {
            let mut auth = String::new();
            std::io::stdin().read_line(&mut auth)?;
            let mut session = String::new();
            std::io::stdin().read_line(&mut session)?;
            Access::lan(
                auth.trim_end().into(),
                session.trim_end(),
                std::env::var("TANZAKOO_MOBILE_HOST")?,
                ip,
            )?
        }
        _ => return Err("Choose a single mobile connection mode".into()),
    };
    let asset = |path: &str| -> Result<_, String> {
        app.asset_resolver()
            .get(path.into())
            .map(|a| a.bytes)
            .ok_or_else(|| format!("Missing {path}. Run pnpm build:mobile first."))
    };
    let js = asset("mobile/app.js")?;
    let css = asset("mobile/app.css")?;
    let router = Router::new()
        .route(
            "/",
            get(async || Html(include_str!("../../src/mobile/index.html"))),
        )
        .route(
            "/icon.png",
            get(async || {
                (
                    [(header::CONTENT_TYPE, "image/png")],
                    include_bytes!("../icons/128x128.png").as_slice(),
                )
            }),
        )
        .route(
            "/app.js",
            get(async move || ([(header::CONTENT_TYPE, "text/javascript")], js)),
        )
        .route(
            "/app.css",
            get(async move || ([(header::CONTENT_TYPE, "text/css")], css)),
        )
        .route("/api", post(api))
        .layer(DefaultBodyLimit::max(512 * 1024))
        .layer(middleware::from_fn_with_state(access, authorize))
        .with_state(Companion {
            app: app.clone(),
            live: Default::default(),
        });
    let listener = std::net::TcpListener::bind(("127.0.0.1", 0))?;
    listener.set_nonblocking(true)?;
    // Report the OS-assigned port to the launcher only after this instance owns it.
    println!("TANZAKOO_MOBILE_PORT={}", listener.local_addr()?.port());
    tauri::async_runtime::spawn(async move {
        let listener = tokio::net::TcpListener::from_std(listener).expect("mobile listener");
        if let Err(error) = axum::serve(listener, router).await {
            tracing::error!("Mobile server stopped: {error}");
        }
    });
    Ok(())
}

#[derive(Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
enum Operation {
    Snapshot,
    Progress,
    Switch {
        project_id: String,
    },
    Board {
        project_id: String,
        action: BoardAction,
    },
    Send {
        project_id: String,
        conversation_id: String,
        agent: String,
        text: String,
        references: Vec<CardReference>,
        question_answers: Option<Vec<QuestionAnswer>>,
        ui_language: Option<crate::language::Language>,
    },
}

fn permitted(action: &BoardAction) -> bool {
    match action {
        BoardAction::CreateCard { .. }
        | BoardAction::ResolveProposal { .. }
        | BoardAction::ResolveMemoryProposal { .. } => true,
        BoardAction::UpdateCard { card } => !card.deleted,
        BoardAction::NewConversation { agent } => supported(agent),
        _ => false,
    }
}

fn supported(agent: &str) -> bool {
    matches!(agent, "codex" | "claude-personal")
}

fn view(s: Snapshot) -> Value {
    let conversations: Vec<_> = s
        .conversations
        .iter()
        .map(|c| json!({"id": c.id, "title": c.title, "agent": c.agent}))
        .collect();
    json!({
        "project": s.project, "projects": s.projects, "conversations": conversations,
        "messages": s.messages, "cards": s.cards.iter().filter(|c| !c.deleted).collect::<Vec<_>>(),
        "proposals": s.proposals.iter().filter(|p| p.state == "pending").collect::<Vec<_>>(),
        "memoryProposals": s.memory_proposals.iter().filter(|p| p.state == "pending").collect::<Vec<_>>(),
        "questions": s.questions, "consents": s.consents,
    })
}

async fn api(State(server): State<Companion>, Json(op): Json<Operation>) -> Response {
    match server.handle(op).await {
        Ok(data) => Json(data).into_response(),
        Err(message) => (StatusCode::BAD_REQUEST, Json(json!({"error":message}))).into_response(),
    }
}

fn changed(app: &AppHandle) {
    let _ = app.emit(
        "agent-event",
        agent::AgentEvent {
            conversation_id: String::new(),
            kind: "mobile-change".into(),
            text: String::new(),
            detail: None,
        },
    );
}

impl Companion {
    async fn handle(&self, op: Operation) -> Result<Value, String> {
        let state = self.app.state::<AppState>();
        let snapshot = match op {
            Operation::Snapshot => commands::projects::get_snapshot(state).await?,
            Operation::Progress => {
                return Ok(json!({
                    "live": *self.live.lock().unwrap(),
                    "busy": state.runtime.ensure_idle().is_err(),
                }));
            }
            Operation::Switch { project_id } => {
                let s = commands::projects::switch_project(project_id, state).await?;
                changed(&self.app);
                s
            }
            Operation::Board { project_id, action } if permitted(&action) => {
                let s = commands::board::board_action(project_id, action, state).await?;
                changed(&self.app);
                s
            }
            Operation::Send {
                project_id,
                conversation_id,
                agent,
                text,
                references,
                question_answers,
                ui_language,
            } if supported(&agent) => {
                let prompt = commands::agent::Prompt {
                    project_id,
                    conversation_id,
                    text,
                    references,
                    question_answers,
                    ui_language,
                };
                let server = self.clone();
                tokio::task::spawn_blocking(move || server.send(prompt, &agent))
                    .await
                    .map_err(|e| e.to_string())??;
                return Ok(Value::Null);
            }
            _ => return Err("この操作はPCで行ってください。".into()),
        };
        Ok(view(snapshot))
    }

    fn send(&self, prompt: commands::agent::Prompt, agent: &str) -> Result<(), String> {
        let state = self.app.state::<AppState>();
        let runtime = state.runtime.clone();
        let live = self.live.clone();
        let emit: agent::Emit = Arc::new(move |event| {
            if event.kind == "delta" {
                if let Some(current) = live.lock().unwrap().as_mut() {
                    current.text.push_str(&event.text);
                }
            } else if event.kind == "permission"
                && let Some(id) = event.detail.as_ref().and_then(|d| d["id"].as_str())
            {
                // No unattended tool permission prompts or remote permission grants.
                let _ = runtime.answer(id.to_owned(), None);
            }
        });
        let mut slot = self.live.lock().unwrap();
        if slot.is_some() {
            return Err("応答中です。".into());
        }
        let conversation_id = prompt.conversation_id.clone();
        let turn =
            commands::agent::start_prompt(&state, self.app.clone(), prompt, emit, Some(agent))?;
        *slot = Some(Live {
            conversation_id,
            text: String::new(),
        });
        drop(slot);
        let server = self.clone();
        tauri::async_runtime::spawn(async move {
            // Errors after acceptance are written to the conversation by start_prompt.
            let _ = turn.await;
            *server.live.lock().unwrap() = None;
            changed(&server.app);
        });
        changed(&self.app);
        Ok(())
    }
}
