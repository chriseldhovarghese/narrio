import { useEffect, useState } from "react";
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type QueryDocumentSnapshot,
  type Unsubscribe
} from "firebase/firestore";
import { ensureAnonymousUser, getFirebase, isFirebaseConfigured } from "../services/firebase.js";

export interface GenerationSessionSummary {
  id: string;
  title: string;
  status: string;
  storyId: string | null;
  createdAtMs: number | null;
  lastActivityMs: number | null;
}

interface UseSessionsResult {
  sessions: GenerationSessionSummary[];
  loading: boolean;
  errorMessage: string | null;
}

const SESSION_LIMIT = 30;

/**
 * Lists recent generation jobs as chat sessions for the sidebar. A finalized
 * session still opens the create thread, not the library journey.
 */
export function useSessions(): UseSessionsResult {
  const [sessions, setSessions] = useState<GenerationSessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured()) {
      setLoading(false);
      setSessions([]);
      return;
    }

    let cancelled = false;
    let unsubscribe: Unsubscribe | null = null;

    (async () => {
      try {
        const user = await ensureAnonymousUser();
        if (cancelled) return;
        const { firestore } = getFirebase();
        const q = query(
          collection(firestore, "generationJobs"),
          where("uid", "==", user.uid),
          where("track", "==", "generate"),
          orderBy("createdAt", "desc"),
          limit(SESSION_LIMIT)
        );
        unsubscribe = onSnapshot(
          q,
          (snapshot) => {
            setSessions(snapshot.docs.map(summarizeSession));
            setLoading(false);
          },
          (caught) => {
            setErrorMessage(caught instanceof Error ? caught.message : String(caught));
            setLoading(false);
          }
        );
      } catch (caught) {
        if (cancelled) return;
        setErrorMessage(caught instanceof Error ? caught.message : String(caught));
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  return { sessions, loading, errorMessage };
}

function summarizeSession(snap: QueryDocumentSnapshot): GenerationSessionSummary {
  const data = snap.data() as Record<string, unknown>;
  return {
    id: snap.id,
    title: deriveTitle(data),
    status: String(data["status"] ?? "PENDING"),
    storyId: typeof data["storyId"] === "string" ? data["storyId"] : null,
    createdAtMs: timestampMs(data["createdAt"]),
    lastActivityMs:
      timestampMs(data["completedAt"]) ??
      timestampMs(data["updatedAt"]) ??
      timestampMs(data["createdAt"])
  };
}

function deriveTitle(data: Record<string, unknown>): string {
  const title = data["title"];
  if (typeof title === "string" && title.trim().length > 0) return title;

  const firstUserMessage = data["firstUserMessage"];
  if (typeof firstUserMessage === "string" && firstUserMessage.trim().length > 0) {
    return firstUserMessage.trim().slice(0, 72);
  }

  const preferences = data["preferences"];
  if (preferences && typeof preferences === "object") {
    const fromPrefs = (preferences as Record<string, unknown>)["title"];
    if (typeof fromPrefs === "string" && fromPrefs.trim().length > 0) return fromPrefs;
  }
  const fileName = data["fileName"];
  if (typeof fileName === "string" && fileName.trim().length > 0) return fileName;
  return "New story";
}

function timestampMs(value: unknown): number | null {
  if (!value) return null;
  if (typeof value === "number") return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "object") {
    const candidate = value as { toDate?: () => Date; seconds?: number };
    if (typeof candidate.toDate === "function") return candidate.toDate().getTime();
    if (typeof candidate.seconds === "number") return candidate.seconds * 1000;
  }
  return null;
}
