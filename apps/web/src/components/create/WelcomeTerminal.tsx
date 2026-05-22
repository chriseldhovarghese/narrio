import { ArrowUp, BookOpen, FileText, Paperclip, Sparkles } from "lucide-react";
import { useRef, useState, type ChangeEvent, type DragEvent, type FormEvent, type KeyboardEvent } from "react";

interface WelcomeTerminalProps {
  onSend: (text: string, file?: File | null) => Promise<void> | void;
  disabled?: boolean;
  errorMessage?: string | null;
}

export function WelcomeTerminal({ onSend, disabled = false, errorMessage }: WelcomeTerminalProps) {
  const [text, setText] = useState("");
  const [attached, setAttached] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const canSubmit = !disabled && (text.trim().length > 0 || attached !== null);

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSubmit) return;
    const message = text.trim();
    const file = attached;
    setText("");
    setAttached(null);
    await onSend(message, file);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void handleSubmit();
    }
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setAttached(file);
    if (event.target) event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer.files?.[0] ?? null;
    if (file) setAttached(file);
  };

  return (
    <section className="welcome" aria-labelledby="welcome-title">
      <div className="welcome__ambient" aria-hidden="true">
        <span className="welcome__orb welcome__orb--gold" />
        <span className="welcome__orb welcome__orb--mint" />
        <span className="welcome__orb welcome__orb--rose" />
      </div>

      <div className="welcome__hero-wrap">
        <div className="welcome__hero">
          <p className="welcome__eyebrow">Narrio Studio</p>
          <h1 id="welcome-title">Build a story that can be heard, shaped, and replayed.</h1>
          <p className="welcome__lead">
            Start with a character, a mood, a bedtime scene, or a manuscript. Narrio turns it into a structured listening journey.
          </p>
        </div>

        <div className="welcome__signal" aria-hidden="true">
          <span className="welcome__signal-dot" />
          <span>generation channel armed</span>
        </div>
      </div>

      <form
        className={dragOver ? "welcome__form welcome__form--drag" : "welcome__form"}
        onSubmit={handleSubmit}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        <div className="welcome__terminal-top" aria-hidden="true">
          <span />
          <span />
          <span />
          <strong>create://story-seed</strong>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          hidden
          onChange={handleFile}
        />

        <textarea
          className="welcome__input"
          rows={1}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="A quiet lighthouse, a nervous apprentice, and a storm that speaks..."
          disabled={disabled}
          autoFocus
        />

        <div className="welcome__row">
          <button
            type="button"
            className="welcome__attach"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled}
            aria-label="Attach a file"
            title="Attach a PDF, EPUB, or TXT"
          >
            <Paperclip size={15} strokeWidth={1.7} aria-hidden="true" />
            {attached ? attached.name : "Attach"}
          </button>

          <button
            type="submit"
            className="welcome__send"
            disabled={!canSubmit}
            aria-label="Send"
          >
            <ArrowUp size={15} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </form>

      <div className="welcome__prompts" aria-label="Story prompt examples">
        <button type="button" onClick={() => setText("A cozy mystery about a child who finds a hidden map inside an old library book.")}>
          <BookOpen size={14} strokeWidth={1.7} aria-hidden="true" />
          Cozy mystery
        </button>
        <button type="button" onClick={() => setText("A gentle bedtime adventure about two friends crossing a moonlit garden.")}>
          <Sparkles size={14} strokeWidth={1.7} aria-hidden="true" />
          Bedtime quest
        </button>
        <button type="button" onClick={() => fileInputRef.current?.click()}>
          <FileText size={14} strokeWidth={1.7} aria-hidden="true" />
          Import draft
        </button>
      </div>

      {errorMessage && (
        <p className="welcome__error" role="alert">
          {errorMessage}
        </p>
      )}
    </section>
  );
}
