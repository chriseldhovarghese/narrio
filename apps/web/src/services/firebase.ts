import { initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, signInAnonymously, type Auth, type User } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getFunctions, type Functions } from "firebase/functions";
import { getStorage, type FirebaseStorage } from "firebase/storage";

export interface NarrioFirebaseHandles {
  app: FirebaseApp;
  auth: Auth;
  firestore: Firestore;
  functions: Functions;
  storage: FirebaseStorage;
}

let cached: NarrioFirebaseHandles | null = null;
let pendingAnonymousUser: Promise<User> | null = null;

export function isFirebaseConfigured(): boolean {
  return Boolean(import.meta.env.VITE_FIREBASE_API_KEY);
}

export function getFirebase(): NarrioFirebaseHandles {
  if (cached) return cached;
  if (!isFirebaseConfigured()) {
    throw new Error(
      "Firebase is not configured. Set VITE_FIREBASE_API_KEY and friends to enable callables."
    );
  }

  const config: Record<string, string> = {};
  const env = import.meta.env;
  if (env.VITE_FIREBASE_API_KEY) config["apiKey"] = env.VITE_FIREBASE_API_KEY;
  if (env.VITE_FIREBASE_AUTH_DOMAIN) config["authDomain"] = env.VITE_FIREBASE_AUTH_DOMAIN;
  if (env.VITE_FIREBASE_PROJECT_ID) config["projectId"] = env.VITE_FIREBASE_PROJECT_ID;
  if (env.VITE_FIREBASE_STORAGE_BUCKET) config["storageBucket"] = env.VITE_FIREBASE_STORAGE_BUCKET;
  if (env.VITE_FIREBASE_MESSAGING_SENDER_ID) config["messagingSenderId"] = env.VITE_FIREBASE_MESSAGING_SENDER_ID;
  if (env.VITE_FIREBASE_APP_ID) config["appId"] = env.VITE_FIREBASE_APP_ID;

  const app = initializeApp(config);
  const auth = getAuth(app);
  const firestore = getFirestore(app);
  const functions = getFunctions(app, import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION ?? "us-central1");
  const storage = getStorage(app);

  cached = { app, auth, firestore, functions, storage };
  return cached;
}

export async function ensureAnonymousUser(): Promise<User> {
  const { auth } = getFirebase();
  if (auth.currentUser) return auth.currentUser;
  if (pendingAnonymousUser) return pendingAnonymousUser;

  const userPromise = new Promise<User>((resolve, reject) => {
    const unsubscribe = auth.onAuthStateChanged((user) => {
      if (user) {
        unsubscribe();
        resolve(user);
      }
    });
    signInAnonymously(auth).catch((error) => {
      unsubscribe();
      reject(error instanceof Error ? error : new Error(String(error)));
    });
  }).finally(() => {
    pendingAnonymousUser = null;
  });
  pendingAnonymousUser = userPromise;

  return userPromise;
}
