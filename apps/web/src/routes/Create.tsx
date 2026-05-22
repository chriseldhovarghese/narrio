import { useState } from "react";
import { ChatPane } from "../components/create/ChatPane.js";
import { DocumentPane } from "../components/create/DocumentPane.js";
import { ModeSwitcher, type CreateMode } from "../components/create/ModeSwitcher.js";
import { ImportDropZone } from "../components/create/ImportDropZone.js";
import { useGenerationChat } from "../hooks/useGenerationChat.js";
import "./create.css";

export function Create() {
  const [mode, setMode] = useState<CreateMode>("generate");
  const chat = useGenerationChat();

  return (
    <section className="create-shell">
      <header className="create-header">
        <p className="eyebrow">Create</p>
        <h1>Bring a new story to life</h1>
        <p className="create-subtitle">
          Chat a story into being, or import a book you already have.
        </p>
        <ModeSwitcher mode={mode} onChange={setMode} />
        {!chat.firebaseConfigured && mode === "generate" && (
          <p className="create-banner create-banner--error">
            Firebase is not configured. Set <code>VITE_FIREBASE_API_KEY</code> and the
            matching Firebase variables to enable real Gemini conversations.
          </p>
        )}
        {chat.errorMessage && <p className="create-banner create-banner--error">{chat.errorMessage}</p>}
      </header>

      {mode === "generate" ? (
        <div className="create-canvas">
          <ChatPane
            messages={chat.messages}
            status={chat.status}
            onSend={chat.sendMessage}
            onImportFile={chat.importFile}
          />
          <DocumentPane
            draftDocument={chat.draftDocument}
            jobStatus={chat.jobStatus}
            canFinalize={Boolean(chat.jobId) && chat.draftDocument.trim().length > 0 && chat.status === "idle"}
            finalizing={chat.status === "finalizing"}
            onFinalize={() => {
              void chat.finalize();
            }}
          />
        </div>
      ) : (
        <div className="create-import">
          <ImportDropZone />
        </div>
      )}
    </section>
  );
}
