import type { ModuleSpec } from "@narrio/shared";
import { describe, expect, it } from "vitest";
import { buildBridgeWriterPrompt } from "./bridgePrompts.js";
import {
  parseBridgeWriterResponse,
  validateModuleBridges,
  writeModuleBridges
} from "./bridgeWriter.js";

const MODULE_BODY = `# Chapter 3: The Lantern Door

Mira pressed the silver lantern against the sleeping door. Blue sparks ran along the hinges, and the hallway answered with a sound like rain inside a bell.`;

function makeModule(overrides: Partial<ModuleSpec> = {}): ModuleSpec {
  return {
    order: 3,
    name: "The Lantern Door",
    summary: "Mira discovers that the silver lantern can wake the hidden door beneath the old observatory.",
    mood: "neutral",
    characters: ["Mira", "Tobin"],
    startNmdIndex: 200,
    endNmdIndex: 340,
    bodyNmd: MODULE_BODY,
    ...overrides
  };
}

describe("buildBridgeWriterPrompt", () => {
  it("asks for opener style for module 1", () => {
    const prompt = buildBridgeWriterPrompt({
      module: makeModule({ order: 1 }),
      previousModuleSummaries: [],
      storyContext: "A moonlit adventure about courage."
    });

    expect(prompt).toContain("Intro style: story-level opener.");
    expect(prompt).toContain("Do not recap prior events.");
    expect(prompt).toContain("Return strict JSON only");
  });

  it("asks for recap style when prior summaries exist", () => {
    const prompt = buildBridgeWriterPrompt({
      module: makeModule(),
      previousModuleSummaries: [
        "Mira found a map in the observatory.",
        "Tobin admitted the stars had been moving out of order."
      ],
      storyContext: "A moonlit adventure about courage."
    });

    expect(prompt).toContain("Intro style: recap.");
    expect(prompt).toContain("1. Mira found a map");
    expect(prompt).toContain("2. Tobin admitted");
  });
});

describe("parseBridgeWriterResponse", () => {
  it("parses strict JSON and fenced JSON", () => {
    expect(parseBridgeWriterResponse('{"intro":"Hello there.","outro":"Onward now."}')).toEqual({
      intro: "Hello there.",
      outro: "Onward now."
    });
    expect(parseBridgeWriterResponse('```json\n{"intro":"A","outro":"B"}\n```')).toEqual({
      intro: "A",
      outro: "B"
    });
  });

  it("rejects missing bridge fields", () => {
    expect(parseBridgeWriterResponse('{"intro":"Hello"}')).toBeNull();
  });
});

describe("writeModuleBridges", () => {
  it("generates recap-style bridges for a later module", async () => {
    const module = makeModule();
    const result = await writeModuleBridges(
      {
        module,
        previousModuleSummaries: [
          "Mira found a map in the observatory and chose to follow it.",
          "Tobin revealed that the wandering stars were pointing to a sealed door."
        ],
        storyContext: "A moonlit adventure about two friends restoring a lost sky."
      },
      {
        async generate(_prompt) {
          return JSON.stringify({
            intro:
              "Mira and Tobin have followed the observatory map through a sky that will not sit still, and every clue has led them closer to the sealed door. Now their courage is about to meet the lantern's oldest secret.",
            outro:
              "As the hidden passage answers, the friends are left with a choice that feels larger than the observatory itself. What waits beyond the door will decide whether the stars can find their way home."
          });
        }
      }
    );

    expect(result.intro).toContain("Mira");
    expect(result.outro).toContain("beyond the door");
  });

  it("generates opener-style intro for module 1 without recap language", async () => {
    const result = await writeModuleBridges(
      {
        module: makeModule({ order: 1 }),
        previousModuleSummaries: [],
        storyContext: "A moonlit adventure about two friends restoring a lost sky."
      },
      {
        async generate(_prompt) {
          return JSON.stringify({
            intro:
              "Step into a moonlit town where the stars have begun to wander and two curious friends are the only ones watching closely enough to notice. Tonight, a quiet observatory opens the first door to wonder.",
            outro:
              "With the first mystery glowing overhead, the adventure begins to widen beyond one quiet town. The next path will ask whether curiosity is enough when the night starts answering back in voices no one expected."
          });
        }
      }
    );

    expect(result.intro.toLowerCase()).not.toContain("previously");
    expect(result.intro).toContain("Step into");
  });

  it("retries when generated bridges repeat the module body", async () => {
    let attempts = 0;
    const result = await writeModuleBridges(
      {
        module: makeModule(),
        previousModuleSummaries: ["Mira and Tobin followed the observatory map."],
        storyContext: "A moonlit adventure."
      },
      {
        maxAttempts: 2,
        async generate(_prompt) {
          attempts += 1;
          if (attempts === 1) {
            return JSON.stringify({
              intro:
                "Mira and Tobin followed the map, and now Mira pressed the silver lantern against the sleeping door before anything else could happen.",
              outro:
                "The door waits, and their next decision will carry them deeper into the mystery."
            });
          }
          return JSON.stringify({
            intro:
              "Mira and Tobin have followed the observatory map into stranger territory, where every clue points toward a door that should have stayed hidden. Now the lantern must prove whether its light is more than beautiful.",
            outro:
              "When the passage finally stirs, the friends can feel the mystery changing shape around them. The next step will draw them past guessing and into the truth, where every answer may ask something braver in return."
          });
        }
      }
    );

    expect(attempts).toBe(2);
    expect(result.outro).toContain("next step");
  });
});

describe("validateModuleBridges", () => {
  it("rejects later intros that ignore previous summaries", () => {
    const validation = validateModuleBridges(
      {
        module: makeModule(),
        previousModuleSummaries: ["Mira found a map inside the observatory."],
        storyContext: "A moonlit adventure."
      },
      {
        intro:
          "A new chamber waits in silence, full of soft shadows and patient light. The air feels ready for discovery, and every corner seems to hold a question that wants to be answered by whoever dares to step closer.",
        outro:
          "The discovery opens another path, and the next choice will show whether the mystery is inviting them closer or warning them away. Either way, the quiet room has stopped feeling like a place to rest."
      }
    );

    expect(validation.ok).toBe(false);
  });
});
