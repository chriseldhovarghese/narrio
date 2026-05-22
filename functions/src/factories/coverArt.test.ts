import { describe, expect, it } from "vitest";
import { createDefaultCoverArt, renderDefaultCoverArt } from "./coverArt.js";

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
