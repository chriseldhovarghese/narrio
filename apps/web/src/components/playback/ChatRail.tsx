import { Bot, CornerDownLeft, LoaderCircle, Mic2, Pause, Play, Radio, Sparkles } from "lucide-react";
import { useState } from "react";
import type { PlaybackToolArgs } from "@narrio/shared";
import type { PlaybackRailMessage, RealtimePlaybackSession } from "../../services/realtimePlayback.js";

interface ChatRailProps {
  session: RealtimePlaybackSession | null;
  sessionLoading: boolean;
  messages: PlaybackRailMessage[];
  onMessage: (message: string) => void;
  onTool: (tool: PlaybackToolArgs) => void;
  currentTime: number;
  moduleId: string;
}

export function ChatRail({
  session,
  sessionLoading,
  messages,
  onMessage,
  onTool,
  currentTime,
  moduleId
}: ChatRailProps) {
  const [draft, setDraft] = useState("");

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    onMessage(text);
    setDraft("");
  };

  return (
    <aside className="agent-rail" aria-label="Realtime assistant">
      <div className="agent-rail__status">
        <span className={`agent-rail__dot agent-rail__dot--${session?.provider ?? "stub"}`} />
        <div>
          <p>{session?.provider === "elevenlabs" ? "ElevenLabs agent" : session?.provider === "openai" ? "OpenAI realtime" : "Local runtime"}</p>
          <span>{sessionLoading ? "Starting voice session" : session?.sessionId ?? "No remote session"}</span>
        </div>
        {sessionLoading ? <LoaderCircle size={16} aria-hidden="true" /> : <Radio size={16} aria-hidden="true" />}
      </div>

      {session?.fallbackReason && <p className="agent-rail__fallback">{session.fallbackReason}</p>}

      <div className="agent-rail__quick">
        <button type="button" onClick={() => onTool({ name: "pause_narration", args: { reason: "user_request" } })}>
          <Pause size={14} aria-hidden="true" />
          Pause
        </button>
        <button type="button" onClick={() => onTool({ name: "resume_narration", args: { fromTimestampSec: currentTime } })}>
          <Play size={14} aria-hidden="true" />
          Resume
        </button>
        <button type="button" onClick={() => onTool({ name: "inject_aside", args: { text: "Here is a short aside without changing the story." } })}>
          <Mic2 size={14} aria-hidden="true" />
          Aside
        </button>
        <button type="button" onClick={() => onTool({ name: "regenerate_tts", args: { moduleId, style: "dramatic" } })}>
          <Sparkles size={14} aria-hidden="true" />
          Regen
        </button>
      </div>

      <div className="agent-rail__messages" aria-live="polite">
        {messages.map((message) => (
          <div key={message.id} className={`agent-message agent-message--${message.role}`}>
            <span className="agent-message__icon" aria-hidden="true">
              <Bot size={13} />
            </span>
            <p>{message.text}</p>
          </div>
        ))}
      </div>

      <div className="agent-rail__composer">
        <textarea
          aria-label="Ask about this module"
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              submit();
            }
          }}
          placeholder="Ask about this scene"
          rows={3}
          value={draft}
        />
        <button type="button" onClick={submit} aria-label="Send message">
          <CornerDownLeft size={16} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
