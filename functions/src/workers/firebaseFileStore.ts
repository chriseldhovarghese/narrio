import type { Storage } from "firebase-admin/storage";
import type { FileStore } from "./runImportJob.js";

export interface FirebaseFileStoreOptions {
  storage: Storage;
  outputBucketName?: string;
}

export function createFirebaseFileStore(options: FirebaseFileStoreOptions): FileStore {
  return {
    async download(bucket, path) {
      const file = options.storage.bucket(bucket).file(path);
      const [buffer] = await file.download();
      return new Uint8Array(buffer);
    },
    async upload(bucket, path, body, contentType) {
      const file = options.storage.bucket(bucket).file(path);
      const buffer = typeof body === "string" ? Buffer.from(body, "utf8") : Buffer.from(body);
      await file.save(buffer, {
        contentType,
        resumable: false,
        metadata: { contentType }
      });
    },
    resolveOutputBucket(input) {
      return { bucket: options.outputBucketName ?? input.bucket };
    }
  };
}
