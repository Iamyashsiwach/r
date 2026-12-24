import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Both are safe in browser code: the publishable key only grants the anon role.
  env: {
    AMPLIFY_BACKEND_URL: process.env.AMPLIFY_BACKEND_URL,
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
  },
};

export default nextConfig;
