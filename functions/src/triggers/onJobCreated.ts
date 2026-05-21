import { FieldValue } from "firebase-admin/firestore";
import { onDocumentCreated } from "firebase-functions/v2/firestore";

export const onJobCreated = onDocumentCreated("generationJobs/{jobId}", async (event) => {
  const snapshot = event.data;
  if (!snapshot) return;

  const job = snapshot.data();
  if (job["track"] !== "import") return;

  await snapshot.ref.collection("events").add({
    status: job["status"] ?? "PENDING",
    message: "Import job queued.",
    createdAt: FieldValue.serverTimestamp()
  });
});
