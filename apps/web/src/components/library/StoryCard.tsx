import { Clock3, Layers3, Play, Sparkles, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { timestampToDate, type LibraryStory } from "../../services/libraryApi.js";
import { NewCardGlow } from "./NewCardGlow.js";

interface StoryCardProps {
  story: LibraryStory;
  highlightNew?: boolean;
  deleting?: boolean;
  onDelete?: (story: LibraryStory) => Promise<void>;
}

const STATUS_LABELS: Record<LibraryStory["status"], string> = {
  DRAFT: "Draft",
  MODULARIZING: "Building",
  READY: "Ready",
  FAILED: "Needs attention",
  ARCHIVED: "Archived"
};

export function StoryCard({ story, highlightNew = false, deleting = false, onDelete }: StoryCardProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const progressPercent = getProgressPercent(story);
  const createdAt = timestampToDate(story.createdAt);

  return (
    <article className="story-card-wrap">
      <Link className="story-card" to={`/stories/${story.id}`} aria-label={`Open ${story.title}`}>
      {highlightNew && <NewCardGlow />}
      <div className="story-card__cover" aria-hidden="true">
        {story.coverImageUrl ? (
          <img src={story.coverImageUrl} alt="" loading="lazy" />
        ) : (
          <div className="story-card__fallback">{initialFor(story.title)}</div>
        )}
        {story.status === "READY" && (
          <span className="story-card__play">
            <Play size={16} fill="currentColor" aria-hidden="true" />
          </span>
        )}
      </div>

      <div className="story-card__body">
        <div className="story-card__meta">
          <span className={`story-status story-status--${story.status.toLowerCase()}`}>
            {STATUS_LABELS[story.status]}
          </span>
          {highlightNew && (
            <span className="story-card__new">
              <Sparkles size={13} aria-hidden="true" />
              New
            </span>
          )}
        </div>
        <h3>{story.title}</h3>
        <p>{story.synopsis}</p>
        <div className="story-card__facts" aria-label="Story details">
          <span>
            <Clock3 size={14} aria-hidden="true" />
            {formatDuration(story.estimatedDurationSec)}
          </span>
          <span>
            <Layers3 size={14} aria-hidden="true" />
            {formatModules(story.moduleCount)}
          </span>
        </div>
        {story.tags.length > 0 && (
          <div className="story-card__tags" aria-label="Tags">
            {story.tags.slice(0, 2).map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        )}
        {progressPercent > 0 && (
          <div className="story-card__progress" aria-label={`${Math.round(progressPercent)} percent listened`}>
            <span style={{ width: `${progressPercent}%` }} />
          </div>
        )}
        <span className="story-card__date">{createdAt ? formatRelativeDate(createdAt) : "Recently added"}</span>
      </div>
      </Link>
      {onDelete && (
        <div className={confirmingDelete ? "story-delete story-delete--confirm" : "story-delete"}>
          {confirmingDelete ? (
            <>
              <button
                type="button"
                className="story-delete__cancel"
                disabled={deleting}
                onClick={() => setConfirmingDelete(false)}
                aria-label={`Cancel deleting ${story.title}`}
                title="Cancel"
              >
                <X size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="story-delete__confirm"
                disabled={deleting}
                onClick={() => {
                  void onDelete(story).finally(() => setConfirmingDelete(false));
                }}
              >
                {deleting ? "Deleting" : "Delete"}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="story-delete__trigger"
              disabled={deleting}
              onClick={() => setConfirmingDelete(true)}
              aria-label={`Delete ${story.title}`}
              title="Delete"
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </article>
  );
}

export function formatDuration(durationSec: number): string {
  if (durationSec <= 0) return "Queued";
  const minutes = Math.max(1, Math.round(durationSec / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return remaining > 0 ? `${hours} hr ${remaining} min` : `${hours} hr`;
}

function getProgressPercent(story: LibraryStory): number {
  if (!story.progress || story.estimatedDurationSec <= 0) return 0;
  return Math.max(4, Math.min(100, (story.progress.positionSec / story.estimatedDurationSec) * 100));
}

function formatModules(moduleCount: number): string {
  if (moduleCount <= 0) return "No modules";
  return moduleCount === 1 ? "1 module" : `${moduleCount} modules`;
}

function formatRelativeDate(date: Date): string {
  const days = Math.round((Date.now() - date.getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
}

function initialFor(title: string): string {
  return title.trim().match(/[A-Za-z0-9]/u)?.[0]?.toUpperCase() ?? "N";
}
