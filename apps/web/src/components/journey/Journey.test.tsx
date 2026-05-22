import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { JourneyModule, JourneyStory } from "../../services/storyApi.js";
import { ModuleCard } from "./ModuleCard.js";
import { StoryHeader } from "./StoryHeader.js";
import { Timeline } from "./Timeline.js";

describe("journey components", () => {
  it("renders a story header with a playable module CTA", () => {
    const story = fixtureStory();
    const modules = [fixtureModule({ id: "module-001", status: "READY", audio: fixtureAudio() })];

    const html = renderToString(
      <MemoryRouter>
        <StoryHeader story={story} modules={modules} firstReadyModule={modules[0] ?? null} />
      </MemoryRouter>
    );

    expect(html).toContain(story.title);
    expect(html).toContain(`/stories/${story.id}/modules/module-001`);
    expect(html).toContain("Play first module");
  });

  it("renders timeline module cards and status copy", () => {
    const story = fixtureStory();
    const modules = [
      fixtureModule({ id: "module-001", order: 1, status: "READY", audio: fixtureAudio() }),
      fixtureModule({ id: "module-002", order: 2, status: "RENDERING", audio: null })
    ];

    const html = renderToString(
      <MemoryRouter>
        <Timeline story={story} modules={modules} />
      </MemoryRouter>
    );

    expect(html).toContain("Module timeline");
    expect(html).toContain("The Oven Door");
    expect(html).toContain("Rendering");
  });

  it("does not link modules without ready audio", () => {
    const module = fixtureModule({ status: "STALE", audio: null, errorMessage: "TTS quota exceeded." });
    const html = renderToString(
      <MemoryRouter>
        <ModuleCard storyId="story-fixture" module={module} />
      </MemoryRouter>
    );

    expect(html).not.toContain("href=");
    expect(html).toContain("Retry needed");
    expect(html).toContain("TTS quota exceeded.");
  });
});

function fixtureStory(overrides: Partial<JourneyStory> = {}): JourneyStory {
  return {
    id: "story-fixture",
    uid: "user-fixture",
    title: "The Robot Learns to Bake",
    synopsis: "A kitchen adventure grounded in real oven science.",
    coverImageUrl: "",
    coverStoragePath: null,
    tags: ["science", "warm"],
    mood: "warm",
    ageRange: "7-9",
    status: "READY",
    source: "create",
    jobId: "job-fixture",
    finalNmd: "",
    estimatedDurationSec: 360,
    moduleCount: 2,
    progress: null,
    lastPlayedAt: null,
    createdAt: new Date("2026-05-21T12:00:00.000Z"),
    updatedAt: new Date("2026-05-21T12:00:00.000Z"),
    ...overrides
  };
}

function fixtureModule(overrides: Partial<JourneyModule> = {}): JourneyModule {
  return {
    id: "module-001",
    storyId: "story-fixture",
    order: 1,
    name: "The Oven Door",
    summary: "A small robot learns why heat moves differently through air and metal.",
    mood: "warm",
    characters: ["Mara", "Tin"],
    startNmdIndex: 0,
    endNmdIndex: 120,
    bodyNmd: "Mara opened the oven door.",
    bridges: null,
    ssmlScript: "<speak>Mara opened the oven door.</speak>",
    audio: null,
    status: "PENDING",
    voiceParams: null,
    errorMessage: null,
    createdAt: new Date("2026-05-21T12:00:00.000Z"),
    updatedAt: new Date("2026-05-21T12:00:00.000Z"),
    ...overrides
  };
}

function fixtureAudio(): JourneyModule["audio"] {
  return {
    url: "https://audio.test/story/module.mp3",
    storagePath: "audio/story-fixture/module-001.mp3",
    hash: "hash-fixture",
    durationSec: 128,
    renderedAt: new Date("2026-05-21T12:00:00.000Z")
  };
}
