import type { RelayClientEvent } from "@narrio/shared";

export function isRealtimeAudioEvent(event: RelayClientEvent) {
  return event.type === "realtime.audio";
}
