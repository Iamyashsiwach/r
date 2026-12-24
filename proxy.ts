import { NextResponse, type NextRequest } from "next/server";
import { createServerAuth } from "@aws-amplifygen3/auth-js/server";

// Saves the session cookie when the backend renews it, which a server component can't do.
// The pages and routes check the user themselves; this redirect is only a shortcut.
export async function proxy(request: NextRequest) {
  // The website can be online before the backend is: nobody can be signed in then.
  if (!process.env.AMPLIFY_BACKEND_URL) return NextResponse.redirect(new URL("/login", request.url));
  const response = NextResponse.next();
  const { data } = await createServerAuth({
    baseUrl: `${process.env.AMPLIFY_BACKEND_URL}/auth`,
    publishableKey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!,
    cookies: request.cookies,
    setCookies: (all) => all.forEach(({ name, value, options }) => response.cookies.set(name, value, options)),
  }).getUser();
  return data.user ? response : NextResponse.redirect(new URL("/login", request.url));
}

export const config = { matcher: "/console/:path*" };
