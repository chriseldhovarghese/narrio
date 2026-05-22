import type { RealtimeToolDef } from "@narrio/shared";

const noArgs = {
  type: "object",
  properties: {},
  additionalProperties: false
} as const;

export const playbackToolDefs: RealtimeToolDef[] = [
  {
    name: "pause_narration",
    description: "Pause current narration and keep the realtime assistant active.",
    parametersSchema: {
      type: "object",
      properties: {
        reason: { type: "string" }
      },
      additionalProperties: false
    }
  },
  {
    name: "resume_narration",
    description: "Resume narration from the current or requested timestamp.",
    parametersSchema: {
      type: "object",
      properties: {
        fromTimestampSec: { type: "number", minimum: 0 }
      },
      additionalProperties: false
    }
  },
  {
    name: "seek_to",
    description: "Seek the module player to an exact timestamp in seconds.",
    parametersSchema: {
      type: "object",
      properties: {
        timestampSec: { type: "number", minimum: 0 }
      },
      required: ["timestampSec"],
      additionalProperties: false
    }
  },
  {
    name: "next_module",
    description: "Move to the next module, optionally asking the backend to render ahead.",
    parametersSchema: {
      type: "object",
      properties: {
        ensureReady: { type: "boolean" }
      },
      additionalProperties: false
    }
  },
  {
    name: "previous_module",
    description: "Move to the previous module.",
    parametersSchema: {
      type: "object",
      properties: {
        ensureReady: { type: "boolean" }
      },
      additionalProperties: false
    }
  },
  {
    name: "inject_aside",
    description: "Speak a temporary aside without changing the canonical module.",
    parametersSchema: {
      type: "object",
      properties: {
        text: { type: "string", minLength: 1 },
        voiceId: { type: "string" }
      },
      required: ["text"],
      additionalProperties: false
    }
  },
  {
    name: "rewrite_module_body",
    description: "Rewrite a module body from a natural-language instruction.",
    parametersSchema: {
      type: "object",
      properties: {
        moduleId: { type: "string", minLength: 1 },
        instruction: { type: "string", minLength: 1 },
        scope: { type: "string", enum: ["module", "story"] }
      },
      required: ["moduleId", "instruction"],
      additionalProperties: false
    }
  },
  {
    name: "regenerate_tts",
    description: "Regenerate module narration with requested voice, pace, or style.",
    parametersSchema: {
      type: "object",
      properties: {
        moduleId: { type: "string", minLength: 1 },
        voiceId: { type: "string" },
        paceMultiplier: { type: "number", minimum: 0.7, maximum: 1.5 },
        style: { type: "string" }
      },
      required: ["moduleId"],
      additionalProperties: false
    }
  },
  {
    name: "regenerate_paragraph",
    description: "Rewrite a single paragraph and request a partial narration update.",
    parametersSchema: {
      type: "object",
      properties: {
        moduleId: { type: "string", minLength: 1 },
        paragraphIndex: { type: "number", minimum: 0 },
        instruction: { type: "string", minLength: 1 }
      },
      required: ["moduleId", "paragraphIndex", "instruction"],
      additionalProperties: false
    }
  },
  {
    name: "answer_inline",
    description: "Answer a user question in the assistant rail without changing narration.",
    parametersSchema: {
      ...noArgs,
      properties: {
        question: { type: "string", minLength: 1 },
        answer: { type: "string", minLength: 1 }
      },
      required: ["question", "answer"]
    }
  }
];

export function getPlaybackToolDef(name: RealtimeToolDef["name"]): RealtimeToolDef | undefined {
  return playbackToolDefs.find((tool) => tool.name === name);
}
