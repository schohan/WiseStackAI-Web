import { createAuthClient } from "better-auth/client";
import { authPublicBaseURL } from "./config";

export const authClient = createAuthClient({
  baseURL: authPublicBaseURL,
});
