import { AlertTriangle, ArrowLeft, Clock3, LoaderCircle } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { formatDuration } from "../components/library/StoryCard.js";
import { useStory } from "../hooks/useStory.js";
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

  const nextModule = modules.find((item) => item.order === module.order + 1 && item.status === "READY" && item.audio);
  const previousModule = modules.find((item) => item.order === module.order - 1 && item.status === "READY" && item.audio);

  return (
    <section className="module-shell" aria-labelledby="module-title">
      <Link to={`/stories/${story.id}`} className="story-back">
        <ArrowLeft size={17} aria-hidden="true" />
        Journey
      </Link>

      <div className="module-stage">
        <div className="module-stage__main">
          <p className="eyebrow">Module {module.order}</p>
          <h1 id="module-title">{module.name}</h1>
          <p>{module.summary || "No summary has been written for this module."}</p>

          {module.audio ? (
            <audio className="module-player" controls src={module.audio.url}>
              <a href={module.audio.url}>Open audio</a>
            </audio>
          ) : (
            <div className="module-audio-missing" role="status">
              <AlertTriangle size={18} aria-hidden="true" />
              Module audio is not ready. Current status: {module.status}.
            </div>
          )}

          <div className="module-nav">
            {previousModule ? (
              <Link to={`/stories/${story.id}/modules/${previousModule.id}`}>Previous</Link>
            ) : (
              <span aria-disabled="true">Previous</span>
            )}
            {nextModule ? (
              <Link to={`/stories/${story.id}/modules/${nextModule.id}`}>Next</Link>
            ) : (
              <span aria-disabled="true">Next</span>
            )}
          </div>
        </div>

        <aside className="module-stage__rail">
          <p className="eyebrow">Playback</p>
          <h2>{story.title}</h2>
          <div className="module-facts">
            <span>
              <Clock3 size={15} aria-hidden="true" />
              {module.audio ? formatDuration(module.audio.durationSec) : "Awaiting audio"}
            </span>
            <span>{module.status}</span>
            <span>{module.voiceParams?.voiceId ?? "Default voice"}</span>
          </div>
          {module.bridges && (
            <div className="module-bridges">
              <h3>Bridge copy</h3>
              <p>{module.bridges.intro}</p>
              <p>{module.bridges.outro}</p>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
