import { onCall } from "firebase-functions/v2/https";
import { requireSignedInUid } from "./auth.js";

export const createStory = onCall((request) => {
  requireSignedInUid(request.auth, "Sign in to create a story.");
  return {
    ok: false,
    message: "createStory is not implemented yet."
  };
});
