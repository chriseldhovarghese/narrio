import { ArrowLeft, Clock3, Layers3, Play, Radio } from "lucide-react";
import { Link } from "react-router-dom";
import { formatDuration } from "../library/StoryCard.js";
import type { JourneyModule, JourneyStory } from "../../services/storyApi.js";

interface StoryHeaderProps {
  story: JourneyStory;
  modules: JourneyModule[];
  firstReadyModule: JourneyModule | null;
}

export function StoryHeader({ story, modules, firstReadyModule }: StoryHeaderProps) {
  const currentModule = story.progress
    ? modules.find((module) => module.id === story.progress?.moduleId) ?? null
    : null;
  const targetModule = currentModule?.status === "READY" && currentModule.audio ? currentModule : firstReadyModule;
  const readyCount = modules.filter((module) => module.status === "READY" && module.audio).length;
  const progressLabel = currentModule
    ? `${currentModule.name}, ${formatDuration(story.progress?.positionSec ?? 0)} in`
    : `${readyCount} of ${modules.length} modules ready`;

  return (
    <header className="story-hero">
      <Link to="/library" className="story-back">
        <ArrowLeft size={17} aria-hidden="true" />
        Library
      </Link>

      <div className="story-hero__media" aria-hidden="true">
        {story.coverImageUrl ? (
          <img src={story.coverImageUrl} alt="" />
        ) : (
          <span>{initialFor(story.title)}</span>
        )}
      </div>

      <div className="story-hero__copy">
        <p className="eyebrow">Journey</p>
        <h1 id="story-title">{story.title}</h1>
        <p>{story.synopsis || "This story has no synopsis yet."}</p>

        <div className="story-hero__meta" aria-label="Story details">
          <span>
            <Clock3 size={16} aria-hidden="true" />
            {formatDuration(story.estimatedDurationSec)}
          </span>
          <span>
            <Layers3 size={16} aria-hidden="true" />
            {modules.length || story.moduleCount} modules
          </span>
          <span>
            <Radio size={16} aria-hidden="true" />
            {STATUS_LABELS[story.status]}
          </span>
        </div>

        <div className="story-hero__actions">
          {targetModule ? (
            <Link className="story-hero__action" to={`/stories/${story.id}/modules/${targetModule.id}`}>
              <Play size={17} fill="currentColor" aria-hidden="true" />
              {currentModule ? "Resume" : "Play first module"}
            </Link>
          ) : (
            <span className="story-hero__action story-hero__action--disabled" aria-disabled="true">
              <Play size={17} aria-hidden="true" />
              Audio not ready
            </span>
          )}
          <span className="story-hero__progress">{progressLabel}</span>
        </div>
      </div>
    </header>
  );
}

const STATUS_LABELS: Record<JourneyStory["status"], string> = {
  DRAFT: "Draft",
  MODULARIZING: "Building",
  READY: "Ready",
  FAILED: "Failed",
  ARCHIVED: "Archived"
};

function initialFor(title: string): string {
  return title.trim().match(/[A-Za-z0-9]/u)?.[0]?.toUpperCase() ?? "N";
}
