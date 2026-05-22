import { AudioLines, Gauge, Wand2 } from "lucide-react";

interface VoiceModulationProps {
  voiceId: string;
  playbackRate: number;
  onPlaybackRateChange: (rate: number) => void;
  onRequestRegenerate: (style: string) => void;
}

const STYLES = ["warm", "dramatic", "whispered", "calm"] as const;

export function VoiceModulation({
  voiceId,
  playbackRate,
  onPlaybackRateChange,
  onRequestRegenerate
}: VoiceModulationProps) {
  return (
    <section className="voice-panel" aria-label="Voice modulation">
      <div className="voice-panel__header">
        <AudioLines size={17} aria-hidden="true" />
        <span>Voice</span>
      </div>
      <p className="voice-panel__voice">{voiceId || "Default ElevenLabs voice"}</p>

      <label className="voice-panel__slider">
        <span>
          <Gauge size={15} aria-hidden="true" />
          Pace
        </span>
        <input
          aria-label="Narration pace"
          max={1.5}
          min={0.7}
          onChange={(event) => onPlaybackRateChange(Number(event.currentTarget.value))}
          step={0.05}
          type="range"
          value={playbackRate}
        />
        <output>{playbackRate.toFixed(2)}x</output>
      </label>

      <div className="voice-panel__styles">
        {STYLES.map((style) => (
          <button key={style} type="button" onClick={() => onRequestRegenerate(style)}>
            <Wand2 size={14} aria-hidden="true" />
            {style}
          </button>
        ))}
      </div>
    </section>
  );
}
