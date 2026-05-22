import { httpsCallable } from "firebase/functions";
import { ensureAnonymousUser, getFirebase } from "./firebase.js";

export interface DeleteGenerationSessionResult {
  ok: boolean;
  deletedSession: boolean;
  deletedJob: boolean;
  deletedDocuments: number;
}

export async function deleteGenerationSession(sessionId: string): Promise<DeleteGenerationSessionResult> {
  await ensureAnonymousUser();
  const { functions } = getFirebase();
  const callable = httpsCallable<{ sessionId: string }, DeleteGenerationSessionResult>(
    functions,
    "deleteGenerationSession"
  );
  const result = await callable({ sessionId });
  if (!result.data.ok) throw new Error("Session could not be deleted.");
  return result.data;
}
