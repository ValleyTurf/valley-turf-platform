// Disconnects Search Console, or Google Drive with ?for=google_drive
// (admin only).
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { disconnectGoogle, GOOGLE_PAGE, type GooglePurpose } from "@/lib/googleOAuth";

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  const origin = request.nextUrl.origin;
  const purpose: GooglePurpose =
    request.nextUrl.searchParams.get("for") === "google_drive" ? "google_drive" : "search_console";
  const page = `${origin}${GOOGLE_PAGE[purpose]}`;
  if (!user || user.role !== "admin") return NextResponse.redirect(`${page}?google=admin_only`, 303);
  await disconnectGoogle(purpose);
  return NextResponse.redirect(`${page}?google=disconnected`, 303);
}
