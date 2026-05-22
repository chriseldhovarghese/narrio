import { ArrowUp, Paperclip } from "lucide-react";
import { useRef, useState, type ChangeEvent, type DragEvent, type FormEvent, type KeyboardEvent } from "react";

interface WelcomeTerminalProps {
  onSend: (text: string, file?: File | null) => Promise<void> | void;
  disabled?: boolean;
  errorMessage?: string | null;
}

const SUGGESTIONS = [
  "A bedtime story about a robot who learns to bake",
  "A cozy mystery in a small mountain village",
  "A 7-year-old's adventure with a friendly dragon"
];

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
      <div className="welcome__hero">
        <p className="welcome__eyebrow">Narrio</p>
        <h1 id="welcome-title">What story shall we tell?</h1>
        <p className="welcome__lead">
          Describe a scene, a feeling, a hero. Attach a draft or a PDF to start from something you already have.
        </p>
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
          accept=".pdf,.epub,.txt,application/pdf,application/epub+zip,text/plain"
        />

        <textarea
          className="welcome__input"
          rows={1}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Tell Narrio about your story…"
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

      <ul className="welcome__suggestions" aria-label="Story prompts">
        {SUGGESTIONS.map((suggestion) => (
          <li key={suggestion}>
            <button
              type="button"
              onClick={() => {
                setText(suggestion);
              }}
              disabled={disabled}
            >
              {suggestion}
            </button>
          </li>
        ))}
      </ul>

      {errorMessage && (
        <p className="welcome__error" role="alert">
          {errorMessage}
        </p>
      )}
    </section>
  );
}
