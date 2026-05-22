import { useCallback, useEffect, useRef, useState } from "react";
import {
  createGenerationJob,
  finalizeGenerationJob,
  sendChatTurn,
  subscribeToJobDocument,
  subscribeToJobMessages,
  type ChatMessageDoc
} from "../services/generationApi.js";
import { isFirebaseConfigured } from "../services/firebase.js";
import { uploadImportFile, type UploadImportResult } from "../services/importApi.js";

export type ChatStatus = "idle" | "creating" | "sending" | "finalizing" | "error";
export type JobStatus = "PENDING" | "STRUCTURING" | "VALIDATING" | "ENRICHING" | "COMPILING" | "DONE" | "NEEDS_REVIEW" | "FAILED";

export interface UseGenerationChatResult {
  jobId: string | null;
  messages: ChatMessageDoc[];
  draftDocument: string;
  jobStatus: JobStatus;
  status: ChatStatus;
  errorMessage: string | null;
  firebaseConfigured: boolean;
  sendMessage: (text: string) => Promise<void>;
  finalize: () => Promise<void>;
  importFile: (file: File) => Promise<UploadImportResult>;
}

const PLACEHOLDER_GREETING: ChatMessageDoc = {
  id: "system-1",
  role: "assistant",
  content:
    "Welcome. Tell me about the story you'd like to make: a feeling, a hero, a setting. We'll shape it together.",
  createdAt: null
};

export function useGenerationChat(): UseGenerationChatResult {
  const [jobId, setJobId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageDoc[]>([PLACEHOLDER_GREETING]);
  const [draftDocument, setDraftDocument] = useState("");
  const [jobStatus, setJobStatus] = useState<JobStatus>("PENDING");
  const [status, setStatus] = useState<ChatStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const firebaseConfigured = isFirebaseConfigured();
  const unsubMessages = useRef<(() => void) | null>(null);
  const unsubDoc = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!jobId || !firebaseConfigured) return;
    unsubMessages.current?.();
    unsubDoc.current?.();
    unsubMessages.current = subscribeToJobMessages(jobId, (next) => {
      setMessages(next.length > 0 ? next : [PLACEHOLDER_GREETING]);
    });
    unsubDoc.current = subscribeToJobDocument(jobId, (document, jobState) => {
      setDraftDocument(document);
      setJobStatus(jobState as JobStatus);
    });
    return () => {
      unsubMessages.current?.();
      unsubDoc.current?.();
      unsubMessages.current = null;
      unsubDoc.current = null;
    };
  }, [jobId, firebaseConfigured]);

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      if (!firebaseConfigured) {
        setErrorMessage("Firebase is not configured for this environment.");
        setStatus("error");
        return;
      }

      setErrorMessage(null);
      try {
        if (!jobId) {
          setStatus("creating");
          const result = await createGenerationJob({ track: "generate", initialMessage: trimmed });
          setJobId(result.jobId);
          setStatus("sending");
          await sendChatTurn({ jobId: result.jobId, message: trimmed });
        } else {
          setStatus("sending");
          await sendChatTurn({ jobId, message: trimmed });
        }
        setStatus("idle");
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : String(caught);
        setErrorMessage(message);
        setStatus("error");
      }
    },
    [firebaseConfigured, jobId]
  );

  const finalize = useCallback(async () => {
    if (!jobId || !firebaseConfigured) return;
    setErrorMessage(null);
    setStatus("finalizing");
    try {
      await finalizeGenerationJob(jobId);
      setStatus("idle");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      setErrorMessage(message);
      setStatus("error");
    }
  }, [firebaseConfigured, jobId]);

  const importFile = useCallback(
    async (file: File): Promise<UploadImportResult> => {
      if (!firebaseConfigured) {
        setErrorMessage("Firebase is not configured for this environment.");
        setStatus("error");
        throw new Error("Firebase is not configured for this environment.");
      }
      setErrorMessage(null);
      return uploadImportFile(file);
    },
    [firebaseConfigured]
  );

  return {
    jobId,
    messages,
    draftDocument,
    jobStatus,
    status,
    errorMessage,
    firebaseConfigured,
    sendMessage,
    finalize,
    importFile
  };
}
