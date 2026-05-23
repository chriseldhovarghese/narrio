import { ArrowUp, BookOpen, FileText, Paperclip, Sparkles } from "lucide-react";
import { useRef, useState, type ChangeEvent, type DragEvent, type FormEvent, type KeyboardEvent } from "react";

interface WelcomeTerminalProps {
  onSend: (text: string, file?: File | null) => Promise<void> | void;
  authRequired?: boolean;
  onAuthRequired?: () => void;
  variant?: "default" | "landing";
  headingLevel?: "h1" | "h2";
  autoFocus?: boolean;
  disabled?: boolean;
  errorMessage?: string | null;
}

export function WelcomeTerminal({
  onSend,
  authRequired = false,
  onAuthRequired,
  variant = "default",
  headingLevel = "h1",
  autoFocus = true,
  disabled = false,
  errorMessage
}: WelcomeTerminalProps) {
  const [text, setText] = useState("");
  const [attached, setAttached] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const HeadingTag = headingLevel;

  const canSubmit = !disabled && (text.trim().length > 0 || attached !== null);

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSubmit) return;
    if (authRequired) {
      onAuthRequired?.();
      return;
    }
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

  const handleAttachClick = () => {
    if (authRequired) {
      onAuthRequired?.();
      return;
    }
    fileInputRef.current?.click();
  };

  const handlePromptClick = (prompt: string) => {
    if (authRequired) {
      onAuthRequired?.();
      return;
    }
    setText(prompt);
  };

  const handleDrop = (event: DragEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer.files?.[0] ?? null;
    if (file) setAttached(file);
  };

  return (
    <section className={variant === "landing" ? "welcome welcome--landing" : "welcome"} aria-labelledby="welcome-title">
      <div className="welcome__ambient" aria-hidden="true">
        <span className="welcome__orb welcome__orb--gold" />
        <span className="welcome__orb welcome__orb--mint" />
        <span className="welcome__orb welcome__orb--rose" />
      </div>

      <div className="welcome__hero-wrap">
        <div className="welcome__hero">
          <p className="welcome__eyebrow">Narrio Studio</p>
          <HeadingTag id="welcome-title">Build a story that can be heard, shaped, and replayed.</HeadingTag>
          <p className="welcome__lead">
            Start with a character, a mood, a bedtime scene, or a manuscript. Narrio turns it into a structured listening journey.
          </p>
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
          autoFocus={autoFocus}
        />

        <div className="welcome__row">
          <button
            type="button"
            className="welcome__attach"
            onClick={handleAttachClick}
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
        <button type="button" onClick={() => handlePromptClick("A cozy mystery about a child who finds a hidden map inside an old library book.")}>
          <BookOpen size={14} strokeWidth={1.7} aria-hidden="true" />
          Cozy mystery
        </button>
        <button type="button" onClick={() => handlePromptClick("A gentle bedtime adventure about two friends crossing a moonlit garden.")}>
          <Sparkles size={14} strokeWidth={1.7} aria-hidden="true" />
          Bedtime quest
        </button>
        <button type="button" onClick={handleAttachClick}>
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
