import { Pause, Play, RotateCcw, SkipBack, SkipForward, Volume2 } from "lucide-react";
import type { CSSProperties } from "react";
import type { JourneyModule } from "../../services/storyApi.js";
import { formatTimestamp } from "./time.js";

interface PlayerControlsProps {
  module: JourneyModule;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  playbackRate: number;
  canPlay: boolean;
  onPlayPause: () => void;
  onSeek: (timeSec: number) => void;
  onRateChange: (rate: number) => void;
}

const RATE_OPTIONS = [0.85, 1, 1.1, 1.25] as const;

export function PlayerControls({
  module,
  currentTime,
  duration,
  isPlaying,
  playbackRate,
  canPlay,
  onPlayPause,
  onSeek,
  onRateChange
}: PlayerControlsProps) {
  const safeDuration = Math.max(1, duration || module.audio?.durationSec || 1);
  const progress = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));

  return (
    <div className="player-console" aria-label="Narration controls">
      <div className="player-console__topline">
        <div>
          <p className="player-console__label">Now reading</p>
          <h2>{module.name}</h2>
        </div>
        <div className="player-console__time">
          {formatTimestamp(currentTime)} / {formatTimestamp(safeDuration)}
        </div>
      </div>

      <div className="player-console__progress">
        <input
          aria-label="Seek narration"
          disabled={!canPlay}
          max={safeDuration}
          min={0}
          onChange={(event) => onSeek(Number(event.currentTarget.value))}
          step={0.1}
          style={{ "--progress": `${progress}%` } as CSSProperties}
          type="range"
          value={Math.min(currentTime, safeDuration)}
        />
      </div>

      <div className="player-console__controls">
        <button type="button" onClick={() => onSeek(Math.max(0, currentTime - 15))} disabled={!canPlay} aria-label="Back 15 seconds">
          <SkipBack size={18} aria-hidden="true" />
        </button>
        <button type="button" className="player-console__primary" onClick={onPlayPause} disabled={!canPlay} aria-label={isPlaying ? "Pause narration" : "Play narration"}>
          {isPlaying ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
        </button>
        <button type="button" onClick={() => onSeek(Math.min(safeDuration, currentTime + 15))} disabled={!canPlay} aria-label="Forward 15 seconds">
          <SkipForward size={18} aria-hidden="true" />
        </button>
        <button type="button" onClick={() => onSeek(0)} disabled={!canPlay} aria-label="Restart module">
          <RotateCcw size={17} aria-hidden="true" />
        </button>
        <span className="player-console__speaker" aria-hidden="true">
          <Volume2 size={17} />
        </span>
      </div>

      <div className="player-console__rates" aria-label="Playback speed">
        {RATE_OPTIONS.map((rate) => (
          <button
            key={rate}
            type="button"
            className={Math.abs(playbackRate - rate) < 0.01 ? "is-active" : ""}
            onClick={() => onRateChange(rate)}
          >
            {rate}x
          </button>
        ))}
      </div>
    </div>
  );
}
