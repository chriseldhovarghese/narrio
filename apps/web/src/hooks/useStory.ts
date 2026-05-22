import { useEffect, useMemo, useState } from "react";
import { isFirebaseConfigured } from "../services/firebase.js";
import {
  subscribeToStoryJourney,
  type JourneyModule,
  type JourneyStory
} from "../services/storyApi.js";

export interface UseStoryResult {
  story: JourneyStory | null;
  modules: JourneyModule[];
  loading: boolean;
  errorMessage: string | null;
}

export function useStory(storyId: string | undefined): UseStoryResult {
  const [story, setStory] = useState<JourneyStory | null>(null);
  const [modules, setModules] = useState<JourneyModule[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    setStory(null);
    setModules([]);

    if (!storyId) {
      setLoading(false);
      setErrorMessage("No story id was provided.");
      return () => {
        active = false;
      };
    }

    if (!isFirebaseConfigured()) {
      setLoading(false);
      setErrorMessage("Firebase is not configured for this environment.");
      return () => {
        active = false;
      };
    }

    setLoading(true);
    setErrorMessage(null);

    void subscribeToStoryJourney(storyId, {
      onStory(nextStory) {
        if (!active) return;
        setStory(nextStory);
        if (!nextStory) setLoading(false);
      },
      onModules(nextModules) {
        if (!active) return;
        setModules(nextModules);
        setLoading(false);
      },
      onError(error) {
        if (!active) return;
        setErrorMessage(error.message);
        setLoading(false);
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
        setErrorMessage(error instanceof Error ? error.message : String(error));
        setLoading(false);
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [storyId]);

  const sortedModules = useMemo(
    () => [...modules].sort((left, right) => left.order - right.order),
    [modules]
  );

  return {
    story,
    modules: sortedModules,
    loading,
    errorMessage
  };
}
