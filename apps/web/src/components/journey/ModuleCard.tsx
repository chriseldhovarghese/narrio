import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  LoaderCircle,
  Play,
  RefreshCcw,
  UsersRound,
  type LucideIcon
} from "lucide-react";
import { Link } from "react-router-dom";
import { formatDuration } from "../library/StoryCard.js";
import type { JourneyModule } from "../../services/storyApi.js";

interface ModuleCardProps {
  storyId: string;
  module: JourneyModule;
  active?: boolean;
}

const STATUS_META: Record<JourneyModule["status"], { label: string; icon: LucideIcon }> = {
  PENDING: { label: "Queued", icon: Clock3 },
  RENDERING: { label: "Rendering", icon: LoaderCircle },
  READY: { label: "Ready", icon: CheckCircle2 },
  STALE: { label: "Retry needed", icon: RefreshCcw },
  FAILED: { label: "Failed", icon: AlertTriangle }
};

export function ModuleCard({ storyId, module, active = false }: ModuleCardProps) {
  const playable = module.status === "READY" && Boolean(module.audio?.url);
  const status = playable ? STATUS_META.READY : STATUS_META[module.status];
  const StatusIcon = status.icon;
  const content = (
    <>
      <div className="module-card__number">Module {module.order}</div>
      <div className="module-card__topline">
        <span className={`module-status module-status--${module.status.toLowerCase()}`}>
          <StatusIcon size={14} aria-hidden="true" />
          {status.label}
        </span>
        {playable && (
          <span className="module-card__play">
            <Play size={14} fill="currentColor" aria-hidden="true" />
          </span>
        )}
      </div>

      <h3>{module.name}</h3>
      <p>{module.summary || "No summary has been written for this module."}</p>

      <div className="module-card__facts">
        <span>
          <Clock3 size={14} aria-hidden="true" />
          {module.audio ? formatDuration(module.audio.durationSec) : "Awaiting audio"}
        </span>
        {module.characters.length > 0 && (
          <span>
            <UsersRound size={14} aria-hidden="true" />
            {module.characters.slice(0, 2).join(", ")}
          </span>
        )}
      </div>

      {module.errorMessage && <p className="module-card__error">{module.errorMessage}</p>}
    </>
  );

  const className = [
    "module-card",
    `module-card--${module.mood}`,
    active ? "module-card--active" : "",
    playable ? "module-card--playable" : ""
  ]
    .filter(Boolean)
    .join(" ");

  if (playable) {
    return (
      <Link className={className} to={`/stories/${storyId}/modules/${module.id}`}>
        {content}
      </Link>
    );
  }

  return <article className={className}>{content}</article>;
}
