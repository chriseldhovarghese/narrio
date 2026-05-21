import { describe, expect, it } from "vitest";
import { extractTitleSynopsis } from "./extractTitleSynopsis.js";

const sampleNmd = `---
title: The Moonlit Oven
author: Narrio
ageRange: 5-7
defaultVoice: narrator-warm
defaultPace: 1
defaultMood: cozy
tags: kitchen, science story
synopsis: A robot learns the patient science of baking.
---

# Warm Coils
{mood: cozy}

Pip watched the oven glow and learned how hot air moved around the tray.`;

describe("extractTitleSynopsis", () => {
  it("extracts title, synopsis, tags, mood, and age range from NMD", () => {
    const metadata = extractTitleSynopsis(sampleNmd);

    expect(metadata.title).toBe("The Moonlit Oven");
    expect(metadata.synopsis).toBe("A robot learns the patient science of baking.");
    expect(metadata.tags).toContain("kitchen");
    expect(metadata.tags).toContain("science-story");
    expect(metadata.mood).toBe("cozy");
    expect(metadata.ageRange).toBe("5-7");
  });

  it("falls back to a body synopsis when optional fields are missing", () => {
    const metadata = extractTitleSynopsis(
      `---
title: Ember Finds A Map
author: Narrio
ageRange: 9-12
defaultVoice: narrator-warm
defaultPace: 1
defaultMood: dramatic
---

# The First Mark

Ember discovered a silver mark on the cave wall and followed it into the rain.`
    );

    expect(metadata.title).toBe("Ember Finds A Map");
    expect(metadata.synopsis).toContain("Ember discovered");
    expect(metadata.mood).toBe("dramatic");
    expect(metadata.ageRange).toBe("9-12");
  });
});
