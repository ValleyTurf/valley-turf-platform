// Google sends the browser back here after "Connect Google". Checks the
// one-time state, trades the code for a refresh token, saves it
// encrypted, and returns to the page it was started from.
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { exchangeCodeAndSave, GOOGLE_PAGE, toGooglePurpose } from "@/lib/googleOAuth";

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const purpose = toGooglePurpose(request.cookies.get("google_oauth_state")?.value.split(".")[0]);
  const back = (status: string, message?: string) => {
    const url = new URL(GOOGLE_PAGE[purpose], origin);
    url.searchParams.set("google", status);
    if (message) url.searchParams.set("msg", message.slice(0, 200));
    const response = NextResponse.redirect(url);
    response.cookies.set("google_oauth_state", "", { path: "/api/google", maxAge: 0 });
    return response;
  };

  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return back("admin_only");

  const params = request.nextUrl.searchParams;
  if (params.get("error")) return back("error", params.get("error") === "access_denied" ? "You canceled the Google sign-in." : params.get("error") ?? undefined);

  const state = params.get("state");
  const expected = request.cookies.get("google_oauth_state")?.value;
  const code = params.get("code");
  if (!state || !expected || state !== expected || !code) return back("error", "The sign-in link expired. Try Connect Google again.");

  try {
    await exchangeCodeAndSave(code, origin, user.name, purpose);
    return back("connected");
  } catch (error) {
    return back("error", error instanceof Error ? error.message : String(error));
  }
}
