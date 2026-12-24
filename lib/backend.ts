import { createClient } from "@aws-amplifygen3/backend-client-js";

// Browser only, for sign-in. The app's data never goes through this client.
let client: ReturnType<typeof createClient> | undefined;
export const backend = () =>
  (client ??= createClient(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!, {
    auth: { sessionStore: "cookie" }, // lets our server read the session when the backend is on another host
  }));
