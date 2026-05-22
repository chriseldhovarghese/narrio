export {
  runTrackBImport,
  runTrackAGenerate,
  splitTextForEnrichment,
  assembleTrackBNmd,
  nextPipelineStatus,
  type GenerationJobStatus,
  type GenerationJobSkeleton,
  type TrackBImportJob,
  type TrackAGenerateJob,
  type PipelineStatusEvent,
  type RunTrackBImportOptions,
  type RunTrackBImportResult,
  type RunTrackAGenerateOptions,
  type RunTrackAGenerateResult
} from "./orchestrator.js";

export {
  structure,
  parseStructurerResponse,
  type StructurerInput,
  type StructurerOutput,
  type StructurerOptions
} from "./agents/structurer.js";

export {
  validate,
  parseValidatorResponse,
  type ValidatorInput,
  type ValidatorOutput,
  type ValidatorOptions,
  type ValidatorDecision,
  type ValidatorChecks,
  type ValidatorIssue,
  type ValidatorIssueSeverity
} from "./agents/validator.js";

export {
  extractPdfText,
  type ExtractPdfTextOptions,
  type PdfExtractionResult,
  type PdfTextParser,
  type PdfTextParseResult
} from "./extractors/pdf.js";

export {
  createPdfParseTextParser,
  type PdfParseTextParserOptions
} from "./extractors/pdfParse.js";

export {
  createGoogleVisionOcrClient,
  type GoogleVisionOcrClientOptions
} from "./extractors/visionOcr.js";

export {
  createPdfJsPageRenderer,
  createUnavailablePdfPageRenderer,
  type PdfPageRenderer,
  type PdfJsPageRendererOptions,
  type PdfPageRenderOptions
} from "./extractors/pdfPageRenderer.js";

export {
  createUnavailableOcrClient,
  ocrPdfPages
} from "./extractors/ocr.js";
export type { OcrClient, OcrPageInput } from "./extractors/ocr.js";

export {
  normalizeExtractedPages,
  type ExtractedPageText,
  type NormalizeExtractionResult
} from "./extractors/normalize.js";

export {
  enrich,
  type EnricherInput,
  type EnricherOutput,
  type EnricherOptions
} from "./agents/enricher.js";

export {
  createVertexGeminiClient,
  VertexGeminiClient,
  type PipelineLlmClient,
  type GenerateTextRequest,
  type GenerateTextResponse,
  type VertexGeminiClientOptions,
  type GeminiModel
} from "./llm/vertex.js";

export {
  runChatTurn,
  parseChatResponse,
  type ChatMessage,
  type ChatRole,
  type ChatTurnRequest,
  type ChatTurnResult,
  type RunChatTurnOptions
} from "./chat.js";

export {
  retryWithBackoff,
  isRetryableLlmError,
  RetryExhaustedError,
  type RetryOptions
} from "./retry.js";

export {
  BudgetGuard,
  BudgetExceededError,
  DEFAULT_GEMINI_PRICING,
  type BudgetGuardOptions,
  type BudgetUsageSnapshot,
  type BudgetCharge
} from "./budget.js";

export {
  exportNmdToMarkdown,
  exportNmdToPdf,
  type MarkdownExportOptions,
  type MarkdownExportResult,
  type PdfExportOptions,
  type PdfExportResult
} from "./export/index.js";

export {
  generateAnimatedCoverSvg,
  sanitizeCoverSvg,
  SvgSanitizeError,
  buildCoverPrompt,
  paletteForMood,
  type CoverArtAgentInput,
  type CoverArtAgentOptions,
  type CoverArtAgentResult,
  type SanitizeOptions,
  type SanitizeResult,
  type BuildCoverPromptInput
} from "./cover/index.js";

export {
  MAX_LLM_MODULARIZER_NMD_CHARACTERS,
  MAX_MODULE_NMD_CHARACTERS,
  modularizeNmd,
  modularizer,
  parseModularizerResponse,
  validateModuleSlices,
  type LlmModuleSlice,
  type ModularizerInput,
  type ModularizerOptions,
  type ModularizerPromptInput,
  type ModularizerResult
} from "./modular/index.js";

export {
  writeModuleBridges,
  generateModuleBridges,
  parseBridgeWriterResponse,
  validateModuleBridges,
  type BridgeTextGenerator,
  type BridgeWriterInput,
  type BridgeWriterOptions
} from "./modular/bridgeWriter.js";

export {
  formatTtsSsml,
  formatModuleSsml,
  extractModuleProseBlocks,
  isValidSsml,
  textContentFromSsml,
  escapePlainTextForSsml,
  type FormatTtsSsmlInput,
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
  type SsmlMood,
  createElevenLabsTtsClient,
  ElevenLabsTtsClient,
  parseElevenLabsSsmlSegments,
  type ElevenLabsFetch,
  type ElevenLabsFetchResponse,
  type ElevenLabsTextNormalization,
  type ElevenLabsTextSegment,
  type ElevenLabsTtsClientOptions,
  type ElevenLabsTtsMode,
  type ElevenLabsVoiceSettings,
  createElevenLabsSoundEffectsClient,
  type ElevenLabsSoundEffectsClient,
  type ElevenLabsSoundEffectsClientOptions,
  type ElevenLabsSoundEffectsFetch,
  type ElevenLabsSoundEffectsFetchResponse,
  type ElevenLabsSoundEffectsRequest,
  type ElevenLabsSoundEffectsResult,
  isSfxCueName,
  planTtsRenderSegments,
  type PlanTtsRenderSegmentsInput,
  type TtsRenderNarrationSegment,
  type TtsRenderSegment,
  type TtsRenderSegmentKind,
  type TtsRenderSfxSegment
} from "./tts/index.js";

export {
  buildGeminiTtsPrompt,
  createGeminiTtsClient,
  GeminiTtsClient,
  type GeminiContentClient,
  type GeminiGenerateContentRequest,
  type GeminiTtsClientOptions,
} from "./tts/geminiTts.js";

export {
  createTtsInputHash,
  estimateSpeechDurationSec,
  measureAudioDurationSec,
  buildEstimatedSentenceTimings,
  validateTtsRequest,
  TTS_AUDIO_CONTENT_TYPE,
  type TtsClient,
  type TtsSynthesisResult
} from "./tts/ttsClient.js";
