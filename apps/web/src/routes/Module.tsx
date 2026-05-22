import { AlertTriangle, ArrowLeft, Clock3, LoaderCircle, MoveRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { PlaybackToolArgs } from "@narrio/shared";
import { ChatRail } from "../components/playback/ChatRail.js";
import { PlayerControls } from "../components/playback/PlayerControls.js";
import { RealtimeOrb } from "../components/playback/RealtimeOrb.js";
import { Transcription } from "../components/playback/Transcription.js";
import { VoiceModulation } from "../components/playback/VoiceModulation.js";
import { formatTimestamp } from "../components/playback/time.js";
import { useModulePlayback } from "../hooks/useModulePlayback.js";
import { useStory } from "../hooks/useStory.js";
import {
  initialPlaybackMessages,
  runLocalPlaybackTool,
  startRealtimePlaybackSession,
  type PlaybackRailMessage,
  type RealtimePlaybackSession
} from "../services/realtimePlayback.js";
import "./module.css";

export function Module() {
  const { storyId, moduleId } = useParams();
  const { story, modules, loading, errorMessage } = useStory(storyId);
  const module = modules.find((item) => item.id === moduleId) ?? null;

  if (loading) {
    return (
      <section className="module-shell" aria-label="Loading module">
        <div className="module-loading">
          <LoaderCircle size={20} aria-hidden="true" />
          Loading module
        </div>
      </section>
    );
  }

  if (errorMessage) {
    return (
      <section className="module-shell">
        <div className="journey-alert" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      </section>
    );
  }

  if (!story || !module) {
    return (
      <section className="module-shell">
        <div className="journey-empty journey-empty--full" role="status">
          <AlertTriangle size={28} aria-hidden="true" />
          <h1>Module not found</h1>
          <p>This module does not exist, or it is not available to the signed-in user.</p>
          <Link to={storyId ? `/stories/${storyId}` : "/library"} className="story-hero__action">
            Back to journey
          </Link>
        </div>
      </section>
    );
  }

  return <ModuleRuntime story={story} module={module} modules={modules} />;
}

function ModuleRuntime({
  story,
  module,
  modules
}: {
  story: NonNullable<ReturnType<typeof useStory>["story"]>;
  module: NonNullable<ReturnType<typeof useStory>["modules"][number]>;
  modules: ReturnType<typeof useStory>["modules"];
}) {
  const playback = useModulePlayback({ story, module });
  const [session, setSession] = useState<RealtimePlaybackSession | null>(null);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [messages, setMessages] = useState<PlaybackRailMessage[]>(() => initialPlaybackMessages(module.name));

  useEffect(() => {
    let active = true;
    setSession(null);
    setSessionLoading(true);
    setMessages(initialPlaybackMessages(module.name));
    void startRealtimePlaybackSession({ storyId: story.id, moduleId: module.id })
      .then((nextSession) => {
        if (!active) return;
        setSession(nextSession);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setSession({
          sessionId: "local-runtime",
          provider: "stub",
          storyId: story.id,
          moduleId: module.id,
          expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
          fallbackReason: caught instanceof Error ? caught.message : String(caught)
        });
      })
      .finally(() => {
        if (active) setSessionLoading(false);
      });
    return () => {
      active = false;
    };
  }, [module.id, module.name, story.id]);

  const nextModule = modules.find((item) => item.order === module.order + 1);
  const previousModule = modules.find((item) => item.order === module.order - 1);
  const moduleDuration = playback.duration || module.audio?.durationSec || 0;
  const percent = moduleDuration ? Math.min(100, Math.round((playback.currentTime / moduleDuration) * 100)) : 0;

  const statusCopy = useMemo(() => {
    if (!module.audio) return `Audio is ${module.status.toLowerCase()}.`;
    if (playback.isPlaying) return `Reading ${formatTimestamp(playback.currentTime)} of ${formatTimestamp(moduleDuration)}.`;
    return "Ready to play.";
  }, [module.audio, module.status, moduleDuration, playback.currentTime, playback.isPlaying]);

  const onUserMessage = (text: string) => {
    const userMessage: PlaybackRailMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      text,
      at: Date.now()
    };
    const assistantMessage: PlaybackRailMessage = {
      id: `assistant-${Date.now()}`,
      role: "assistant",
      text: "I’m on this passage. Tell me what should change.",
      at: Date.now()
    };
    setMessages((current) => [...current, userMessage, assistantMessage]);
  };

  const onTool = (tool: PlaybackToolArgs) => {
    if (tool.name === "pause_narration" && playback.isPlaying) {
      void playback.playPause();
    }
    if (tool.name === "resume_narration" && !playback.isPlaying) {
      if (tool.args.fromTimestampSec !== undefined) playback.seekTo(tool.args.fromTimestampSec);
      void playback.playPause();
    }
    if (tool.name === "seek_to") playback.seekTo(tool.args.timestampSec);
    setMessages((current) => [...current, runLocalPlaybackTool(tool)]);
  };

  return (
    <section className="module-shell" aria-labelledby="module-title">
      <Link to={`/stories/${story.id}`} className="story-back module-back">
        <ArrowLeft size={17} aria-hidden="true" />
        Journey
      </Link>

      <div className="playback-grid">
        <main className="playback-main">
          <div className="playback-main__header">
            <div>
              <p className="eyebrow">Module {module.order}</p>
              <h1 id="module-title">{module.name}</h1>
              <p>{module.summary || "No summary has been written for this module."}</p>
            </div>
            <div className="playback-main__status" aria-label="Playback status">
              <span>{percent}%</span>
              <p>{statusCopy}</p>
            </div>
          </div>

          <div className="orb-stage">
            <RealtimeOrb state={playback.orbState} label="Realtime narrator" />
            <div className="orb-stage__context">
              <span>Realtime layer</span>
              <strong>{session?.provider === "elevenlabs" ? "ElevenLabs agent" : session?.provider === "openai" ? "OpenAI fallback" : "Local tools"}</strong>
              <p>Narration channel active. Scene tools are standing by.</p>
            </div>
          </div>

          {module.audio ? (
            <audio
              ref={playback.audioRef}
              preload="metadata"
              src={module.audio.url}
              onLoadedMetadata={playback.onLoadedMetadata}
              onTimeUpdate={playback.onTimeUpdate}
              onEnded={playback.onEnded}
              onError={playback.onAudioError}
            >
              <a href={module.audio.url}>Open audio</a>
            </audio>
          ) : null}

          <PlayerControls
            module={module}
            currentTime={playback.currentTime}
            duration={playback.duration}
            isPlaying={playback.isPlaying}
            playbackRate={playback.playbackRate}
            canPlay={playback.canPlay}
            onPlayPause={() => void playback.playPause()}
            onSeek={playback.seekTo}
            onRateChange={playback.setPlaybackRate}
          />

          {playback.errorMessage && (
            <div className="module-audio-missing" role="alert">
              <AlertTriangle size={18} aria-hidden="true" />
              {playback.errorMessage}
            </div>
          )}

          <div className="playback-main__lower">
            <Transcription segments={playback.transcript} activeId={playback.activeTranscriptId} onSeek={playback.seekTo} />
            <VoiceModulation
              voiceId={module.voiceParams?.voiceId ?? ""}
              playbackRate={playback.playbackRate}
              onPlaybackRateChange={playback.setPlaybackRate}
              onRequestRegenerate={(style) => onTool({ name: "regenerate_tts", args: { moduleId: module.id, style } })}
            />
          </div>

          <div className="module-nav module-nav--runtime">
            {previousModule ? (
              <Link to={`/stories/${story.id}/modules/${previousModule.id}`}>Previous</Link>
            ) : (
              <span aria-disabled="true">Previous</span>
            )}
            {nextModule ? (
              <Link to={`/stories/${story.id}/modules/${nextModule.id}`}>
                Next <MoveRight size={15} aria-hidden="true" />
              </Link>
            ) : (
              <span aria-disabled="true">Next</span>
            )}
            <span>
              <Clock3 size={15} aria-hidden="true" />
              {moduleDuration ? formatTimestamp(moduleDuration) : "Awaiting audio"}
            </span>
          </div>
        </main>

        <ChatRail
          session={session}
          sessionLoading={sessionLoading}
          messages={messages}
          onMessage={onUserMessage}
          onTool={onTool}
          currentTime={playback.currentTime}
          moduleId={module.id}
        />
      </div>
    </section>
  );
}
