import { describe, expect, it, vi } from "vitest";
import type {
  EnricherInput,
  EnricherOutput,
  GenerationJobStatus,
  OcrClient,
  PdfTextParser,
  PipelineStatusEvent
} from "@narrio/relay/pipeline";
import {
  runImportJob,
  type FileStore,
  type ImportJobRecord,
  type JobStore
} from "./runImportJob.js";

function makeJobStore(initial: ImportJobRecord | null) {
  let current = initial;
  const updates: Array<Parameters<JobStore["updateJobStatus"]>[1]> = [];
  const events: PipelineStatusEvent[] = [];
  const store: JobStore = {
    async getJob() {
      return current;
    },
    async updateJobStatus(_jobId, update) {
      if (update.previousStatus && current?.status !== update.previousStatus) {
        throw new Error(`Expected ${update.previousStatus}, found ${current?.status ?? "<missing>"}.`);
      }
      updates.push(update);
      if (current) current = { ...current, status: update.status } as ImportJobRecord;
    },
    async recordEvent(_jobId, event) {
      events.push(event);
    }
  };
  return { store, updates, events };
}

function makeFileStore() {
  const uploads: Array<{ bucket: string; path: string; body: string; contentType: string }> = [];
  const store: FileStore = {
    async download(_bucket, _path) {
      return new Uint8Array([1, 2, 3, 4]);
    },
    async upload(bucket, path, body, contentType) {
      uploads.push({
        bucket,
        path,
        body: typeof body === "string" ? body : Buffer.from(body).toString("utf8"),
        contentType
      });
    },
    resolveOutputBucket({ bucket }) {
      return { bucket };
    }
  };
  return { store, uploads };
}

function makeParser(text: string): PdfTextParser {
  return {
    async parse() {
      return {
        pages: [{ pageNumber: 1, text }],
        metadata: { title: "Fixture", pageCount: 1 }
      };
    }
  };
}

function makeOcrClient(text: string): OcrClient {
  return {
    async detectDocumentText() {
      return text;
    }
  };
}

const baseJob: ImportJobRecord = {
  id: "job-123",
  uid: "user-abc",
  track: "import",
  status: "PENDING",
  fileName: "story.pdf",
  source: {
    kind: "pdf",
    bucket: "narrio-dev.appspot.com",
    storagePath: "users/user-abc/raw/job-123.pdf",
    contentType: "application/pdf"
  },
  preferences: {
    title: "The Curious Dragon",
    author: "Imported Author",
    ageRange: "6-8",
    defaultVoice: "narrator-warm",
    defaultPace: 1.0,
    defaultMood: "cozy"
  }
};

describe("runImportJob", () => {
  it("runs the text-PDF happy path end-to-end", async () => {
    const longText = "Ember the dragon stretched her wings in the cool dawn air. ".repeat(8);
    const parser = makeParser(longText);
    const enrich = vi.fn(async (input: EnricherInput): Promise<EnricherOutput> => ({
      enrichedNmd: input.chunkText,
      characterMentions: [],
      expressionDensity: 0
    }));

    const { store: jobStore, updates, events } = makeJobStore(baseJob);
    const { store: fileStore, uploads } = makeFileStore();

    const outcome = await runImportJob({
      jobId: baseJob.id,
      jobStore,
      fileStore,
      clients: { pdfParser: parser, enrich }
    });

    expect(outcome.status).toBe("DONE");
    expect(outcome.nmdPath).toBe("users/user-abc/generated/job-123.nmd");
    expect(outcome.ssmlPath).toBe("users/user-abc/generated/job-123.ssml");
    expect(uploads.map((u) => u.path)).toEqual([
      "users/user-abc/generated/job-123.nmd",
      "users/user-abc/generated/job-123.ssml",
      "users/user-abc/generated/job-123.manifest.json"
    ]);
    expect(uploads[0]?.body).toContain("title: The Curious Dragon");
    expect(uploads[1]?.body).toContain("<speak");
    expect(JSON.parse(uploads[2]?.body ?? "{}")).toMatchObject({
      version: 1,
      jobId: "job-123",
      uid: "user-abc",
      nmd: {
        path: "users/user-abc/generated/job-123.nmd"
      },
      ssml: {
        path: "users/user-abc/generated/job-123.ssml"
      }
    });

    const statuses = updates.map((u) => u.status);
    expect(statuses).toEqual(["EXTRACTING", "ENRICHING", "COMPILING", "DONE"]);
    expect(updates.at(-1)?.previousStatus).toBe("COMPILING");
    expect(updates.at(-1)?.outputs).toMatchObject({
      nmdPath: "users/user-abc/generated/job-123.nmd",
      ssmlPath: "users/user-abc/generated/job-123.ssml",
      manifestPath: "users/user-abc/generated/job-123.manifest.json"
    });
    expect(updates.at(-1)?.finalNmd).toBeUndefined();
    expect(updates.at(-1)?.ssml).toBeUndefined();
    expect(updates.at(-1)?.finalNmdPreview).toContain("title: The Curious Dragon");
    expect(updates.at(-1)?.contentHash).toMatch(/^[a-f0-9]{64}$/u);
    expect(updates.at(-1)?.chunkCount).toBeGreaterThan(0);

    const eventStatuses = events.map((e) => e.status);
    expect(eventStatuses).toContain("EXTRACTING");
    expect(eventStatuses).toContain("ENRICHING");
    expect(eventStatuses).toContain("COMPILING");
    expect(eventStatuses).toContain("DONE");

    expect(enrich).toHaveBeenCalled();
  });

  it("falls back to OCR when text extraction is sparse and a renderer is configured", async () => {
    const parser = makeParser(".");
    const ocrClient = makeOcrClient(
      "The wind whispered through the trees. Ember opened her eyes slowly and looked outside her cave."
    );
    const pageRenderer = {
      renderPages: vi.fn(async () => [
        { pageNumber: 1, content: new Uint8Array([0xff]), mimeType: "image/png" }
      ])
    };
    const enrich = vi.fn(async (input: EnricherInput): Promise<EnricherOutput> => ({
      enrichedNmd: input.chunkText,
      characterMentions: [],
      expressionDensity: 0
    }));

    const { store: jobStore, updates } = makeJobStore(baseJob);
    const { store: fileStore } = makeFileStore();

    const outcome = await runImportJob({
      jobId: baseJob.id,
      jobStore,
      fileStore,
      clients: { pdfParser: parser, ocrClient, pageRenderer, enrich }
    });

    expect(outcome.status).toBe("DONE");
    expect(pageRenderer.renderPages).toHaveBeenCalled();
    expect(updates.at(-1)?.status).toBe("DONE");
  });

  it("refuses to run when the job is missing", async () => {
    const { store: jobStore, updates } = makeJobStore(null);
    const { store: fileStore } = makeFileStore();
    const outcome = await runImportJob({
      jobId: "missing",
      jobStore,
      fileStore,
      clients: { pdfParser: makeParser("text") }
    });

    expect(outcome.status).toBe("FAILED");
    expect(outcome.error?.recoverable).toBe(false);
    expect(updates).toHaveLength(0);
  });

  it("refuses to run when the job is not PENDING", async () => {
    const { store: jobStore, updates } = makeJobStore({ ...baseJob, status: "DONE" });
    const { store: fileStore } = makeFileStore();
    const outcome = await runImportJob({
      jobId: baseJob.id,
      jobStore,
      fileStore,
      clients: { pdfParser: makeParser("text") }
    });

    expect(outcome.status).toBe("FAILED");
    expect(outcome.error?.message).toContain("expected PENDING");
    expect(updates).toHaveLength(0);
  });

  it("marks the job FAILED when the file download fails", async () => {
    const { store: jobStore, updates, events } = makeJobStore(baseJob);
    const fileStore: FileStore = {
      async download() {
        throw new Error("network: storage unreachable");
      },
      async upload() {},
      resolveOutputBucket({ bucket }) {
        return { bucket };
      }
    };

    const outcome = await runImportJob({
      jobId: baseJob.id,
      jobStore,
      fileStore,
      clients: { pdfParser: makeParser("text") }
    });

    expect(outcome.status).toBe("FAILED");
    expect(outcome.error?.recoverable).toBe(true);
    expect(updates.at(-1)?.status).toBe("FAILED");
    expect(updates.at(-1)?.error?.recoverable).toBe(true);
    const failedEvent = events.find((event) => event.status === "FAILED");
    expect(failedEvent?.message).toContain("network");
  });

  it("marks the job FAILED when the enricher rejects every chunk", async () => {
    const { store: jobStore, updates } = makeJobStore(baseJob);
    const { store: fileStore } = makeFileStore();
    const enrich = vi.fn(async (): Promise<EnricherOutput> => {
      throw new Error("quota exceeded for vertex");
    });

    const outcome = await runImportJob({
      jobId: baseJob.id,
      jobStore,
      fileStore,
      clients: { pdfParser: makeParser("Long enough text. ".repeat(20)), enrich }
    });

    expect(outcome.status).toBe("FAILED");
    expect(outcome.error?.recoverable).toBe(true);
    expect(updates.at(-1)?.status).toBe("FAILED");
  });

  it("records pipeline events on the job for each status transition", async () => {
    const { store: jobStore, events } = makeJobStore(baseJob);
    const { store: fileStore } = makeFileStore();
    const enrich = vi.fn(async (input: EnricherInput): Promise<EnricherOutput> => ({
      enrichedNmd: input.chunkText,
      characterMentions: [],
      expressionDensity: 0
    }));

    await runImportJob({
      jobId: baseJob.id,
      jobStore,
      fileStore,
      clients: { pdfParser: makeParser("Once upon a time. ".repeat(20)), enrich }
    });

    const allStatuses = events.map((event) => event.status);
    const expected: GenerationJobStatus[] = ["EXTRACTING", "ENRICHING", "COMPILING", "DONE"];
    for (const status of expected) expect(allStatuses).toContain(status);
  });
});
