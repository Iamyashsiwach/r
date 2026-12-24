import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createServerAuth } from "@aws-amplifygen3/auth-js/server";
import { GatewayError } from "./gateway";

export async function currentUser() {
  if (!process.env.AMPLIFY_BACKEND_URL) return null;
  const auth = createServerAuth({
    baseUrl: `${process.env.AMPLIFY_BACKEND_URL}/auth`,
    publishableKey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!,
    cookies: await cookies(),
  });
  const { data } = await auth.getUser();
  return data.user;
}

/** For pages and server actions. */
export async function requireUser() {
  return (await currentUser()) ?? redirect("/login");
}

/** For route handlers, where a redirect would confuse fetch(). */
export async function requireUserId() {
  const user = await currentUser();
  if (!user) throw new GatewayError(401, "signed_out", "Your session ended. Sign in again.");
  return user.id;
}
