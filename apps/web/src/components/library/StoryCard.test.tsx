import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { LibraryStory } from "../../services/libraryApi.js";
import { EmptyState } from "./EmptyState.js";
import { StoryCard, formatDuration } from "./StoryCard.js";
import { StoryRow } from "./StoryRow.js";

describe("library components", () => {
  it("renders story cards with the story route and new-story glow", () => {
    const story = fixtureStory({
      id: "story-lighthouse",
      title: "The Lighthouse Under the Bed",
      status: "READY"
    });

    const html = renderToString(
      <MemoryRouter>
        <StoryCard story={story} highlightNew />
      </MemoryRouter>
    );

    expect(html).toContain(story.title);
    expect(html).toContain(`/stories/${story.id}`);
    expect(html).toContain("new-card-glow");
    // Minimal subtitle shows duration when READY + has duration. The legacy
    // status badge has been removed in favor of a single subtitle line.
    expect(html).toContain("9 min");
  });

  it("renders the building subtitle while modularizing", () => {
    const story = fixtureStory({
      id: "story-fog",
      title: "Quiet River, Loud Fog",
      status: "MODULARIZING",
      estimatedDurationSec: 0
    });

    const html = renderToString(
      <MemoryRouter>
        <StoryCard story={story} />
      </MemoryRouter>
    );

    expect(html).toContain("Building");
  });

  it("renders rows and the empty state shell", () => {
    const story = fixtureStory({
      id: "story-orchard",
      title: "Orchard of Clockwork Bees",
      status: "READY"
    });

    const rowHtml = renderToString(
      <MemoryRouter>
        <StoryRow id="test-row" title="Ready now" stories={[story]} newStoryIds={new Set()} />
      </MemoryRouter>
    );
    const emptyHtml = renderToString(
      <MemoryRouter>
        <EmptyState />
      </MemoryRouter>
    );

    expect(rowHtml).toContain("Ready now");
    expect(rowHtml).toContain(story.title);
    expect(emptyHtml).toContain("No cards available");
    expect(emptyHtml).toContain("/create");
  });

  it("formats card durations", () => {
    expect(formatDuration(0)).toBe("Queued");
    expect(formatDuration(540)).toBe("9 min");
    expect(formatDuration(3900)).toBe("1 hr 5 min");
  });
});

function fixtureStory(overrides: Partial<LibraryStory> = {}): LibraryStory {
  return {
    id: "story-fixture",
    uid: "user-fixture",
    title: "Fixture Story",
    synopsis: "A concise fixture story used for component rendering.",
    coverImageUrl: "",
    coverStoragePath: null,
    tags: ["bedtime", "mystery"],
    mood: "bedtime",
    ageRange: "7-9",
    status: "READY",
    source: "create",
    jobId: "job-fixture",
    finalNmd: "",
    estimatedDurationSec: 540,
    moduleCount: 3,
    progress: null,
    lastPlayedAt: null,
    createdAt: new Date("2026-05-21T12:00:00.000Z"),
    updatedAt: new Date("2026-05-21T12:00:00.000Z"),
    ...overrides
  };
}
