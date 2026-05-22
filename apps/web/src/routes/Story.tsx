import { AlertTriangle, BookOpen, RefreshCw } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { StoryHeader } from "../components/journey/StoryHeader.js";
import { Timeline } from "../components/journey/Timeline.js";
import { useStory } from "../hooks/useStory.js";
import { retryStoryRendering } from "../services/storyApi.js";
import "./story.css";

export function Story() {
  const { storyId } = useParams();
  const { story, modules, loading, errorMessage } = useStory(storyId);
  const firstReadyModule = modules.find((module) => module.status === "READY" && module.audio) ?? null;
  const failedModules = modules.filter((module) => module.status === "FAILED" || module.status === "STALE").length;
  const [retryState, setRetryState] = useState<
    | { kind: "idle" }
    | { kind: "running" }
    | { kind: "ok"; renderedCount: number }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  const onRetry = async () => {
    if (!storyId) return;
    setRetryState({ kind: "running" });
    try {
      const result = await retryStoryRendering(storyId);
      setRetryState({ kind: "ok", renderedCount: result.renderedCount });
    } catch (caught) {
      setRetryState({
        kind: "error",
        message: caught instanceof Error ? caught.message : String(caught)
      });
    }
  };

  if (loading) {
    return (
      <section className="journey-shell" aria-label="Loading story">
        <JourneySkeleton />
      </section>
    );
  }

  if (errorMessage) {
    return (
      <section className="journey-shell">
        <div className="journey-alert" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      </section>
    );
  }

  if (!story) {
    return (
      <section className="journey-shell">
        <div className="journey-empty journey-empty--full" role="status">
          <BookOpen size={28} aria-hidden="true" />
          <h1>Story not found</h1>
          <p>This story does not exist, or the signed-in user cannot read it.</p>
          <Link to="/library" className="story-hero__action">
            Back to library
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="journey-shell" aria-labelledby="story-title">
      <StoryHeader story={story} modules={modules} firstReadyModule={firstReadyModule} />

      <div className="journey-grid">
        <Timeline story={story} modules={modules} />

        <aside className="journey-status" aria-label="Pipeline status">
          <p className="eyebrow">Pipeline</p>
          <h2>Render state</h2>
          <dl>
            <div>
              <dt>Status</dt>
              <dd>{story.status}</dd>
            </div>
            <div>
              <dt>Modules</dt>
              <dd>{modules.length || story.moduleCount}</dd>
            </div>
            <div>
              <dt>Playable</dt>
              <dd>{modules.filter((module) => module.status === "READY" && module.audio).length}</dd>
            </div>
            <div>
              <dt>Attention</dt>
              <dd>{failedModules}</dd>
            </div>
          </dl>
          {story.status === "MODULARIZING" && (
            <p className="journey-status__note">
              <RefreshCw size={15} aria-hidden="true" />
              Waiting for module rendering to finish.
            </p>
          )}

          {failedModules > 0 && (
            <div className="journey-status__retry">
              <button
                type="button"
                className="story-hero__action story-hero__action--ghost"
                onClick={onRetry}
                disabled={retryState.kind === "running"}
              >
                <RefreshCw size={15} aria-hidden="true" />
                {retryState.kind === "running" ? "Retrying…" : `Retry ${failedModules} module${failedModules === 1 ? "" : "s"}`}
              </button>
              {retryState.kind === "ok" && (
                <p className="journey-status__note">
                  Re-rendered {retryState.renderedCount} module
                  {retryState.renderedCount === 1 ? "" : "s"}.
                </p>
              )}
              {retryState.kind === "error" && (
                <p className="journey-status__note journey-status__note--error" role="alert">
                  <AlertTriangle size={15} aria-hidden="true" />
                  {retryState.message}
                </p>
              )}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

function JourneySkeleton() {
  return (
    <div className="journey-skeleton">
      <span className="journey-skeleton__cover" />
      <div>
        <span className="journey-skeleton__line journey-skeleton__line--short" />
        <span className="journey-skeleton__line journey-skeleton__line--title" />
        <span className="journey-skeleton__line" />
        <span className="journey-skeleton__line" />
      </div>
      <div className="journey-skeleton__cards">
        {Array.from({ length: 4 }).map((_, index) => (
          <span key={index} />
        ))}
      </div>
    </div>
  );
}
