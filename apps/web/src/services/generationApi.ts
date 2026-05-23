import { httpsCallable } from "firebase/functions";
import { collection, doc, onSnapshot, orderBy, query, type Unsubscribe } from "firebase/firestore";
import { ensureAnonymousUser, getFirebase } from "./firebase.js";

const CALLABLE_TIMEOUT_MS = 540_000;

export interface CreateGenerationJobInput {
  track: "generate" | "import";
  initialMessage?: string;
  preferences?: Record<string, unknown>;
  source?: {
    kind: "pdf" | "epub" | "txt";
    bucket: string;
    storagePath: string;
    contentType: string;
  };
  fileName?: string;
}

export interface CreateGenerationJobResult {
  jobId: string;
  status: string;
  sessionId?: string;
  sessionToken?: string;
}

export interface SendChatTurnInput {
  jobId: string;
  message: string;
}

export interface SendChatTurnResult {
  reply: string;
  document: string;
}

export interface ChatMessageDoc {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: Date | null;
}

export async function createGenerationJob(
  input: CreateGenerationJobInput
): Promise<CreateGenerationJobResult> {
  await ensureAnonymousUser();
  const { functions } = getFirebase();
  const callable = httpsCallable<CreateGenerationJobInput, CreateGenerationJobResult>(
    functions,
    "createGenerationJob",
    { timeout: CALLABLE_TIMEOUT_MS }
  );
  const result = await callable(input);
  return result.data;
}

export async function sendChatTurn(input: SendChatTurnInput): Promise<SendChatTurnResult> {
  await ensureAnonymousUser();
  const { functions } = getFirebase();
  const callable = httpsCallable<SendChatTurnInput, SendChatTurnResult>(
    functions,
    "sendChatTurn",
    { timeout: CALLABLE_TIMEOUT_MS }
  );
  const result = await callable(input);
  return result.data;
}

export interface PrepareGenerationPreviewResult {
  status: "PREVIEWING" | "PREVIEW_READY" | "NEEDS_REVIEW";
  nmd?: string;
  ssml?: string;
  rerunCount?: number;
}

export async function prepareGenerationPreview(jobId: string): Promise<PrepareGenerationPreviewResult> {
  await ensureAnonymousUser();
  const { functions } = getFirebase();
  const callable = httpsCallable<{ jobId: string }, PrepareGenerationPreviewResult>(
    functions,
    "prepareGenerationPreview",
    { timeout: CALLABLE_TIMEOUT_MS }
  );
  const result = await callable({ jobId });
  return result.data;
}

export async function updateGenerationPreview(input: {
  jobId: string;
  nmd: string;
}): Promise<{ status: "PREVIEW_READY"; nmd: string; ssml: string }> {
  await ensureAnonymousUser();
  const { functions } = getFirebase();
  const callable = httpsCallable<
    { jobId: string; nmd: string },
    { status: "PREVIEW_READY"; nmd: string; ssml: string }
  >(functions, "updateGenerationPreview", { timeout: CALLABLE_TIMEOUT_MS });
  const result = await callable(input);
  return result.data;
}

export async function publishGenerationJob(jobId: string): Promise<{ status: "DONE" }> {
  await ensureAnonymousUser();
  const { functions } = getFirebase();
  const callable = httpsCallable<{ jobId: string }, { status: "DONE" }>(
    functions,
    "publishGenerationJob",
    { timeout: CALLABLE_TIMEOUT_MS }
  );
  const result = await callable({ jobId });
  return result.data;
}

export function subscribeToJobMessages(
  jobId: string,
  onMessages: (messages: ChatMessageDoc[]) => void
): Unsubscribe {
  const { firestore } = getFirebase();
  const ref = query(
    collection(firestore, "generationJobs", jobId, "messages"),
    orderBy("createdAt", "asc")
  );
  return onSnapshot(ref, (snapshot) => {
    const messages: ChatMessageDoc[] = snapshot.docs.map((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      const createdAt = data["createdAt"];
      const createdAtDate = createdAt && typeof (createdAt as { toDate?: () => Date }).toDate === "function"
        ? (createdAt as { toDate: () => Date }).toDate()
        : null;
      return {
        id: docSnap.id,
        role: (data["role"] as ChatMessageDoc["role"]) ?? "user",
        content: String(data["content"] ?? ""),
        createdAt: createdAtDate
      };
    });
    onMessages(messages);
  });
}

export interface JobDocumentSnapshot {
  document: string;
  previewSsml: string;
  status: string;
  activity: string | null;
  errorMessage: string | null;
  storyId: string | null;
}

export function subscribeToJobDocument(
  jobId: string,
  onUpdate: (snapshot: JobDocumentSnapshot) => void
): Unsubscribe {
  const { firestore } = getFirebase();
  const ref = doc(firestore, "generationJobs", jobId);
  return onSnapshot(ref, (snapshot) => {
    const data = snapshot.data() ?? {};
    const document =
      String(data["enrichedNmd"] ?? "")
      || String(data["finalNmd"] ?? "")
      || String(data["finalNmdPreview"] ?? "")
      || String(data["structuredNmd"] ?? "")
      || String(data["draftDocument"] ?? "");
    const error = data["error"];
    const errorMessage =
      error && typeof error === "object" && typeof (error as Record<string, unknown>)["message"] === "string"
        ? String((error as Record<string, unknown>)["message"])
        : null;
    onUpdate({
      document,
      previewSsml: String(data["previewSsml"] ?? data["ssml"] ?? ""),
      status: String(data["status"] ?? "PENDING"),
      activity: typeof data["activity"] === "string" ? data["activity"] : null,
      errorMessage,
      storyId: typeof data["storyId"] === "string" ? data["storyId"] : null
    });
  });
}
