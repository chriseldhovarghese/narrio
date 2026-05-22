import { httpsCallable } from "firebase/functions";
import { collection, doc, onSnapshot, orderBy, query, type Unsubscribe } from "firebase/firestore";
import { ensureAnonymousUser, getFirebase } from "./firebase.js";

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
    "createGenerationJob"
  );
  const result = await callable(input);
  return result.data;
}

export async function sendChatTurn(input: SendChatTurnInput): Promise<SendChatTurnResult> {
  await ensureAnonymousUser();
  const { functions } = getFirebase();
  const callable = httpsCallable<SendChatTurnInput, SendChatTurnResult>(functions, "sendChatTurn");
  const result = await callable(input);
  return result.data;
}

export interface FinalizeJobResult {
  status: "DONE" | "NEEDS_REVIEW";
  nmd: string;
  ssml: string;
  rerunCount: number;
}

export async function finalizeGenerationJob(jobId: string): Promise<FinalizeJobResult> {
  await ensureAnonymousUser();
  const { functions } = getFirebase();
  const callable = httpsCallable<{ jobId: string }, FinalizeJobResult>(functions, "finalizeGenerationJob");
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
  status: string;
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
      || String(data["structuredNmd"] ?? "")
      || String(data["draftDocument"] ?? "");
    onUpdate({
      document,
      status: String(data["status"] ?? "PENDING"),
      storyId: typeof data["storyId"] === "string" ? data["storyId"] : null
    });
  });
}
