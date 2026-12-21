// Starts "Connect Google" for Search Console (admin only). Sends the
// browser to Google's sign-in with a one-time state value kept in a
// short-lived cookie.
import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { googleAuthUrl, googleOAuthConfigured } from "@/lib/googleOAuth";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  const origin = request.nextUrl.origin;
  if (!user || user.role !== "admin") return NextResponse.redirect(`${origin}/reports/website?google=admin_only`);
  if (!googleOAuthConfigured()) return NextResponse.redirect(`${origin}/reports/website?google=not_configured`);

  const state = randomBytes(16).toString("hex");
  const response = NextResponse.redirect(googleAuthUrl(origin, state));
  response.cookies.set("google_oauth_state", state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/api/google",
    maxAge: 600,
  });
  return response;
}
