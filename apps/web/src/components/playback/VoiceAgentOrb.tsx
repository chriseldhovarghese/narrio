import { ConversationProvider, useConversation } from "@elevenlabs/react";
import { LoaderCircle, Mic2, MicOff, PhoneOff } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { RealtimePlaybackSession } from "../../services/realtimePlayback.js";

interface VoiceAgentOrbProps {
  session: RealtimePlaybackSession | null;
  sessionLoading: boolean;
  moduleContext: string;
  voiceId?: string | null | undefined;
}

const SPECTRUM_BARS = Array.from({ length: 28 }, (_, index) => index);
const RIPPLE_RINGS = [0, 1, 2];

export function VoiceAgentOrb(props: VoiceAgentOrbProps) {
  return (
    <ConversationProvider>
      <VoiceAgentOrbInner {...props} />
    </ConversationProvider>
  );
}

function VoiceAgentOrbInner({ session, sessionLoading, moduleContext, voiceId }: VoiceAgentOrbProps) {
  const [level, setLevel] = useState(0);
  const [localError, setLocalError] = useState<string | null>(null);
  const lastContextKeyRef = useRef<string>("");
  const signedUrl = session?.provider === "elevenlabs" ? session.signedUrl : undefined;
  const conversation = useConversation({
    onConnect: () => setLocalError(null),
    onError: (message) => setLocalError(String(message))
  });

  const canStart = Boolean(signedUrl) && !sessionLoading && conversation.status !== "connecting" && conversation.status !== "connected";
  const connected = conversation.status === "connected";
  const connecting = conversation.status === "connecting" || sessionLoading;

  useEffect(() => {
    if (!connected) {
      setLevel(0);
      return;
    }

    const timer = window.setInterval(() => {
      try {
        const inputVolume = conversation.getInputVolume();
        const outputVolume = conversation.getOutputVolume();
        setLevel(Math.max(inputVolume, outputVolume));
      } catch {
        setLevel((current) => Math.max(0, current * 0.82));
      }
    }, 90);

    return () => window.clearInterval(timer);
  }, [connected]);

  const label = useMemo(() => {
    if (sessionLoading) return "Preparing voice";
    if (connected) return conversation.isSpeaking ? "Agent speaking" : "Agent listening";
    if (conversation.status === "connecting") return "Connecting voice";
    if (localError) return "Voice failed";
    if (session?.provider === "openai") return "OpenAI realtime pending";
    if (!signedUrl) return "Voice unavailable";
    return "Start voice";
  }, [connected, conversation.isSpeaking, conversation.status, localError, session?.provider, sessionLoading, signedUrl]);

  useEffect(() => {
    if (!connected || !moduleContext.trim()) return;
    const contextKey = `${session?.sessionId ?? "session"}:${moduleContext}`;
    if (lastContextKeyRef.current === contextKey) return;
    lastContextKeyRef.current = contextKey;
    conversation.sendContextualUpdate(`Active Narrio module context:\n${moduleContext}`);
  }, [connected, conversation, moduleContext, session?.sessionId]);

  const startVoice = useCallback(async () => {
    if (!signedUrl || !canStart) return;
    setLocalError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      const startOptions = {
        signedUrl,
        ...(session ? { userId: `${session.storyId}:${session.moduleId}` } : {}),
        dynamicVariables: {
          story_id: session?.storyId ?? "",
          module_id: session?.moduleId ?? "",
          module_context: moduleContext,
          voice_id: voiceId?.trim() ?? ""
        }
      };
      await Promise.resolve(conversation.startSession(startOptions));
    } catch (caught) {
      setLocalError(caught instanceof Error ? caught.message : String(caught));
    }
  }, [canStart, conversation, moduleContext, session, signedUrl, voiceId]);

  const stopVoice = useCallback(() => {
    conversation.endSession();
  }, [conversation]);

  const onClick = connected ? stopVoice : startVoice;
  const normalizedLevel = Math.max(0.08, Math.min(1, level || (connected ? 0.18 : 0.08)));
  const voiceActive = connected && normalizedLevel > 0.24;
  const orbStyle = {
    "--voice-liquid-height": `${42 + normalizedLevel * 28}px`,
    "--voice-liquid-width": `${52 + normalizedLevel * 24}px`,
    "--voice-spectrum-height": `${9 + normalizedLevel * 27}px`,
    "--voice-caustic-opacity": String(0.18 + normalizedLevel * 0.38),
    "--voice-ripple-opacity": String(0.16 + normalizedLevel * 0.34),
    "--voice-ripple-scale": String(0.88 + normalizedLevel * 0.32),
    "--voice-water-shift": `${normalizedLevel * 14}px`,
    "--voice-water-scale": String(0.84 + normalizedLevel * 0.28),
    "--voice-bar-scale": String(0.75 + normalizedLevel)
  } as CSSProperties;
  const buttonClassName = [
    "voice-agent-orb",
    connected ? "voice-agent-orb--connected" : "",
    voiceActive ? "voice-agent-orb--active" : "",
    conversation.isSpeaking ? "voice-agent-orb--speaking" : "",
    connecting ? "voice-agent-orb--loading" : "",
    localError ? "voice-agent-orb--error" : ""
  ].filter(Boolean).join(" ");

  return (
    <div className="voice-agent-orb-wrap">
      <button
        type="button"
        className={buttonClassName}
        onClick={onClick}
        disabled={!connected && !canStart}
        aria-label={label}
        title={label}
        style={orbStyle}
      >
        <span className="voice-agent-orb__halo" aria-hidden="true" />
        <span className="voice-agent-orb__glass" aria-hidden="true" />
        <span className="voice-agent-orb__water" aria-hidden="true">
          <span className="voice-agent-orb__water-core" />
          <span className="voice-agent-orb__wave voice-agent-orb__wave--front" />
          <span className="voice-agent-orb__wave voice-agent-orb__wave--back" />
        </span>
        <span className="voice-agent-orb__caustics" aria-hidden="true" />
        <span className="voice-agent-orb__ripples" aria-hidden="true">
          {RIPPLE_RINGS.map((index) => (
            <span key={index} style={{ animationDelay: `${index * -680}ms` }} />
          ))}
        </span>
        <span className="voice-agent-orb__spectrum" aria-hidden="true">
          {SPECTRUM_BARS.map((index) => (
            <span
              key={index}
              style={{
                "--angle": `${index * (360 / SPECTRUM_BARS.length)}deg`,
                animationDelay: `${index * -58}ms`
              } as CSSProperties}
            />
          ))}
        </span>
        <span className="voice-agent-orb__icon" aria-hidden="true">
          {connecting ? (
            <LoaderCircle size={17} strokeWidth={1.8} />
          ) : connected ? (
            <PhoneOff size={17} strokeWidth={1.8} />
          ) : localError ? (
            <MicOff size={17} strokeWidth={1.8} />
          ) : (
            <Mic2 size={17} strokeWidth={1.8} />
          )}
        </span>
      </button>
      <span className="voice-agent-orb__sr">{label}</span>
    </div>
  );
}
