import { t } from "../lib/i18n";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Check, Folder, Layers, MessageCircle, RefreshCw, X } from "lucide-react";
import { useCompanion, type Controls } from "./use-companion";
import { Cards } from "./Cards";
import type { CardReference } from "../bindings/CardReference";
import { Chat } from "./Chat";
import "./style.css";

function Workspace(props: Controls) {
  const { view, writing, busy, change } = props;
  const [tab, setTab] = useState("chat");
  const [discussion, setDiscussion] = useState<CardReference>();
  const pending = view.proposals.length + view.memoryProposals.length;
  return (
    <>
      <div className="page" hidden={tab !== "chat"}>
        <Chat {...props} discussion={discussion} clearDiscussion={() => setDiscussion(undefined)} />
      </div>
      <div className="page" hidden={tab !== "cards"}>
        <Cards
          {...props}
          discuss={(reference) => {
            setDiscussion(reference);
            setTab("chat");
          }}
        />
      </div>
      {tab === "projects" && (
        <main>
          <h1>{t("プロジェクト")}</h1>
          <p className="hint">{t("切り替えるとPC側も切り替わります。")}</p>
          {view.projects.map((p) => (
            <button
              className="row"
              key={p.id}
              aria-current={view.project.id === p.id}
              disabled={writing || busy || view.project.id === p.id}
              onClick={() => void change({ type: "switch", projectId: p.id })}
            >
              {p.name}
              {view.project.id === p.id && <Check size={20} />}
            </button>
          ))}
          <h2>{t("プロジェクトメモリ")}</h2>
          <div className="sheet prose">
            {view.project.memory || t("PCからプロジェクトの前提を追加できます。")}
          </div>
        </main>
      )}
      <nav aria-label={t("メイン")}>
        {(
          [
            ["chat", t("チャット"), MessageCircle],
            ["cards", t("カード"), Layers],
            ["projects", t("プロジェクト"), Folder],
          ] as const
        ).map(([name, title, Icon]) => (
          <button
            aria-current={name === tab ? "page" : undefined}
            key={name}
            onClick={() => setTab(name)}
          >
            <Icon size={21} />
            <span>
              {title}
              {name === "cards" && pending > 0 && <b>{pending}</b>}
            </span>
          </button>
        ))}
      </nav>
    </>
  );
}

function App() {
  useTranslation();
  const state = useCompanion();
  return (
    <>
      <header>
        <img src="/icon.png" alt="Tanzakoo" width="38" height="38" />
        <div>
          <strong>{state.view?.project.name ?? "Tanzakoo"}</strong>
          <small>
            <output>
              {state.offline
                ? t("未接続")
                : !state.view
                  ? t("接続中…")
                  : state.writing
                    ? t("保存中…")
                    : state.busy
                      ? t("PCで処理中…")
                      : "Tanzakoo Personal"}
            </output>
          </small>
        </div>
        <button
          aria-label={t("最新の状態に更新")}
          disabled={state.writing}
          onClick={() => void state.refresh()}
        >
          <RefreshCw size={19} />
        </button>
      </header>
      {(state.error || state.offline) && (
        <div className="notice" role="alert">
          {state.error || state.offline}
          {state.error && (
            <button aria-label={t("閉じる")} onClick={state.dismiss}>
              <X size={18} />
            </button>
          )}
        </div>
      )}
      {state.view && <Workspace {...state} key={state.view.project.id} view={state.view} />}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
