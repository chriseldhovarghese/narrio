import { useEffect, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
  type QueryDocumentSnapshot,
  type Firestore,
  type Unsubscribe
} from "firebase/firestore";
import { ensureAnonymousUser, getFirebase, isFirebaseConfigured } from "../services/firebase.js";

export interface GenerationSessionSummary {
  id: string;
  sessionDocId: string;
  jobId: string | null;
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
 * Lists recent chat sessions for the sidebar. The route token is the linked
 * generation job id because /create resumes chats by job id.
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
          collection(firestore, "sessions"),
          where("uid", "==", user.uid),
          limit(SESSION_LIMIT)
        );
        unsubscribe = onSnapshot(
          q,
          (snapshot) => {
            const baseSessions = snapshot.docs
              .map(summarizeSession)
              .sort(sortSessionsByActivity);
            setSessions(baseSessions);
            setLoading(false);
            void hydrateMissingSessionTitles(firestore, baseSessions, (nextSessions) => {
              if (!cancelled) setSessions(nextSessions.sort(sortSessionsByActivity));
            });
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
  const jobId = stringValue(data["token"]) ?? stringValue(data["jobId"]);
  return {
    id: jobId ?? snap.id,
    sessionDocId: snap.id,
    jobId: stringValue(data["jobId"]) ?? jobId ?? null,
    title: deriveTitle(data),
    status: String(data["status"] ?? "ACTIVE"),
    storyId: typeof data["storyId"] === "string" ? data["storyId"] : null,
    createdAtMs:
      timestampMs(data["createdAt"]) ??
      timestampMs(data["startedAt"]),
    lastActivityMs:
      timestampMs(data["lastMessageAt"]) ??
      timestampMs(data["updatedAt"]) ??
      timestampMs(data["createdAt"]) ??
      timestampMs(data["startedAt"])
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

async function hydrateMissingSessionTitles(
  firestore: Firestore,
  sessions: GenerationSessionSummary[],
  onHydrated: (sessions: GenerationSessionSummary[]) => void
): Promise<void> {
  const missing = sessions.filter((session) => session.title === "New story" && session.jobId);
  if (missing.length === 0) return;

  const hydrated = await Promise.all(
    sessions.map(async (session) => {
      if (session.title !== "New story" || !session.jobId) return session;
      try {
        const snap = await getDoc(doc(firestore, "generationJobs", session.jobId));
        if (!snap.exists()) return session;
        const title = deriveTitle(snap.data() as Record<string, unknown>);
        return { ...session, title };
      } catch {
        return session;
      }
    })
  );
  onHydrated(hydrated);
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function sortSessionsByActivity(left: GenerationSessionSummary, right: GenerationSessionSummary): number {
  return (right.lastActivityMs ?? right.createdAtMs ?? 0) - (left.lastActivityMs ?? left.createdAtMs ?? 0);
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
