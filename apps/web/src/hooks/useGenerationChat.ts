import { useCallback, useEffect, useRef, useState } from "react";
import {
  createGenerationJob,
  prepareGenerationPreview,
  publishGenerationJob,
  sendChatTurn,
  subscribeToJobDocument,
  subscribeToJobMessages,
  updateGenerationPreview,
  type ChatMessageDoc
} from "../services/generationApi.js";
import { isFirebaseConfigured } from "../services/firebase.js";
import { uploadImportFile, type UploadImportResult } from "../services/importApi.js";

export type ChatStatus =
  | "idle"
  | "creating"
  | "uploading"
  | "sending"
  | "saving"
  | "building"
  | "publishing"
  | "error";
export type JobStatus = "PENDING" | "EXTRACTING" | "STRUCTURING" | "VALIDATING" | "ENRICHING" | "COMPILING" | "PREVIEWING" | "PREVIEW_READY" | "PUBLISHING" | "DONE" | "NEEDS_REVIEW" | "FAILED";

export interface UseGenerationChatResult {
  jobId: string | null;
  storyId: string | null;
  messages: ChatMessageDoc[];
  draftDocument: string;
  previewSsml: string;
  jobStatus: JobStatus;
  activity: string | null;
  status: ChatStatus;
  errorMessage: string | null;
  firebaseConfigured: boolean;
  sendMessage: (text: string, file?: File | null) => Promise<void>;
  savePreview: (nmd: string) => Promise<void>;
  buildPreview: () => Promise<void>;
  publish: () => Promise<void>;
  importFile: (file: File) => Promise<UploadImportResult>;
}

export interface UseGenerationChatOptions {
  initialJobId?: string | null;
  onJobId?: (jobId: string) => void;
}

const PLACEHOLDER_GREETING: ChatMessageDoc = {
  id: "system-1",
  role: "assistant",
  content:
    "Welcome. Tell me about the story you'd like to make: a feeling, a hero, a setting. We'll shape it together.",
  createdAt: null
};

export function useGenerationChat(options: UseGenerationChatOptions = {}): UseGenerationChatResult {
  const normalizedInitialJobId = normalizeJobId(options.initialJobId);
  const initialJobIdRef = useRef<string | null>(normalizedInitialJobId);
  const [jobId, setJobId] = useState<string | null>(normalizedInitialJobId);
  const [storyId, setStoryId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageDoc[]>(
    normalizedInitialJobId ? [] : [PLACEHOLDER_GREETING]
  );
  const [draftDocument, setDraftDocument] = useState("");
  const [previewSsml, setPreviewSsml] = useState("");
  const [jobStatus, setJobStatus] = useState<JobStatus>("PENDING");
  const [activity, setActivity] = useState<string | null>(null);
  const [status, setStatus] = useState<ChatStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const firebaseConfigured = isFirebaseConfigured();
  const unsubMessages = useRef<(() => void) | null>(null);
  const unsubDoc = useRef<(() => void) | null>(null);

  useEffect(() => {
    const nextJobId = normalizeJobId(options.initialJobId);
    if (nextJobId === initialJobIdRef.current) return;
    initialJobIdRef.current = nextJobId;
    setJobId(nextJobId);
    setStoryId(null);
    setDraftDocument("");
    setPreviewSsml("");
    setJobStatus("PENDING");
    setActivity(null);
    setStatus("idle");
    setErrorMessage(null);
    setMessages(nextJobId ? [] : [PLACEHOLDER_GREETING]);
  }, [options.initialJobId]);

  useEffect(() => {
    if (!jobId || !firebaseConfigured) return;
    unsubMessages.current?.();
    unsubDoc.current?.();
    unsubMessages.current = subscribeToJobMessages(jobId, (next) => {
      setMessages(next.length > 0 ? next : [PLACEHOLDER_GREETING]);
    });
    unsubDoc.current = subscribeToJobDocument(jobId, (snap) => {
      setDraftDocument(snap.document);
      setPreviewSsml(snap.previewSsml);
      setJobStatus(snap.status as JobStatus);
      setActivity(snap.activity);
      setStoryId(snap.storyId);
      if (snap.status === "FAILED" && snap.errorMessage) {
        setErrorMessage(snap.errorMessage);
        setStatus("error");
      }
    });
    return () => {
      unsubMessages.current?.();
      unsubDoc.current?.();
      unsubMessages.current = null;
      unsubDoc.current = null;
    };
  }, [jobId, firebaseConfigured]);

  const activateJob = useCallback(
    (nextJobId: string) => {
      initialJobIdRef.current = nextJobId;
      setJobId(nextJobId);
      options.onJobId?.(nextJobId);
    },
    [options.onJobId]
  );

  const sendMessage = useCallback(
    async (text: string, file?: File | null) => {
      const trimmed = text.trim();
      if (!trimmed && !file) return;

      if (!firebaseConfigured) {
        setErrorMessage("Firebase is not configured for this environment.");
        setStatus("error");
        return;
      }

      setErrorMessage(null);
      try {
        if (file) {
          setStatus("uploading");
          const result = await uploadImportFile(file);
          activateJob(result.jobId);
          setStatus("idle");
          return;
        }

        if (!jobId) {
          setStatus("creating");
          const result = await createGenerationJob({ track: "generate" });
          activateJob(result.jobId);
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
    [activateJob, firebaseConfigured, jobId]
  );

  const savePreview = useCallback(async (nmd: string) => {
    if (!jobId || !firebaseConfigured) return;
    setErrorMessage(null);
    setStatus("saving");
    try {
      await updateGenerationPreview({ jobId, nmd });
      setStatus("idle");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      setErrorMessage(message);
      setStatus("error");
    }
  }, [firebaseConfigured, jobId]);

  const buildPreview = useCallback(async () => {
    if (!jobId || !firebaseConfigured) return;
    setErrorMessage(null);
    setStatus("building");
    try {
      await prepareGenerationPreview(jobId);
      setStatus("idle");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      setErrorMessage(message);
      setStatus("error");
    }
  }, [firebaseConfigured, jobId]);

  const publish = useCallback(async () => {
    if (!jobId || !firebaseConfigured) return;
    setErrorMessage(null);
    setStatus("publishing");
    try {
      await publishGenerationJob(jobId);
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
      setStatus("uploading");
      try {
        const result = await uploadImportFile(file);
        activateJob(result.jobId);
        setStatus("idle");
        return result;
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : String(caught);
        setErrorMessage(message);
        setStatus("error");
        throw caught;
      }
    },
    [activateJob, firebaseConfigured]
  );

  return {
    jobId,
    storyId,
    messages,
    draftDocument,
    previewSsml,
    jobStatus,
    activity,
    status,
    errorMessage,
    firebaseConfigured,
    sendMessage,
    savePreview,
    buildPreview,
    publish,
    importFile
  };
}

function normalizeJobId(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}
