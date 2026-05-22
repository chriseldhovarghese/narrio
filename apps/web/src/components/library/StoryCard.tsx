import { motion } from "framer-motion";
import { Play, Trash2, X } from "lucide-react";
import { memo, useState } from "react";
import { Link } from "react-router-dom";
import { type LibraryStory } from "../../services/libraryApi.js";
import { NewCardGlow } from "./NewCardGlow.js";

interface StoryCardProps {
  story: LibraryStory;
  highlightNew?: boolean;
  deleting?: boolean;
  onDelete?: (story: LibraryStory) => Promise<void>;
}

function StoryCardImpl({ story, highlightNew = false, deleting = false, onDelete }: StoryCardProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const showBuilding = story.status === "MODULARIZING" || story.status === "DRAFT";
  const needsAttention = story.status === "FAILED";
  const statusClass = `library-card library-card--${story.status.toLowerCase()}`;

  return (
    <motion.article
      className={statusClass}
      whileHover={{ y: -4 }}
      transition={{ type: "spring", stiffness: 220, damping: 22 }}
    >
      <Link className="library-card__link" to={`/stories/${story.id}`} aria-label={`Open ${story.title}`}>
        {highlightNew && <NewCardGlow />}
        <div className="library-card__cover">
          {story.coverImageUrl ? (
            <img className="library-card__image" src={story.coverImageUrl} alt="" loading="lazy" />
          ) : (
            <div className="library-card__fallback" aria-hidden="true">
              {initialFor(story.title)}
            </div>
          )}

          <div className="library-card__shade" aria-hidden="true" />
          <div className="library-card__topline" aria-hidden="true">
            <span>{statusLabel(story)}</span>
            <span>{formatDuration(story.estimatedDurationSec)}</span>
          </div>

          <div className="library-card__overlay">
            {story.status === "READY" && (
              <span className="library-card__play" aria-hidden="true">
                <Play size={14} fill="currentColor" strokeWidth={0} aria-hidden="true" />
              </span>
            )}
          </div>

          {(showBuilding || needsAttention) && (
            <span
              className={
                needsAttention
                  ? "library-card__pulse library-card__pulse--danger"
                  : "library-card__pulse"
              }
              aria-hidden="true"
            />
          )}
        </div>

        <div className="library-card__meta">
          <h3 className="library-card__title">{story.title || "Untitled story"}</h3>
          <p className="library-card__sub">{subForStory(story)}</p>
        </div>
      </Link>

      {onDelete && (
        <div className={confirmingDelete ? "library-card__del library-card__del--confirm" : "library-card__del"}>
          {confirmingDelete ? (
            <>
              <button
                type="button"
                className="library-card__del-cancel"
                disabled={deleting}
                onClick={() => setConfirmingDelete(false)}
                aria-label={`Cancel deleting ${story.title}`}
              >
                <X size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="library-card__del-confirm"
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
              className="library-card__del-trigger"
              disabled={deleting}
              onClick={() => setConfirmingDelete(true)}
              aria-label={`Delete ${story.title}`}
              title="Delete"
            >
              <Trash2 size={12} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </motion.article>
  );
}

export const StoryCard = memo(StoryCardImpl);

export function formatDuration(durationSec: number): string {
  if (durationSec <= 0) return "Queued";
  const minutes = Math.max(1, Math.round(durationSec / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return remaining > 0 ? `${hours} hr ${remaining} min` : `${hours} hr`;
}

function subForStory(story: LibraryStory): string {
  if (story.status === "MODULARIZING") return "Building...";
  if (story.status === "DRAFT") return "Draft";
  if (story.status === "FAILED") return "Needs attention";
  if (story.status === "ARCHIVED") return "Archived";
  if (story.estimatedDurationSec > 0) return formatDuration(story.estimatedDurationSec);
  return "Ready";
}

function statusLabel(story: LibraryStory): string {
  if (story.status === "MODULARIZING" || story.status === "DRAFT") return "Building";
  if (story.status === "FAILED") return "Failed";
  if (story.status === "ARCHIVED") return "Archived";
  return story.source === "import" ? "Imported" : "Ready";
}

function initialFor(title: string): string {
  return title.trim().match(/[A-Za-z0-9]/u)?.[0]?.toUpperCase() ?? "N";
}
