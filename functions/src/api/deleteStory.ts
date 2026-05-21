import { onCall } from "firebase-functions/v2/https";

export const deleteStory = onCall(() => {
  return {
    ok: false,
    message: "deleteStory is not implemented yet."
  };
});
