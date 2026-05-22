import { Map } from "lucide-react";
import { ModuleCard } from "./ModuleCard.js";
import type { JourneyModule, JourneyStory } from "../../services/storyApi.js";

interface TimelineProps {
  story: JourneyStory;
  modules: JourneyModule[];
}

export function Timeline({ story, modules }: TimelineProps) {
  const readyCount = modules.filter((module) => module.status === "READY" && module.audio).length;

  if (modules.length === 0) {
    return (
      <section className="journey-empty" aria-labelledby="journey-empty-title">
        <Map size={28} aria-hidden="true" />
        <h2 id="journey-empty-title">No modules available</h2>
        <p>The modular pipeline has not written module documents for this story yet.</p>
      </section>
    );
  }

  return (
    <section className="journey-timeline" aria-labelledby="journey-timeline-title">
      <header className="journey-timeline__header">
        <div>
          <p className="eyebrow">Map</p>
          <h2 id="journey-timeline-title">Module timeline</h2>
        </div>
        <span>{readyCount} ready</span>
      </header>

      <div className="timeline-rail" role="list">
        {modules.map((module) => (
          <div className="timeline-rail__item" role="listitem" key={module.id}>
            <ModuleCard
              storyId={story.id}
              module={module}
              active={story.progress?.moduleId === module.id}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
