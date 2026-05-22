import { Plus, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState } from "../components/library/EmptyState.js";
import { StoryRow } from "../components/library/StoryRow.js";
import { useLibrary } from "../hooks/useLibrary.js";
import { deleteLibraryStory, timestampToMillis, type LibraryStory } from "../services/libraryApi.js";
import "./library.css";

export function Library() {
  const { stories, loading, errorMessage, newStoryIds } = useLibrary();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingStoryId, setDeletingStoryId] = useState<string | null>(null);
  const rows = useMemo(() => buildLibraryRows(stories), [stories]);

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

function LibrarySkeleton() {
  return (
    <div className="library-loading" aria-label="Loading stories">
      {Array.from({ length: 5 }).map((_, index) => (
        <span key={index} />
      ))}
    </div>
  );
}
