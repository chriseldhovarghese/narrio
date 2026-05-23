import { Chrome, Lock, Mail, Sparkles, UserPlus, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useAuth } from "../../hooks/useAuth.js";
import "./auth.css";

export type AuthMode = "login" | "signup";

interface AuthModalProps {
  open: boolean;
  mode: AuthMode;
  onClose: () => void;
  onModeChange: (mode: AuthMode) => void;
}

export function AuthModal({ open, mode, onClose, onModeChange }: AuthModalProps) {
  const { signInWithGoogle, signInWithEmail, signUpWithEmail, resetPassword } = useAuth();
  const emailId = useId();
  const passwordId = useId();
  const emailRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"google" | "email" | "reset" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setMessage(null);
    const id = window.setTimeout(() => emailRef.current?.focus(), 80);
    return () => window.clearTimeout(id);
  }, [open, mode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  const title = mode === "login" ? "Log in to Narrio" : "Create your Narrio account";
  const submitLabel = mode === "login" ? "Log in" : "Create account";

  async function handleGoogle() {
    setBusy("google");
    setError(null);
    setMessage(null);
    try {
      await signInWithGoogle();
      onClose();
    } catch (caught) {
      setError(authErrorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError("Enter an email and password to continue.");
      return;
    }
    setBusy("email");
    setError(null);
    setMessage(null);
    try {
      if (mode === "login") await signInWithEmail(email, password);
      else await signUpWithEmail(email, password);
      onClose();
    } catch (caught) {
      setError(authErrorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function handleReset() {
    setBusy("reset");
    setError(null);
    setMessage(null);
    try {
      await resetPassword(email);
      setMessage("Password reset email sent.");
    } catch (caught) {
      setError(authErrorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
      <button className="auth-modal__scrim" type="button" aria-label="Close login dialog" onClick={onClose} />
      <section className="auth-card">
        <button className="auth-card__close" type="button" onClick={onClose} aria-label="Close">
          <X size={16} strokeWidth={1.8} aria-hidden="true" />
        </button>

        <div className="auth-card__mark" aria-hidden="true">
          <Sparkles size={18} strokeWidth={1.8} />
        </div>
        <p className="auth-card__eyebrow">Narrio Studio</p>
        <h2 id="auth-modal-title">{title}</h2>
        <p className="auth-card__copy">
          Save sessions, import manuscripts, generate previews, and send finished stories to your library.
        </p>

        <button
          type="button"
          className="auth-card__google"
          onClick={() => void handleGoogle()}
          disabled={busy !== null}
        >
          <Chrome size={16} strokeWidth={1.8} aria-hidden="true" />
          {busy === "google" ? "Connecting..." : "Continue with Google"}
        </button>

        <div className="auth-card__divider">
          <span />
          <small>Email</small>
          <span />
        </div>

        <form className="auth-card__form" onSubmit={(event) => void handleSubmit(event)}>
          <label className="auth-field" htmlFor={emailId}>
            <span>Email address</span>
            <span className="auth-field__control">
              <Mail size={15} strokeWidth={1.8} aria-hidden="true" />
              <input
                ref={emailRef}
                id={emailId}
                type="email"
                value={email}
                onChange={(event) => setEmail(event.currentTarget.value)}
                autoComplete="email"
                placeholder="you@example.com"
              />
            </span>
          </label>

          <label className="auth-field" htmlFor={passwordId}>
            <span>Password</span>
            <span className="auth-field__control">
              <Lock size={15} strokeWidth={1.8} aria-hidden="true" />
              <input
                id={passwordId}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.currentTarget.value)}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                minLength={6}
                placeholder="Minimum 6 characters"
              />
            </span>
          </label>

          {error && <p className="auth-card__error" role="alert">{error}</p>}
          {message && <p className="auth-card__message" role="status">{message}</p>}

          <button type="submit" className="auth-card__submit" disabled={busy !== null}>
            {mode === "signup" && <UserPlus size={15} strokeWidth={1.8} aria-hidden="true" />}
            {busy === "email" ? "Working..." : submitLabel}
          </button>
        </form>

        <div className="auth-card__switch">
          {mode === "login" ? (
            <>
              <button type="button" onClick={() => void handleReset()} disabled={busy !== null}>
                Forgot password?
              </button>
              <button type="button" onClick={() => onModeChange("signup")} disabled={busy !== null}>
                Create account
              </button>
            </>
          ) : (
            <button type="button" onClick={() => onModeChange("login")} disabled={busy !== null}>
              Already have an account? Log in
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

function authErrorMessage(caught: unknown): string {
  if (!caught || typeof caught !== "object") {
    return caught instanceof Error ? caught.message : String(caught);
  }
  const code = (caught as { code?: unknown }).code;
  if (code === "auth/popup-closed-by-user") return "The Google sign-in window was closed.";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password") {
    return "Email or password is not correct.";
  }
  if (code === "auth/user-not-found") return "No account exists for that email.";
  if (code === "auth/email-already-in-use") return "That email already has an account. Log in instead.";
  if (code === "auth/weak-password") return "Use a password with at least 6 characters.";
  if (code === "auth/unauthorized-domain") {
    return "This domain is not authorized for Firebase Auth yet.";
  }
  return caught instanceof Error ? caught.message : "Authentication failed. Try again.";
}
