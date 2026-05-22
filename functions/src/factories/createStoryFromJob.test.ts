import { describe, expect, it } from "vitest";
import type { Firestore } from "firebase-admin/firestore";
import type { Storage } from "firebase-admin/storage";
import { createStoryFromJob } from "./createStoryFromJob.js";

const sampleNmd = `---
title: The Moonlit Oven
author: Narrio
ageRange: 5-7
defaultVoice: narrator-warm
defaultPace: 1
defaultMood: cozy
synopsis: A robot learns the patient science of baking.
---

# Warm Coils

Pip watched the oven glow and learned how hot air moved around the tray.`;

type DocData = Record<string, unknown>;

class FakeSnapshot {
  constructor(
    public readonly exists: boolean,
    private readonly value: DocData | undefined
  ) {}

  data(): DocData | undefined {
    return this.value ? { ...this.value } : undefined;
  }
}

class FakeDocRef {
  constructor(
    private readonly db: FakeFirestore,
    public readonly path: string,
    public readonly id: string
  ) {}

  async get(): Promise<FakeSnapshot> {
    return new FakeSnapshot(this.db.docs.has(this.path), this.db.docs.get(this.path));
  }
}

class FakeCollectionRef {
  constructor(
    private readonly db: FakeFirestore,
    private readonly name: string
  ) {}

  doc(id = this.db.nextId(this.name)): FakeDocRef {
    return new FakeDocRef(this.db, `${this.name}/${id}`, id);
  }
}

class FakeTransaction {
  constructor(private readonly db: FakeFirestore) {}

  async get(ref: FakeDocRef): Promise<FakeSnapshot> {
    return ref.get();
  }

  set(ref: FakeDocRef, payload: DocData, options?: { merge: boolean }) {
    const previous = options?.merge ? this.db.docs.get(ref.path) ?? {} : {};
    this.db.docs.set(ref.path, { ...previous, ...payload });
  }
}

class FakeFirestore {
  readonly docs = new Map<string, DocData>();
  private counters = new Map<string, number>();

  collection(name: string): FakeCollectionRef {
    return new FakeCollectionRef(this, name);
  }

  async runTransaction<T>(callback: (transaction: FakeTransaction) => Promise<T>): Promise<T> {
    return callback(new FakeTransaction(this));
  }

  nextId(collection: string): string {
    const next = (this.counters.get(collection) ?? 0) + 1;
    this.counters.set(collection, next);
    return `${collection}-${next}`;
  }
}

class FakeFile {
  saved = "";

  async save(body: string): Promise<void> {
    this.saved = body;
  }

  async download(): Promise<[Buffer]> {
    return [Buffer.from(this.saved, "utf8")];
  }

  publicUrl(): string {
    return `https://storage.test/${this.saved.length}.svg`;
  }
}

class FakeBucket {
  readonly files = new Map<string, FakeFile>();

  file(path: string): FakeFile {
    const existing = this.files.get(path);
    if (existing) return existing;
    const file = new FakeFile();
    this.files.set(path, file);
    return file;
  }
}

class FakeStorage {
  readonly fakeBucket = new FakeBucket();

  bucket(): FakeBucket {
    return this.fakeBucket;
  }
}

describe("createStoryFromJob", () => {
  it("creates a MODULARIZING story and links the finalized job", async () => {
    const firestore = new FakeFirestore();
    firestore.docs.set("generationJobs/job-1", {
      uid: "user-1",
      track: "generate",
      status: "DONE",
      enrichedNmd: sampleNmd,
      sessionId: "session-1"
    });

    const storage = new FakeStorage();
    const result = await createStoryFromJob({
      firestore: firestore as unknown as Firestore,
      storage: storage as unknown as Storage,
      jobId: "job-1",
      coverGenerator: async () => ({
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900"><circle cx="800" cy="450" r="120"><animate attributeName="opacity" values="0.5;1;0.5" dur="20s" repeatCount="indefinite"/></circle></svg>',
        bytes: 209,
        droppedPatterns: []
      })
    });

    expect(result.created).toBe(true);
    expect(result.storyId).toBe("stories-1");

    const story = firestore.docs.get("stories/stories-1");
    expect(story?.["title"]).toBe("The Moonlit Oven");
    expect(story?.["status"]).toBe("MODULARIZING");
    expect(story?.["source"]).toBe("create");
    expect(story?.["coverStoragePath"]).toBe("covers/user-1/stories-1.svg");
    expect(story?.["estimatedDurationSec"]).toBeGreaterThan(0);
    expect(storage.fakeBucket.files.get("covers/user-1/stories-1.svg")?.saved).toContain("<animate");

    expect(firestore.docs.get("generationJobs/job-1")?.["storyId"]).toBe("stories-1");
    expect(firestore.docs.get("sessions/session-1")?.["status"]).toBe("COMPLETED");
    expect(storage.fakeBucket.files.has("covers/user-1/stories-1.svg")).toBe(true);
  });

  it("is idempotent when the job already has a storyId", async () => {
    const firestore = new FakeFirestore();
    firestore.docs.set("generationJobs/job-1", {
      uid: "user-1",
      track: "import",
      status: "FINALIZED",
      storyId: "existing-story",
      enrichedNmd: sampleNmd
    });

    const result = await createStoryFromJob({
      firestore: firestore as unknown as Firestore,
      jobId: "job-1"
    });

    expect(result).toEqual({
      storyId: "existing-story",
      created: false,
      reason: "already-linked"
    });
    expect(firestore.docs.has("stories/stories-1")).toBe(false);
  });

  it("creates a story from Storage-backed NMD without storing the full book inline", async () => {
    const firestore = new FakeFirestore();
    const storage = new FakeStorage();
    const largeNmd = `${sampleNmd}\n\n${"Pip measured flour beside the humming oven. ".repeat(2_200)}`;
    storage.fakeBucket.file("users/user-1/generated/job-1.nmd").saved = largeNmd;
    firestore.docs.set("generationJobs/job-1", {
      uid: "user-1",
      track: "import",
      status: "DONE",
      outputs: {
        nmdPath: "users/user-1/generated/job-1.nmd",
        nmdBucket: "narrio-dev.appspot.com",
        ssmlPath: "users/user-1/generated/job-1.ssml",
        ssmlBucket: "narrio-dev.appspot.com",
        manifestPath: "users/user-1/generated/job-1.manifest.json",
        manifestBucket: "narrio-dev.appspot.com"
      },
      contentHash: "abc123",
      contentVersion: 1,
      contentCharCount: largeNmd.length,
      contentWordCount: 12_000
    });

    const result = await createStoryFromJob({
      firestore: firestore as unknown as Firestore,
      storage: storage as unknown as Storage,
      jobId: "job-1",
      coverGenerator: async () => ({
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 800"></svg>',
        bytes: 78,
        droppedPatterns: []
      })
    });

    expect(result.created).toBe(true);
    const story = firestore.docs.get("stories/stories-1");
    expect(story?.["finalNmd"]).toBe("");
    expect(String(story?.["finalNmdPreview"])).toHaveLength(80_000);
    expect(story?.["finalNmdPath"]).toBe("users/user-1/generated/job-1.nmd");
    expect(story?.["finalNmdBucket"]).toBe("narrio-dev.appspot.com");
    expect(story?.["finalNmdManifestPath"]).toBe("users/user-1/generated/job-1.manifest.json");
    expect(story?.["ssmlPath"]).toBe("users/user-1/generated/job-1.ssml");
    expect(story?.["contentHash"]).toBe("abc123");
    expect(story?.["contentCharCount"]).toBe(largeNmd.length);
  });
});
