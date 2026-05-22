import type { LibraryStory } from "../../services/libraryApi.js";
import { StoryCard } from "./StoryCard.js";

interface StoryRowProps {
  id: string;
  title: string;
  stories: LibraryStory[];
  newStoryIds: ReadonlySet<string>;
  deletingStoryId?: string | null;
  onDeleteStory?: (story: LibraryStory) => Promise<void>;
}

export function StoryRow({
  id,
  title,
  stories,
  newStoryIds,
  deletingStoryId,
  onDeleteStory
}: StoryRowProps) {
  if (stories.length === 0) return null;

  return (
    <section className="library-row" aria-labelledby={`${id}-title`}>
      <header className="library-row__header">
        <h2 id={`${id}-title`}>{title}</h2>
        <span>{stories.length} {stories.length === 1 ? "title" : "titles"}</span>
      </header>
      <div className="library-row__scroller" role="list">
        {stories.map((story) => (
          <div className="library-row__item" role="listitem" key={story.id}>
            <StoryCard
              story={story}
              highlightNew={newStoryIds.has(story.id)}
              deleting={deletingStoryId === story.id}
              {...(onDeleteStory ? { onDelete: onDeleteStory } : {})}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
