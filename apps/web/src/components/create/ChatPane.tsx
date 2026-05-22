import { FileUp, Send, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type { ChatMessageDoc } from "../../services/generationApi.js";
import type { ChatStatus } from "../../hooks/useGenerationChat.js";
import type { UploadImportResult } from "../../services/importApi.js";

interface ChatPaneProps {
  messages: ChatMessageDoc[];
  status: ChatStatus;
  onSend: (text: string) => Promise<void>;
  onImportFile: (file: File) => Promise<UploadImportResult>;
}

export function ChatPane({ messages, status, onSend, onImportFile }: ChatPaneProps) {
  const [input, setInput] = useState("");
  const [importStatus, setImportStatus] = useState<"idle" | "uploading" | "done" | "error">("idle");
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const element = threadRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages.length]);

  const busy = status === "creating" || status === "sending" || importStatus === "uploading";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!input.trim() || busy) return;
    const text = input;
    setInput("");
    await onSend(text);
  }

  async function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || busy) return;
    setImportStatus("uploading");
    setImportMessage(`Importing ${file.name}...`);
    try {
      const result = await onImportFile(file);
      setImportStatus("done");
      setImportMessage(`Import queued: ${result.fileName}`);
    } catch (caught) {
      setImportStatus("error");
      setImportMessage(caught instanceof Error ? caught.message : String(caught));
    }
  }

  return (
    <aside className="chat-pane" aria-label="Story conversation">
      <div className="chat-pane__mast">
        <div>
          <p className="eyebrow">story terminal</p>
          <h2>Shape the source</h2>
        </div>
        <Sparkles size={18} aria-hidden="true" />
      </div>
      <div className="chat-thread" ref={threadRef}>
        {messages.map((message) => (
          <article key={message.id} className={`chat-message chat-message--${message.role}`}>
            <header className="chat-message__role">
              {message.role === "user" ? "You" : message.role === "assistant" ? "Narrio" : "System"}
            </header>
            <p className="chat-message__body">{message.content}</p>
          </article>
        ))}
        {busy && (
          <article className="chat-message chat-message--assistant chat-message--pending">
            <header className="chat-message__role">Narrio</header>
            <p className="chat-message__body">
              {status === "creating" ? "Starting a new story..." : "Thinking..."}
            </p>
          </article>
        )}
      </div>
      <form className="chat-composer" onSubmit={handleSubmit}>
        <input
          ref={fileInputRef}
          className="chat-file-input"
          type="file"
          onChange={handlePick}
          tabIndex={-1}
          aria-hidden="true"
        />
        {importMessage && (
          <p className={`chat-import-status chat-import-status--${importStatus}`} role={importStatus === "error" ? "alert" : "status"}>
            {importMessage}
          </p>
        )}
        <textarea
          className="chat-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="What kind of story should we tell tonight?"
          disabled={busy}
        />
        <div className="chat-composer__bar">
          <button
            type="button"
            className="chat-tool-button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            aria-label="Import a file"
            title="Import a file"
          >
            <FileUp size={17} aria-hidden="true" />
          </button>
          <button type="submit" className="chat-send" disabled={!input.trim() || busy}>
            <Send size={15} aria-hidden="true" />
            {busy ? "Sending" : "Send"}
          </button>
        </div>
      </form>
    </aside>
  );
}
