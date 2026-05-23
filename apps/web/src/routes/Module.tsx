import { AlertTriangle, ArrowLeft, Clock3, LoaderCircle, MoveRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PlayerControls } from "../components/playback/PlayerControls.js";
import { Transcription } from "../components/playback/Transcription.js";
import { VoiceAgentOrb } from "../components/playback/VoiceAgentOrb.js";
import { formatTimestamp } from "../components/playback/time.js";
import { useModulePlayback } from "../hooks/useModulePlayback.js";
import { useStory } from "../hooks/useStory.js";
import {
  startRealtimePlaybackSession,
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

  useEffect(() => {
    let active = true;
    setSession(null);
    setSessionLoading(true);
    void startRealtimePlaybackSession({ storyId: story.id, moduleId: module.id })
      .then((nextSession) => {
        if (active) setSession(nextSession);
      })
      .catch(() => {
        if (!active) return;
        setSession({
          sessionId: "local-runtime",
          provider: "stub",
          storyId: story.id,
          moduleId: module.id,
          expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString()
        });
      })
      .finally(() => {
        if (active) setSessionLoading(false);
      });
    return () => {
      active = false;
    };
  }, [module.id, story.id]);

  const nextModule = modules.find((item) => item.order === module.order + 1);
  const previousModule = modules.find((item) => item.order === module.order - 1);
  const moduleDuration = playback.duration || module.audio?.durationSec || 0;
  const percent = moduleDuration ? Math.min(100, Math.round((playback.currentTime / moduleDuration) * 100)) : 0;
  const moduleContext = useMemo(
    () => buildModuleRealtimeContext({ story, module, modules }),
    [module, modules, story]
  );

  const statusCopy = useMemo(() => {
    if (!module.audio) return `Audio is ${module.status.toLowerCase()}.`;
    if (playback.isPlaying) return `${formatTimestamp(playback.currentTime)} / ${formatTimestamp(moduleDuration)}`;
    return moduleDuration ? formatTimestamp(moduleDuration) : "Ready";
  }, [module.audio, module.status, moduleDuration, playback.currentTime, playback.isPlaying]);

  return (
    <section className="module-shell" aria-labelledby="module-title">
      <Link to={`/stories/${story.id}`} className="story-back module-back">
        <ArrowLeft size={17} aria-hidden="true" />
        Journey
      </Link>

      <div className="playback-grid">
        <main className="playback-main">
          <div className="playback-main__voice-agent" aria-label="Realtime voice guide">
            <VoiceAgentOrb
              session={session}
              sessionLoading={sessionLoading}
              moduleContext={moduleContext}
              voiceId={module.voiceParams?.voiceId}
            />
          </div>

          <div className="playback-main__header">
            <div>
              <p className="eyebrow">Module {module.order}</p>
              <h1 id="module-title">{module.name}</h1>
              <p>{module.summary || "No summary has been written for this module."}</p>
            </div>

            <div className="playback-main__right">
              <div className="playback-main__status" aria-label="Playback status">
                <span>{percent}%</span>
                <p>{statusCopy}</p>
              </div>
            </div>
          </div>

          {module.audio && playback.audioSrc ? (
            <audio
              ref={playback.audioRef}
              preload="metadata"
              src={playback.audioSrc}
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
      </div>
    </section>
  );
}

function buildModuleRealtimeContext({
  story,
  module,
  modules
}: {
  story: NonNullable<ReturnType<typeof useStory>["story"]>;
  module: NonNullable<ReturnType<typeof useStory>["modules"][number]>;
  modules: ReturnType<typeof useStory>["modules"];
}): string {
  const previousModule = modules.find((item) => item.order === module.order - 1);
  const nextModule = modules.find((item) => item.order === module.order + 1);
  const lines = [
    `Story title: ${story.title}`,
    `Story synopsis: ${story.synopsis || "No synopsis available."}`,
    `Active module: ${module.name}`,
    `Module order: ${module.order} of ${modules.length}`,
    `Module summary: ${module.summary || "No summary available."}`,
    `Mood: ${module.mood}`,
    `Characters: ${module.characters.length ? module.characters.join(", ") : "No named characters listed."}`,
    previousModule ? `Previous module: ${previousModule.name} - ${previousModule.summary}` : "Previous module: none",
    nextModule ? `Next module: ${nextModule.name} - ${nextModule.summary}` : "Next module: none",
    module.bridges?.intro ? `Intro bridge: ${module.bridges.intro}` : "",
    module.bridges?.outro ? `Outro bridge: ${module.bridges.outro}` : "",
    "",
    "Active module text:",
    module.bodyNmd || module.ssmlScript || "No module body is available."
  ].filter(Boolean);
  return clampContext(lines.join("\n"), 14000);
}

function clampContext(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, Math.max(0, maxLength - 96))}\n[Context clipped for realtime voice session.]`;
}
