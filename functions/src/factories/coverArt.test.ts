import { describe, expect, it } from "vitest";
import { createDefaultCoverArt, createStoryCoverArt, renderDefaultCoverArt } from "./coverArt.js";

describe("renderDefaultCoverArt", () => {
  it("renders deterministic SVG cover art and storage path", () => {
    const rendered = renderDefaultCoverArt({
      storyId: "story-1",
      uid: "user-1",
      title: "A Baking Robot",
      mood: "warm"
    });

    expect(rendered.storagePath).toBe("covers/user-1/story-1.svg");
    expect(rendered.svg).toContain("<svg");
    expect(rendered.svg).toContain("A Baking Robot");
    expect(rendered.svg).toContain(">A<");
  });
});

describe("createDefaultCoverArt", () => {
  it("returns an inline data URL when no bucket is supplied", async () => {
    const result = await createDefaultCoverArt({
      storyId: "story-1",
      uid: "user-1",
      title: "A Baking Robot",
      mood: "warm"
    });

    expect(result.generator).toBe("default-gradient");
    expect(result.inline).toBe(true);
    expect(result.storagePath).toBe("covers/user-1/story-1.svg");
    expect(result.imageUrl).toMatch(/^data:image\/svg\+xml;base64,/u);
  });

  it("falls back to inline cover art when signed URL creation fails", async () => {
    const saved: string[] = [];
    const result = await createDefaultCoverArt(
      {
        storyId: "story-1",
        uid: "user-1",
        title: "A Baking Robot",
        mood: "warm"
      },
      {
        bucket: {
          file() {
            return {
              async save(body: string) {
                saved.push(body);
              },
              async getSignedUrl() {
                throw new Error("signBlob denied");
              }
            };
          }
        }
      }
    );

    expect(saved).toHaveLength(1);
    expect(result.generator).toBe("default-gradient");
    expect(result.inline).toBe(true);
    expect(result.storagePath).toBe("covers/user-1/story-1.svg");
    expect(result.imageUrl).toMatch(/^data:image\/svg\+xml;base64,/u);
  });
});

describe("createStoryCoverArt", () => {
  it("uses an animated SVG generator when available", async () => {
    const saved: string[] = [];
    const result = await createStoryCoverArt(
      {
        storyId: "story-1",
        uid: "user-1",
        title: "A Baking Robot",
        synopsis: "A robot learns how warm air moves around a tray.",
        mood: "warm",
        ageRange: "5-7"
      },
      {
        animatedGenerator: async () => ({
          svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1800"><circle cx="600" cy="900" r="120"><animate attributeName="opacity" values="0.4;1;0.4" dur="18s" repeatCount="indefinite"/></circle></svg>',
          bytes: 211,
          droppedPatterns: []
        }),
        bucket: {
          file() {
            return {
              async save(body: string) {
                saved.push(body);
              },
              publicUrl() {
                return "https://storage.test/animated.svg";
              }
            };
          }
        }
      }
    );

    expect(result.generator).toBe("animated-svg");
    expect(result.inline).toBe(false);
    expect(result.imageUrl).toBe("https://storage.test/animated.svg");
    expect(result.storagePath).toBe("covers/user-1/story-1.svg");
    expect(saved[0]).toContain("<animate");
  });

  it("falls back to deterministic default art if the animated generator fails", async () => {
    const result = await createStoryCoverArt(
      {
        storyId: "story-1",
        uid: "user-1",
        title: "A Baking Robot",
        mood: "warm"
      },
      {
        animatedGenerator: async () => {
          throw new Error("cover model unavailable");
        }
      }
    );

    expect(result.generator).toBe("default-gradient");
    expect(result.inline).toBe(true);
    expect(result.storagePath).toBe("covers/user-1/story-1.svg");
  });
});
