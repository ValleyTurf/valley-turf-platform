// Starts "Connect Google" (admin only) for Search Console, or for Google
// Drive backups with ?for=google_drive, or a mailbox with ?for=gmail. Sends the
// browser to Google's sign-in with a one-time state value kept in a
// short-lived cookie.
import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { GOOGLE_PAGE, googleAuthUrl, googleOAuthConfigured, toGooglePurpose } from "@/lib/googleOAuth";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  const origin = request.nextUrl.origin;
  const purpose = toGooglePurpose(request.nextUrl.searchParams.get("for"));
  const page = `${origin}${GOOGLE_PAGE[purpose]}`;
  if (!user || user.role !== "admin") return NextResponse.redirect(`${page}?google=admin_only`);
  if (!googleOAuthConfigured()) return NextResponse.redirect(`${page}?google=not_configured`);

  // Which connection this is travels in the state, which the cookie vouches for.
  const state = `${purpose}.${randomBytes(16).toString("hex")}`;
  const response = NextResponse.redirect(googleAuthUrl(origin, state, purpose));
  response.cookies.set("google_oauth_state", state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/api/google",
    maxAge: 600,
  });
  return response;
}
