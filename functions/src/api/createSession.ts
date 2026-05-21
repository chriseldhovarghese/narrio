import { onCall } from "firebase-functions/v2/https";

export const createSession = onCall(() => {
  return {
    ok: false,
    message: "createSession is not implemented yet."
  };
});
