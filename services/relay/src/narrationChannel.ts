import type { RelayClientEvent } from "@narrio/shared";

export function isNarrationEvent(event: RelayClientEvent) {
  return event.type.startsWith("narration.");
}
