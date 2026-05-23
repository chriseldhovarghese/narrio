import { onCall } from "firebase-functions/v2/https";
import { requireSignedInUid } from "./auth.js";

export const createSession = onCall((request) => {
  requireSignedInUid(request.auth, "Sign in to create a session.");
  return {
    ok: false,
    message: "createSession is not implemented yet."
  };
});
