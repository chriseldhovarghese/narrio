import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { mockLibraryStories } from "../../services/libraryApi.js";
import { EmptyState } from "./EmptyState.js";
import { StoryCard, formatDuration } from "./StoryCard.js";
import { StoryRow } from "./StoryRow.js";

describe("library components", () => {
  it("renders story cards with the story route and new-story glow", () => {
    const story = mockLibraryStories[0];
    if (!story) throw new Error("Expected mock story");

    const html = renderToString(
      <MemoryRouter>
        <StoryCard story={story} highlightNew />
      </MemoryRouter>
    );

    expect(html).toContain(story.title);
    expect(html).toContain(`/stories/${story.id}`);
    expect(html).toContain("new-card-glow");
    expect(html).toContain("Ready");
  });

  it("renders rows and the empty state shell", () => {
    const story = mockLibraryStories[1];
    if (!story) throw new Error("Expected mock story");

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
    expect(emptyHtml).toContain("No stories yet");
    expect(emptyHtml).toContain("/create");
  });

  it("formats card durations", () => {
    expect(formatDuration(0)).toBe("Queued");
    expect(formatDuration(540)).toBe("9 min");
    expect(formatDuration(3900)).toBe("1 hr 5 min");
  });
});
