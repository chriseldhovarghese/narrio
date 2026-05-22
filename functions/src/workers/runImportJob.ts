import { createHash } from "node:crypto";
import type { CompileNmdResult } from "@narrio/shared";
import {
  runTrackBImport,
  type EnricherInput,
  type EnricherOutput,
  type ExtractPdfTextOptions,
  type GenerationJobStatus,
  type OcrClient,
  type PdfPageRenderer,
  type PdfTextParser,
  type PipelineStatusEvent,
  type RunTrackBImportResult,
  type TrackBImportJob
} from "@narrio/relay/pipeline";

export interface ImportJobRecord {
  id: string;
  uid: string;
  track: "import";
  status: GenerationJobStatus;
  fileName: string;
  source: {
    kind: "pdf" | "epub" | "txt";
    bucket: string;
    storagePath: string;
    contentType: string;
  };
  preferences?: Partial<{
    title: string;
    author: string;
    ageRange: string;
    defaultVoice: string;
    defaultPace: number;
    defaultMood: TrackBImportJob["defaultMood"];
    defaultSoundscape: string;
  }>;
}

export interface JobStore {
  getJob(jobId: string): Promise<ImportJobRecord | null>;
  updateJobStatus(
    jobId: string,
    update: {
      status: GenerationJobStatus;
      previousStatus?: GenerationJobStatus;
      message?: string;
      error?: { phase: GenerationJobStatus; message: string; recoverable: boolean };
      outputs?: {
        nmdPath?: string;
        nmdBucket?: string;
        ssmlPath?: string;
        ssmlBucket?: string;
        manifestPath?: string;
        manifestBucket?: string;
      };
      finalNmd?: string;
      finalNmdPreview?: string;
      ssml?: string;
      contentHash?: string;
      contentVersion?: number;
      contentCharCount?: number;
      contentWordCount?: number;
      ssmlCharCount?: number;
      chunkCount?: number;
    }
  ): Promise<void>;
  recordEvent(jobId: string, event: PipelineStatusEvent): Promise<void>;
}

export interface FileStore {
  download(bucket: string, path: string): Promise<Uint8Array>;
  upload(
    bucket: string,
    path: string,
    body: Uint8Array | string,
    contentType: string
  ): Promise<void>;
  resolveOutputBucket(input: { bucket: string; uid: string }): { bucket: string };
}

export interface ImportPipelineClients {
  pdfParser: PdfTextParser;
  ocrClient?: OcrClient;
  pageRenderer?: PdfPageRenderer;
  enrich?: (input: EnricherInput) => Promise<EnricherOutput>;
}

export interface RunImportJobOptions {
  jobId: string;
  jobStore: JobStore;
  fileStore: FileStore;
  clients: ImportPipelineClients;
  runImport?: typeof runTrackBImport;
  defaults?: Partial<{
    ageRange: string;
    defaultVoice: string;
    defaultPace: number;
    defaultMood: TrackBImportJob["defaultMood"];
    defaultSoundscape: string;
  }>;
  now?: () => Date;
}

export interface RunImportJobOutcome {
  status: "DONE" | "FAILED";
  jobId: string;
  nmdPath?: string;
  ssmlPath?: string;
  compiled?: CompileNmdResult;
  events: PipelineStatusEvent[];
  error?: { phase: GenerationJobStatus; message: string; recoverable: boolean };
}

const DEFAULT_PREFERENCES = {
  ageRange: "5-9",
  defaultVoice: "narrator-warm",
  defaultPace: 1.0,
  defaultMood: "cozy" as TrackBImportJob["defaultMood"],
  defaultSoundscape: undefined as string | undefined
} satisfies Required<Omit<NonNullable<RunImportJobOptions["defaults"]>, "defaultSoundscape">> & {
  defaultSoundscape: string | undefined;
};
const CONTENT_VERSION = 1;
const PREVIEW_MAX_CHARACTERS = 16_000;

export async function runImportJob(options: RunImportJobOptions): Promise<RunImportJobOutcome> {
  const now = options.now ?? (() => new Date());
  const events: PipelineStatusEvent[] = [];
  const job = await options.jobStore.getJob(options.jobId);

  if (!job) {
    return {
      status: "FAILED",
      jobId: options.jobId,
      events,
      error: {
        phase: "PENDING",
        message: `Job ${options.jobId} not found.`,
        recoverable: false
      }
    };
  }

  if (job.status !== "PENDING") {
    return {
      status: "FAILED",
      jobId: options.jobId,
      events,
      error: {
        phase: job.status,
        message: `Job ${options.jobId} is in status ${job.status}, expected PENDING.`,
        recoverable: false
      }
    };
  }

  const recordEvent = async (event: PipelineStatusEvent) => {
    events.push(event);
    await options.jobStore.recordEvent(job.id, event);
  };

  await options.jobStore.updateJobStatus(job.id, {
    status: "EXTRACTING",
    previousStatus: "PENDING",
    message: "Claimed import job."
  });
  await recordEvent({
    jobId: job.id,
    status: "EXTRACTING",
    message: "Claimed import job.",
    createdAt: now().toISOString()
  });

  try {
    if (job.source.kind === "epub") {
      throw new Error("EPUB import is not supported yet. Upload a PDF or plain text file.");
    }
    const fileBytes = await options.fileStore.download(job.source.bucket, job.source.storagePath);
    const trackJob = buildTrackBJob(job, options.defaults);
    const runImport = options.runImport ?? runTrackBImport;
    const result: RunTrackBImportResult =
      job.source.kind === "txt"
        ? await runImport({
            job: trackJob,
            file: encodeTextFileAsPdfExtraction(fileBytes, job.fileName),
            extraction: {
              parser: {
                async parse(input) {
                  return JSON.parse(new TextDecoder().decode(input));
                }
              }
            },
            ...(options.clients.enrich ? { enrichChunk: options.clients.enrich } : {}),
            now
          })
        : await runImport({
            job: trackJob,
            file: fileBytes,
            extraction: {
              parser: options.clients.pdfParser,
              ...(options.clients.ocrClient ? { ocrClient: options.clients.ocrClient } : {}),
              ...(options.clients.pageRenderer ? { pageRenderer: options.clients.pageRenderer } : {})
            },
            ...(options.clients.enrich ? { enrichChunk: options.clients.enrich } : {}),
            now
          });

    for (const event of result.events) {
      events.push(event);
      await options.jobStore.recordEvent(job.id, event);
      if (shouldPersistIntermediateStatus(event.status)) {
        await options.jobStore.updateJobStatus(job.id, {
          status: event.status,
          message: event.message
        });
      }
    }

    const output = options.fileStore.resolveOutputBucket({ bucket: job.source.bucket, uid: job.uid });
    const nmdPath = `users/${job.uid}/generated/${job.id}.nmd`;
    const ssmlPath = `users/${job.uid}/generated/${job.id}.ssml`;
    const manifestPath = `users/${job.uid}/generated/${job.id}.manifest.json`;
    const nmdStats = buildContentStats(result.nmd);
    const ssmlStats = buildContentStats(result.compiled.ssml);
    const manifest = buildImportManifest({
      job,
      outputBucket: output.bucket,
      nmdPath,
      ssmlPath,
      manifestPath,
      result,
      nmdStats,
      ssmlStats,
      createdAt: now().toISOString()
    });
    await options.fileStore.upload(output.bucket, nmdPath, result.nmd, "text/plain; charset=utf-8");
    await options.fileStore.upload(output.bucket, ssmlPath, result.compiled.ssml, "application/ssml+xml");
    await options.fileStore.upload(output.bucket, manifestPath, JSON.stringify(manifest, null, 2), "application/json; charset=utf-8");

    await options.jobStore.updateJobStatus(job.id, {
      status: "DONE",
      previousStatus: "COMPILING",
      message: "Import pipeline finished.",
      outputs: {
        nmdPath,
        nmdBucket: output.bucket,
        ssmlPath,
        ssmlBucket: output.bucket,
        manifestPath,
        manifestBucket: output.bucket
      },
      finalNmdPreview: previewText(result.nmd),
      contentHash: nmdStats.sha256,
      contentVersion: CONTENT_VERSION,
      contentCharCount: nmdStats.charCount,
      contentWordCount: nmdStats.wordCount,
      ssmlCharCount: ssmlStats.charCount,
      chunkCount: result.chunks.length
    });

    return {
      status: "DONE",
      jobId: job.id,
      nmdPath,
      ssmlPath,
      compiled: result.compiled,
      events
    };
  } catch (caught) {
    const error = caught instanceof Error ? caught : new Error(String(caught));
    const failureEvent: PipelineStatusEvent = {
      jobId: job.id,
      status: "FAILED",
      message: error.message,
      createdAt: now().toISOString()
    };
    events.push(failureEvent);
    await options.jobStore.recordEvent(job.id, failureEvent);
    await options.jobStore.updateJobStatus(job.id, {
      status: "FAILED",
      message: error.message,
      error: {
        phase: inferFailurePhase(events),
        message: error.message,
        recoverable: isRecoverableError(error)
      }
    });

    return {
      status: "FAILED",
      jobId: job.id,
      events,
      error: {
        phase: inferFailurePhase(events),
        message: error.message,
        recoverable: isRecoverableError(error)
      }
    };
  }
}

function shouldPersistIntermediateStatus(status: GenerationJobStatus): boolean {
  return status !== "PENDING" && status !== "EXTRACTING" && status !== "DONE" && status !== "FAILED" && status !== "NEEDS_REVIEW";
}

function buildTrackBJob(
  record: ImportJobRecord,
  defaults: RunImportJobOptions["defaults"]
): TrackBImportJob {
  const preferences = record.preferences ?? {};
  const defaultSoundscape = preferences.defaultSoundscape ?? defaults?.defaultSoundscape;
  return {
    id: record.id,
    uid: record.uid,
    track: "import",
    status: "EXTRACTING",
    fileName: record.fileName,
    ...(preferences.title ? { title: preferences.title } : {}),
    ...(preferences.author ? { author: preferences.author } : {}),
    ageRange: preferences.ageRange ?? defaults?.ageRange ?? DEFAULT_PREFERENCES.ageRange,
    defaultVoice: preferences.defaultVoice ?? defaults?.defaultVoice ?? DEFAULT_PREFERENCES.defaultVoice,
    defaultPace: preferences.defaultPace ?? defaults?.defaultPace ?? DEFAULT_PREFERENCES.defaultPace,
    defaultMood: preferences.defaultMood ?? defaults?.defaultMood ?? DEFAULT_PREFERENCES.defaultMood,
    ...(defaultSoundscape ? { defaultSoundscape } : {})
  };
}

function encodeTextFileAsPdfExtraction(fileBytes: Uint8Array, fileName: string): Uint8Array {
  const text = new TextDecoder("utf-8", { fatal: false }).decode(fileBytes).trim();
  if (!text) {
    throw new Error("Imported text file did not contain readable text.");
  }
  return new TextEncoder().encode(JSON.stringify({
    pages: [{ pageNumber: 1, text }],
    metadata: { title: filenameToTitle(fileName), pageCount: 1 }
  }));
}

interface ContentStats {
  sha256: string;
  charCount: number;
  wordCount: number;
}

function buildContentStats(value: string): ContentStats {
  return {
    sha256: createHash("sha256").update(value).digest("hex"),
    charCount: value.length,
    wordCount: value.split(/\s+/u).filter(Boolean).length
  };
}

function previewText(value: string): string {
  if (value.length <= PREVIEW_MAX_CHARACTERS) return value;
  return value.slice(0, PREVIEW_MAX_CHARACTERS);
}

function buildImportManifest(input: {
  job: ImportJobRecord;
  outputBucket: string;
  nmdPath: string;
  ssmlPath: string;
  manifestPath: string;
  result: RunTrackBImportResult;
  nmdStats: ContentStats;
  ssmlStats: ContentStats;
  createdAt: string;
}): Record<string, unknown> {
  return {
    version: CONTENT_VERSION,
    jobId: input.job.id,
    uid: input.job.uid,
    createdAt: input.createdAt,
    source: {
      kind: input.job.source.kind,
      fileName: input.job.fileName,
      bucket: input.job.source.bucket,
      storagePath: input.job.source.storagePath,
      contentType: input.job.source.contentType
    },
    nmd: {
      bucket: input.outputBucket,
      path: input.nmdPath,
      ...input.nmdStats,
      previewCharCount: Math.min(PREVIEW_MAX_CHARACTERS, input.nmdStats.charCount)
    },
    ssml: {
      bucket: input.outputBucket,
      path: input.ssmlPath,
      ...input.ssmlStats
    },
    extraction: {
      mode: input.result.extraction.mode,
      pageCount: input.result.extraction.pages.length,
      warnings: input.result.extraction.warnings,
      removedRepeatedLineCount: input.result.extraction.removedRepeatedLines.length
    },
    chunks: input.result.chunks.map((chunk, index) => {
      const enriched = input.result.enrichedChunks[index]?.enrichedNmd ?? "";
      return {
        index,
        inputCharCount: chunk.length,
        inputSha256: createHash("sha256").update(chunk).digest("hex"),
        enrichedCharCount: enriched.length,
        enrichedSha256: createHash("sha256").update(enriched).digest("hex")
      };
    })
  };
}

function filenameToTitle(fileName: string): string {
  return fileName
    .replace(/\.[^.]+$/u, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim() || "Imported Story";
}

function inferFailurePhase(events: PipelineStatusEvent[]): GenerationJobStatus {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const status = events[index]?.status;
    if (status && status !== "FAILED") return status;
  }
  return "EXTRACTING";
}

function isRecoverableError(error: Error): boolean {
  const message = error.message.toLowerCase();
  if (message.includes("not found")) return false;
  if (message.includes("permission")) return false;
  if (message.includes("quota")) return true;
  if (message.includes("timeout")) return true;
  if (message.includes("network")) return true;
  return true;
}
