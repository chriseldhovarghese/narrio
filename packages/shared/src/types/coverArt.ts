import type { Mood } from "./_common.js";

export type CoverArtGenerator = "default-gradient" | "imagen" | "user-upload";

export interface CoverArtRequest {
  storyId: string;
  title: string;
  synopsis?: string;
  mood?: Mood;
  uid: string;
  preferredGenerator?: CoverArtGenerator;
}

export interface CoverArtResult {
  imageUrl: string;
  storagePath: string | null;
  generator: CoverArtGenerator;
  /** SVG / data-URI / public URL — caller doesn't need to care which. */
  inline: boolean;
}
