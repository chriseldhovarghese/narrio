import type { ModuleSpec } from "@narrio/shared";

export interface BridgePromptInput {
  module: ModuleSpec;
  previousModuleSummaries: string[];
  storyContext: string;
}

const WORD_COUNT_GUIDANCE = "Each bridge should be concise, preferably 30-60 words.";

export function buildBridgeWriterPrompt(input: BridgePromptInput): string {
  const priorSummaryBlock = input.previousModuleSummaries.length > 0
    ? input.previousModuleSummaries.map((summary, index) => `${index + 1}. ${summary.trim()}`).join("\n")
    : "None. This is the first module.";

  const introStyle = isOpeningModule(input.module, input.previousModuleSummaries)
    ? [
        "Intro style: story-level opener.",
        "- Do not recap prior events.",
        "- Welcome the listener into the story's premise, mood, and opening tension."
      ].join("\n")
    : [
        "Intro style: recap.",
        "- Briefly reconnect the listener to the prior modules using the summaries.",
        "- Set up this module without revealing its body beats."
      ].join("\n");

  return [
    "You are Narrio's Bridge Writer. Generate narration glue for one playable story module.",
    "",
    "Return strict JSON only, with no markdown fence and no extra prose:",
    "{",
    '  "intro": "<intro bridge>",',
    '  "outro": "<outro bridge>"',
    "}",
    "",
    "Hard constraints:",
    `- ${WORD_COUNT_GUIDANCE}`,
    "- The intro must not quote or closely paraphrase the module body.",
    "- The outro must feel like a transition to what comes next, or a gentle closer if the module resolves the story.",
    "- Keep the tone conversational and suitable for spoken narration.",
    "- Open a small curiosity loop or emotional question instead of summarizing blandly.",
    "- Prefer concrete story details over generic phrases like 'adventure awaits' or 'what happens next'.",
    "- Do not mention module numbers, implementation details, JSON, prompts, summaries, or NMD.",
    "- Avoid repeating distinctive phrases from the module body.",
    "",
    introStyle,
    "",
    "Story context:",
    input.storyContext.trim() || "(No story context provided.)",
    "",
    "Previous module summaries:",
    priorSummaryBlock,
    "",
    "Current module:",
    `Name: ${input.module.name}`,
    `Mood: ${input.module.mood}`,
    `Characters: ${input.module.characters.join(", ") || "None listed"}`,
    `Summary: ${input.module.summary}`,
    "",
    "Current module body. Use only to avoid repetition and understand continuity:",
    "```nmd",
    truncateForPrompt(input.module.bodyNmd, 6_000),
    "```",
    "",
    "Respond with strict JSON only."
  ].join("\n");
}

function isOpeningModule(module: ModuleSpec, previousModuleSummaries: string[]): boolean {
  return module.order <= 1 || previousModuleSummaries.length === 0;
}

function truncateForPrompt(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars).trimEnd()}\n\n[truncated]`;
}
