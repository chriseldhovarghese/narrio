import { ArrowRight, FileUp, Hexagon, Plus, Send, Sparkles } from "lucide-react";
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

const THINKING_PHRASES = [
  "Thinking...",
  "Mapping story logic...",
  "Finding the emotional turn...",
  "Writing the next beat...",
  "Checking narration cues..."
];

const PROMPT_CHIPS = ["Make it cinematic", "Add suspense", "Cast voices"];

export function ChatPane({ messages, status, onSend, onImportFile }: ChatPaneProps) {
  const [input, setInput] = useState("");
  const [importStatus, setImportStatus] = useState<"idle" | "uploading" | "done" | "error">("idle");
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [thinkingIndex, setThinkingIndex] = useState(0);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const element = threadRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages.length]);

  const busy = status === "creating" || status === "sending" || importStatus === "uploading";
  const thinkingPhrase = status === "creating" ? "Starting a new story..." : THINKING_PHRASES[thinkingIndex];

  useEffect(() => {
    if (!busy) {
      setThinkingIndex(0);
      return;
    }
    const timer = window.setInterval(() => {
      setThinkingIndex((current) => (current + 1) % THINKING_PHRASES.length);
    }, 1800);
    return () => window.clearInterval(timer);
  }, [busy]);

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
          <h2>Narrio console</h2>
        </div>
        <div className="chat-pane__status-pill" aria-live="polite">
          <span className={busy ? "chat-pane__status-dot chat-pane__status-dot--live" : "chat-pane__status-dot"} />
          {busy ? "working" : "ready"}
        </div>
      </div>
      <div className="chat-thread" ref={threadRef}>
        {messages.map((message) => (
          <article key={message.id} className={`chat-message chat-message--${message.role}`}>
            {message.role !== "user" && <AssistantMarker active={false} />}
            <div className="chat-message__content">
              <header className="chat-message__role">
                {message.role === "user" ? "You" : message.role === "assistant" ? "Narrio" : "System"}
              </header>
              <p className="chat-message__body">{message.content}</p>
            </div>
          </article>
        ))}
        {busy && (
          <article className="chat-message chat-message--assistant chat-message--pending">
            <AssistantMarker active />
            <div className="chat-message__content">
              <header className="chat-message__role">Narrio</header>
              <p className="chat-message__body chat-message__body--thinking">{thinkingPhrase}</p>
            </div>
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
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Describe the story, scene, cast, tone, or book source..."
          disabled={busy}
        />
        <div className="chat-chip-row" aria-label="Prompt starters">
          {PROMPT_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              className="chat-chip"
              disabled={busy}
              onClick={() => setInput((current) => (current.trim() ? `${current.trim()} ${chip.toLowerCase()}.` : chip))}
            >
              {chip}
            </button>
          ))}
        </div>
        <div className="chat-composer__bar">
          <button
            type="button"
            className="chat-tool-button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            aria-label="Import a file"
            title="Import a file"
          >
            <Plus size={16} aria-hidden="true" />
            <FileUp size={14} aria-hidden="true" />
          </button>
          <button type="submit" className="chat-send" disabled={!input.trim() || busy}>
            {busy ? <Sparkles size={15} aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}
            <span>{busy ? "Sending" : "Send"}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>
      </form>
    </aside>
  );
}

function AssistantMarker({ active }: { active: boolean }) {
  return (
    <div className="assistant-marker" aria-hidden="true">
      <span className={active ? "assistant-marker__glow assistant-marker__glow--active" : "assistant-marker__glow"} />
      <Hexagon className={active ? "assistant-marker__icon assistant-marker__icon--active" : "assistant-marker__icon"} size={19} />
    </div>
  );
}
