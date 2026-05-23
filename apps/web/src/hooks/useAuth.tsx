import {
  EmailAuthProvider,
  GoogleAuthProvider,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  linkWithCredential,
  linkWithPopup,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User
} from "firebase/auth";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";
import { getFirebase, isFirebaseConfigured, isSignedInUser } from "../services/firebase.js";

interface AuthContextValue {
  ready: boolean;
  user: User | null;
  isSignedIn: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!isFirebaseConfigured());
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured()) return;
    const { auth } = getFirebase();
    void setPersistence(auth, browserLocalPersistence).catch(() => undefined);
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(isSignedInUser(nextUser) ? nextUser : null);
      setReady(true);
    });
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const { auth } = getFirebase();
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    if (auth.currentUser?.isAnonymous) {
      try {
        await linkWithPopup(auth.currentUser, provider);
        return;
      } catch (caught) {
        if (!isCredentialAlreadyLinked(caught)) throw caught;
      }
    }
    await signInWithPopup(auth, provider);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const { auth } = getFirebase();
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    const { auth } = getFirebase();
    const normalizedEmail = email.trim();
    if (auth.currentUser?.isAnonymous) {
      try {
        await linkWithCredential(
          auth.currentUser,
          EmailAuthProvider.credential(normalizedEmail, password)
        );
        return;
      } catch (caught) {
        if (!isCredentialAlreadyLinked(caught)) throw caught;
      }
    }
    await createUserWithEmailAndPassword(auth, normalizedEmail, password);
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const normalizedEmail = email.trim();
    if (!normalizedEmail) throw new Error("Enter your email first.");
    const { auth } = getFirebase();
    await sendPasswordResetEmail(auth, normalizedEmail);
  }, []);

  const signOutUser = useCallback(async () => {
    const { auth } = getFirebase();
    await signOut(auth);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      user,
      isSignedIn: isSignedInUser(user),
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      resetPassword,
      signOutUser
    }),
    [ready, resetPassword, signInWithEmail, signInWithGoogle, signOutUser, signUpWithEmail, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider.");
  return value;
}

function isCredentialAlreadyLinked(caught: unknown): boolean {
  if (!caught || typeof caught !== "object") return false;
  const code = (caught as { code?: unknown }).code;
  return code === "auth/credential-already-in-use" || code === "auth/email-already-in-use";
}
