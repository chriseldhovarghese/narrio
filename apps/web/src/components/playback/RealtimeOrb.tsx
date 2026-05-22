import type { RealtimeOrbState } from "@narrio/shared";

interface RealtimeOrbProps {
  state: RealtimeOrbState;
  label: string;
}

const STATE_COPY: Record<RealtimeOrbState, string> = {
  idle: "Idle",
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Speaking",
  narrating: "Narrating",
  error: "Needs attention"
};

export function RealtimeOrb({ state, label }: RealtimeOrbProps) {
  return (
    <div className={`realtime-orb realtime-orb--${state}`} aria-label={`${label}: ${STATE_COPY[state]}`}>
      <span className="realtime-orb__halo" aria-hidden="true" />
      <span className="realtime-orb__core" aria-hidden="true" />
      <span className="realtime-orb__caption">{STATE_COPY[state]}</span>
    </div>
  );
}
