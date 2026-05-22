import { Play, Plus, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState } from "../components/library/EmptyState.js";
import { formatDuration } from "../components/library/StoryCard.js";
import { StoryRow } from "../components/library/StoryRow.js";
import { useLibrary } from "../hooks/useLibrary.js";
import { deleteLibraryStory, timestampToMillis, type LibraryStory } from "../services/libraryApi.js";
import "./library.css";

export function Library() {
  const { stories, loading, errorMessage, newStoryIds } = useLibrary();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingStoryId, setDeletingStoryId] = useState<string | null>(null);
  const rows = useMemo(() => buildLibraryRows(stories), [stories]);
  const featuredStory = useMemo(() => pickFeaturedStory(stories), [stories]);

  async function handleDeleteStory(story: LibraryStory) {
    setDeleteError(null);
    setDeletingStoryId(story.id);
    try {
      await deleteLibraryStory(story.id);
    } catch (caught) {
      setDeleteError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setDeletingStoryId(null);
    }
  }

  return (
    <section className="library-shell" aria-labelledby="library-title">
      <header className="library-toolbar">
        <div>
          <p className="eyebrow">Library</p>
          <h1 id="library-title">Your stories</h1>
        </div>
        <div className="library-toolbar__actions">
          <Link to="/create" className="library-primary-action">
            <Plus size={15} strokeWidth={2} aria-hidden="true" />
            New story
          </Link>
        </div>
      </header>

      {(errorMessage || deleteError) && (
        <div className="library-alert" role="alert">
          <RefreshCw size={16} aria-hidden="true" />
          <span>{errorMessage ?? deleteError}</span>
        </div>
      )}

      {loading ? (
        <LibrarySkeleton />
      ) : stories.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          {featuredStory && <LibraryFeature story={featuredStory} />}
          {rows.continueListening.length > 0 && (
            <StoryRow
              id="continue-listening"
              title="Continue listening"
              stories={rows.continueListening}
              newStoryIds={newStoryIds}
              deletingStoryId={deletingStoryId}
              onDeleteStory={handleDeleteStory}
            />
          )}
          {rows.ready.length > 0 && (
            <StoryRow
              id="ready-now"
              title="Ready"
              stories={rows.ready}
              newStoryIds={newStoryIds}
              deletingStoryId={deletingStoryId}
              onDeleteStory={handleDeleteStory}
            />
          )}
          {rows.building.length > 0 && (
            <StoryRow
              id="building"
              title="Building"
              stories={rows.building}
              newStoryIds={newStoryIds}
              deletingStoryId={deletingStoryId}
              onDeleteStory={handleDeleteStory}
            />
          )}
          {rows.failed.length > 0 && (
            <StoryRow
              id="needs-attention"
              title="Needs attention"
              stories={rows.failed}
              newStoryIds={newStoryIds}
              deletingStoryId={deletingStoryId}
              onDeleteStory={handleDeleteStory}
            />
          )}
          <StoryRow
            id="all-stories"
            title="All stories"
            stories={rows.all}
            newStoryIds={newStoryIds}
            deletingStoryId={deletingStoryId}
            onDeleteStory={handleDeleteStory}
          />
        </>
      )}
    </section>
  );
}

function LibraryFeature({ story }: { story: LibraryStory }) {
  return (
    <section className="library-feature" aria-labelledby="library-feature-title">
      <div className="library-feature__media" aria-hidden="true">
        {story.coverImageUrl ? (
          <img src={story.coverImageUrl} alt="" />
        ) : (
          <div className="library-feature__fallback">{initialFor(story.title)}</div>
        )}
      </div>

      <div className="library-feature__shade" aria-hidden="true" />

      <div className="library-feature__content">
        <p className="library-feature__kicker">{featureStatus(story)}</p>
        <h2 id="library-feature-title">{story.title || "Untitled story"}</h2>
        <p>{story.synopsis || "Open the journey to inspect modules, narration, and playback readiness."}</p>
        <div className="library-feature__facts" aria-label="Story details">
          <span>{formatDuration(story.estimatedDurationSec)}</span>
          <span>{story.moduleCount || 0} modules</span>
          <span>{story.source === "import" ? "Imported" : "Created"}</span>
        </div>
        <div className="library-feature__actions">
          <Link to={`/stories/${story.id}`} className="library-feature__primary">
            <Play size={16} fill="currentColor" strokeWidth={0} aria-hidden="true" />
            Open journey
          </Link>
          <Link to="/create" className="library-feature__secondary">
            New story
          </Link>
        </div>
      </div>
    </section>
  );
}

function buildLibraryRows(stories: LibraryStory[]) {
  const continueListening = stories
    .filter((story) => story.progress || story.lastPlayedAt)
    .sort((left, right) => timestampToMillis(right.lastPlayedAt) - timestampToMillis(left.lastPlayedAt));

  return {
    continueListening,
    ready: stories.filter((story) => story.status === "READY"),
    building: stories.filter((story) => story.status === "DRAFT" || story.status === "MODULARIZING"),
    failed: stories.filter((story) => story.status === "FAILED"),
    all: stories
  };
}

function pickFeaturedStory(stories: LibraryStory[]): LibraryStory | null {
  return [...stories].sort((left, right) => {
    const leftScore =
      (left.progress ? 3_000_000_000_000 : 0) +
      (left.status === "READY" ? 2_000_000_000_000 : 0) +
      timestampToMillis(left.lastPlayedAt) +
      timestampToMillis(left.updatedAt);
    const rightScore =
      (right.progress ? 3_000_000_000_000 : 0) +
      (right.status === "READY" ? 2_000_000_000_000 : 0) +
      timestampToMillis(right.lastPlayedAt) +
      timestampToMillis(right.updatedAt);
    return rightScore - leftScore;
  })[0] ?? null;
}

function featureStatus(story: LibraryStory): string {
  if (story.progress) return "Continue listening";
  if (story.status === "READY") return "Ready to play";
  if (story.status === "MODULARIZING" || story.status === "DRAFT") return "Building";
  if (story.status === "FAILED") return "Needs attention";
  return "In library";
}

function initialFor(title: string): string {
  return title.trim().match(/[A-Za-z0-9]/u)?.[0]?.toUpperCase() ?? "N";
}

function LibrarySkeleton() {
  return (
    <div className="library-loading" aria-label="Loading stories">
      {Array.from({ length: 5 }).map((_, index) => (
        <span key={index} />
      ))}
    </div>
  );
}
