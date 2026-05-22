import { ChatPane } from "../components/create/ChatPane.js";
import { DocumentPane } from "../components/create/DocumentPane.js";
import { useGenerationChat } from "../hooks/useGenerationChat.js";
import "./create.css";

export function Create() {
  const chat = useGenerationChat();

  return (
    <section className="create-shell">
      <header className="create-header">
        <p className="eyebrow">Create</p>
        <h1>Bring a new story to life</h1>
        <p className="create-subtitle">
          Chat a story into being, or attach a book directly in the terminal and send it through the parser.
        </p>
        {!chat.firebaseConfigured && (
          <p className="create-banner create-banner--error">
            Firebase is not configured. Set <code>VITE_FIREBASE_API_KEY</code> and the
            matching Firebase variables to enable real Gemini conversations.
          </p>
        )}
        {chat.errorMessage && <p className="create-banner create-banner--error">{chat.errorMessage}</p>}
      </header>

      <div className="create-canvas">
        <ChatPane
          messages={chat.messages}
          status={chat.status}
          onSend={chat.sendMessage}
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
    </section>
  );
}
