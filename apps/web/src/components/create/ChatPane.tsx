import { ArrowRight, FileText, FileUp, Hexagon, Plus, Send, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type { ChatMessageDoc } from "../../services/generationApi.js";
import type { ChatStatus, JobStatus } from "../../hooks/useGenerationChat.js";

interface ChatPaneProps {
  messages: ChatMessageDoc[];
  status: ChatStatus;
  jobStatus: JobStatus;
  activity: string | null;
  onSend: (text: string, file?: File | null) => Promise<void>;
}

const THINKING_PHRASES = [
  "Writing the next beat...",
  "Mapping story logic...",
  "Finding the emotional turn...",
  "Writing the next beat...",
  "Checking narration cues..."
];

export function ChatPane({ messages, status, jobStatus, activity, onSend }: ChatPaneProps) {
  const [input, setInput] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [importStatus, setImportStatus] = useState<"idle" | "attached" | "uploading" | "error">("idle");
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [thinkingIndex, setThinkingIndex] = useState(0);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const latestAssistantId = [...messages].reverse().find((message) => message.role === "assistant")?.id ?? null;

  useEffect(() => {
    const element = threadRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages.length]);

  const busy = status === "creating" || status === "sending" || status === "uploading" || status === "saving";
  const working = busy || Boolean(activity);
  const searching = activity === "SEARCHING_WEB";
  const preparing = activity === "PREVIEWING" || jobStatus === "PREVIEWING";
  const publishing = activity === "PUBLISHING" || jobStatus === "PUBLISHING";
  const thinkingPhrase =
    status === "creating"
      ? "Starting a new story..."
      : status === "uploading"
        ? "Uploading source..."
        : status === "saving"
          ? "Saving preview..."
          : searching
            ? "Searching the web..."
            : preparing
              ? "Preparing final preview..."
              : publishing
                ? "Sending to library..."
                : THINKING_PHRASES[thinkingIndex];

  useEffect(() => {
    if (!working) {
      setThinkingIndex(0);
      return;
    }
    const timer = window.setInterval(() => {
      setThinkingIndex((current) => (current + 1) % THINKING_PHRASES.length);
    }, 1800);
    return () => window.clearInterval(timer);
  }, [working]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if ((!input.trim() && !selectedFile) || working) return;
    const text = input;
    const file = selectedFile;
    setImportStatus(file ? "uploading" : "idle");
    setImportMessage(file ? `Sending ${file.name} into the parser...` : null);
    try {
      await onSend(text, file);
      setInput("");
      setSelectedFile(null);
      setImportStatus("idle");
      setImportMessage(null);
    } catch (caught) {
      setImportStatus("error");
      setImportMessage(caught instanceof Error ? caught.message : String(caught));
    }
  }

  function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || working) return;
    setSelectedFile(file);
    setImportStatus("attached");
    setImportMessage(null);
  }

  return (
    <aside className="chat-pane" aria-label="Story conversation">
      <div className="chat-pane__mast">
        <div>
          <p className="eyebrow">story terminal</p>
          <h2>Narrio console</h2>
        </div>
        <div className="chat-pane__status-pill" aria-live="polite">
          <span className={working ? "chat-pane__status-dot chat-pane__status-dot--live" : "chat-pane__status-dot"} />
          {searching ? "searching" : preparing ? "previewing" : publishing ? "publishing" : busy ? "working" : "ready"}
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
              <MessageBody
                content={message.content}
                stream={message.role === "assistant" && message.id === latestAssistantId && !working}
              />
            </div>
          </article>
        ))}
        {working && (
          <article className={`chat-message chat-message--assistant chat-message--pending${searching ? " chat-message--searching" : ""}`}>
            {searching ? <SearchMarker /> : <AssistantMarker active />}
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
        {selectedFile && (
          <div className="chat-attachment" role="status">
            <FileText size={16} aria-hidden="true" />
            <div className="chat-attachment__meta">
              <span>{selectedFile.name}</span>
              <small>{formatFileSize(selectedFile.size)} attached</small>
            </div>
            <button
              type="button"
              className="chat-attachment__remove"
              disabled={working}
              onClick={() => {
                setSelectedFile(null);
                setImportStatus("idle");
                setImportMessage(null);
              }}
              aria-label="Remove attached file"
              title="Remove attached file"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        )}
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
          disabled={working}
        />
        <div className="chat-composer__bar">
          <button
            type="button"
            className="chat-tool-button"
            disabled={working}
            onClick={() => fileInputRef.current?.click()}
            aria-label="Import a file"
            title="Import a file"
          >
            <Plus size={16} aria-hidden="true" />
            <FileUp size={14} aria-hidden="true" />
          </button>
          <button type="submit" className="chat-send" disabled={(!input.trim() && !selectedFile) || working}>
            {working ? <Sparkles size={15} aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}
            <span>{working ? "Sending" : "Send"}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>
      </form>
    </aside>
  );
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

function AssistantMarker({ active }: { active: boolean }) {
  return (
    <div className="assistant-marker" aria-hidden="true">
      <span className={active ? "assistant-marker__glow assistant-marker__glow--active" : "assistant-marker__glow"} />
      <Hexagon className={active ? "assistant-marker__icon assistant-marker__icon--active" : "assistant-marker__icon"} size={19} />
    </div>
  );
}

function SearchMarker() {
  return (
    <div className="search-marker" aria-hidden="true">
      <span />
      <span />
      <span />
    </div>
  );
}

function MessageBody({ content, stream }: { content: string; stream: boolean }) {
  const [visible, setVisible] = useState(stream ? "" : content);

  useEffect(() => {
    if (!stream) {
      setVisible(content);
      return;
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setVisible(content);
      return;
    }

    setVisible("");
    let cursor = 0;
    const chunkSize = Math.max(2, Math.ceil(content.length / 80));
    const timer = window.setInterval(() => {
      cursor = Math.min(content.length, cursor + chunkSize);
      setVisible(content.slice(0, cursor));
      if (cursor >= content.length) window.clearInterval(timer);
    }, 18);
    return () => window.clearInterval(timer);
  }, [content, stream]);

  return <p className="chat-message__body">{visible}</p>;
}
