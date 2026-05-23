import { HttpsError, type CallableRequest } from "firebase-functions/v2/https";

export function requireSignedInUid(
  auth: CallableRequest["auth"],
  message = "Sign in to continue."
): string {
  if (!auth?.uid) throw new HttpsError("unauthenticated", message);
  const firebaseClaim = (auth.token.firebase ?? {}) as { sign_in_provider?: unknown };
  if (firebaseClaim.sign_in_provider === "anonymous") {
    throw new HttpsError("permission-denied", "Create an account or log in to continue.");
  }
  return auth.uid;
}
