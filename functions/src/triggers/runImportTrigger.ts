import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import {
  createGoogleVisionOcrClient,
  createPdfJsPageRenderer,
  createPdfParseTextParser
} from "@narrio/relay/pipeline";
import { createFirebaseFileStore } from "../workers/firebaseFileStore.js";
import { createFirestoreJobStore } from "../workers/firestoreJobStore.js";
import { runImportJob } from "../workers/runImportJob.js";

export const runImportTrigger = onDocumentWritten(
  {
    document: "generationJobs/{jobId}",
    timeoutSeconds: 540,
    memory: "1GiB"
  },
  async (event) => {
    const after = event.data?.after?.data();
    const before = event.data?.before?.data();
    if (!after) return;
    if (after["track"] !== "import") return;
    if (after["status"] !== "PENDING") return;
    if (before && before["status"] === "PENDING") return;

    const firestore = getFirestore();
    const storage = getStorage();
    const jobStore = createFirestoreJobStore({ firestore });
    const fileStore = createFirebaseFileStore({ storage });

    await runImportJob({
      jobId: event.params.jobId,
      jobStore,
      fileStore,
      clients: {
        pdfParser: createPdfParseTextParser(),
        ocrClient: createGoogleVisionOcrClient(),
        pageRenderer: createPdfJsPageRenderer()
      }
    });
  }
);
