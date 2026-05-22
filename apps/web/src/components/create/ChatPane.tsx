import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ChatMessageDoc } from "../../services/generationApi.js";
import type { ChatStatus } from "../../hooks/useGenerationChat.js";

interface ChatPaneProps {
  messages: ChatMessageDoc[];
  status: ChatStatus;
  onSend: (text: string) => Promise<void>;
}

export function ChatPane({ messages, status, onSend }: ChatPaneProps) {
  const [input, setInput] = useState("");
  const threadRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = threadRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages.length]);

  const busy = status === "creating" || status === "sending";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!input.trim() || busy) return;
    const text = input;
    setInput("");
    await onSend(text);
  }

  return (
    <aside className="chat-pane" aria-label="Story conversation">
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
        <textarea
          className="chat-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="What kind of story should we tell tonight?"
          disabled={busy}
        />
        <button type="submit" className="chat-send" disabled={!input.trim() || busy}>
          {busy ? "Sending..." : "Send"}
        </button>
      </form>
    </aside>
  );
}
