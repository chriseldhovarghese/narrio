import { memo } from "react";

/**
 * Slow-moving mesh-gradient blobs that live behind the entire shell. Plays a
 * "lovable" vibe without being garish — three blobs, soft saturation, big
 * blur, perpetual drift. The blob layer is fixed and pointer-event-none so it
 * never affects scroll perf or hit testing.
 *
 * Hardware-accelerated via transform/opacity only. Memoized so it never
 * re-renders with parent state changes.
 */
function ShellBackdropImpl() {
  return (
    <div className="shell-backdrop" aria-hidden="true">
      <span className="shell-backdrop__blob shell-backdrop__blob--amber" />
      <span className="shell-backdrop__blob shell-backdrop__blob--mint" />
      <span className="shell-backdrop__blob shell-backdrop__blob--rose" />
      <span className="shell-backdrop__grain" />
    </div>
  );
}

export const ShellBackdrop = memo(ShellBackdropImpl);
