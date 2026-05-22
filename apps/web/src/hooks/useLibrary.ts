import { useEffect, useMemo, useRef, useState } from "react";
import { isFirebaseConfigured } from "../services/firebase.js";
import {
  mockLibraryStories,
  subscribeToLibraryStories,
  timestampToMillis,
  type LibraryStory
} from "../services/libraryApi.js";

export interface UseLibraryResult {
  stories: LibraryStory[];
  loading: boolean;
  errorMessage: string | null;
  usingMockData: boolean;
  newStoryIds: ReadonlySet<string>;
}

const NEW_STORY_GLOW_MS = 5000;

export function useLibrary(): UseLibraryResult {
  const [stories, setStories] = useState<LibraryStory[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [usingMockData, setUsingMockData] = useState(false);
  const [newStoryIds, setNewStoryIds] = useState<Set<string>>(() => new Set());
  const knownStoryIds = useRef<Set<string>>(new Set());
  const glowTimers = useRef<number[]>([]);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    if (!isFirebaseConfigured()) {
      knownStoryIds.current = new Set(mockLibraryStories.map((story) => story.id));
      setStories(mockLibraryStories);
      setLoading(false);
      setUsingMockData(true);
      return () => {
        active = false;
      };
    }

    setUsingMockData(false);
    setLoading(true);

    void subscribeToLibraryStories({
      onStories(nextStories) {
        if (!active) return;
        setStories(nextStories);
        setLoading(false);
        setErrorMessage(null);
        markNewStories(nextStories);
      },
      onError(error) {
        if (!active) return;
        setLoading(false);
        setErrorMessage(error.message);
      }
    })
      .then((nextUnsubscribe) => {
        if (active) {
          unsubscribe = nextUnsubscribe;
          return;
        }
        nextUnsubscribe();
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoading(false);
        setErrorMessage(error instanceof Error ? error.message : String(error));
      });

    return () => {
      active = false;
      unsubscribe?.();
      for (const timer of glowTimers.current) window.clearTimeout(timer);
      glowTimers.current = [];
    };
  }, []);

  const sortedStories = useMemo(
    () => [...stories].sort((left, right) => timestampToMillis(right.createdAt) - timestampToMillis(left.createdAt)),
    [stories]
  );

  function markNewStories(nextStories: LibraryStory[]) {
    const previous = knownStoryIds.current;
    const nextIds = new Set(nextStories.map((story) => story.id));

    if (previous.size > 0) {
      const addedIds = nextStories
        .map((story) => story.id)
        .filter((storyId) => !previous.has(storyId));

      if (addedIds.length > 0) {
        setNewStoryIds((current) => {
          const next = new Set(current);
          for (const storyId of addedIds) next.add(storyId);
          return next;
        });

        for (const storyId of addedIds) {
          const timer = window.setTimeout(() => {
            setNewStoryIds((current) => {
              const next = new Set(current);
              next.delete(storyId);
              return next;
            });
          }, NEW_STORY_GLOW_MS);
          glowTimers.current.push(timer);
        }
      }
    }

    knownStoryIds.current = nextIds;
  }

  return {
    stories: sortedStories,
    loading,
    errorMessage,
    usingMockData,
    newStoryIds
  };
}
