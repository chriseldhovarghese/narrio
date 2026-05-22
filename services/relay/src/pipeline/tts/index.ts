export {
  formatTtsSsml,
  formatModuleSsml,
  extractModuleProseBlocks,
  isValidSsml,
  textContentFromSsml,
  escapePlainTextForSsml,
  type FormatTtsSsmlInput
} from "./ssmlFormatter.js";

export {
  applyBracketDirective,
  applyTagDirective,
  escapeSsmlAttribute,
  escapeSsmlText,
  parseDirectiveToken,
  renderBreak,
  renderTextWithState,
  sanitizeBreakTime,
  sanitizeProsodyAttributes,
  sanitizeVoiceName,
  type FormatterState,
  type ParsedDirective,
  type ProsodyAttributes,
  type SsmlMood
} from "./directiveMap.js";

export {
  createElevenLabsTtsClient,
  ElevenLabsTtsClient,
  parseElevenLabsSsmlSegments,
  type ElevenLabsFetch,
  type ElevenLabsFetchResponse,
  type ElevenLabsTextNormalization,
  type ElevenLabsTextSegment,
  type ElevenLabsTtsClientOptions,
  type ElevenLabsTtsMode,
  type ElevenLabsVoiceSettings
} from "./elevenLabsTts.js";

export {
  createElevenLabsSoundEffectsClient,
  type ElevenLabsSoundEffectsClient,
  type ElevenLabsSoundEffectsClientOptions,
  type ElevenLabsSoundEffectsFetch,
  type ElevenLabsSoundEffectsFetchResponse,
  type ElevenLabsSoundEffectsRequest,
  type ElevenLabsSoundEffectsResult
} from "./elevenLabsSoundEffects.js";

export {
  isSfxCueName,
  planTtsRenderSegments,
  type PlanTtsRenderSegmentsInput,
  type TtsRenderNarrationSegment,
  type TtsRenderSegment,
  type TtsRenderSegmentKind,
  type TtsRenderSfxSegment
} from "./renderPlan.js";
