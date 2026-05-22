export {
  generateAnimatedCoverSvg,
  type CoverArtAgentInput,
  type CoverArtAgentOptions,
  type CoverArtAgentResult
} from "./coverArtAgent.js";

export {
  sanitizeCoverSvg,
  SvgSanitizeError,
  type SanitizeOptions,
  type SanitizeResult
} from "./svgSanitize.js";

export { buildCoverPrompt, paletteForMood, type BuildCoverPromptInput } from "./prompts.js";
