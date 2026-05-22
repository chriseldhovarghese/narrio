import type { TranscriptSegment } from "../../hooks/useModulePlayback.js";
import { formatTimestamp } from "./time.js";

interface TranscriptionProps {
  segments: TranscriptSegment[];
  activeId: string | null;
  onSeek: (timeSec: number) => void;
}

export function Transcription({ segments, activeId, onSeek }: TranscriptionProps) {
  if (segments.length === 0) {
    return (
      <div className="transcript-panel transcript-panel--empty" role="status">
        Transcript will appear when narration text is available.
      </div>
    );
  }

  return (
    <div className="transcript-panel" aria-label="Module transcript">
      {segments.map((segment) => (
        <button
          key={segment.id}
          type="button"
          className={segment.id === activeId ? "transcript-line transcript-line--active" : "transcript-line"}
          onClick={() => onSeek(segment.startSec)}
        >
          <span className="transcript-line__time">{formatTimestamp(segment.startSec)}</span>
          <span className="transcript-line__text">{segment.text}</span>
        </button>
      ))}
    </div>
  );
}
