import { onCall } from "firebase-functions/v2/https";

export const createStory = onCall(() => {
  return {
    ok: false,
    message: "createStory is not implemented yet."
  };
});
