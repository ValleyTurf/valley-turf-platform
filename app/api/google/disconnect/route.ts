// Disconnects Search Console, Google Drive with ?for=google_drive, or a
// mailbox with ?for=gmail and its address in the form.
// (admin only).
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { disconnectGoogle, GOOGLE_PAGE, toGooglePurpose } from "@/lib/googleOAuth";

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  const origin = request.nextUrl.origin;
  const purpose = toGooglePurpose(request.nextUrl.searchParams.get("for"));
  const page = `${origin}${GOOGLE_PAGE[purpose]}`;
  if (!user || user.role !== "admin") return NextResponse.redirect(`${page}?google=admin_only`, 303);
  if (purpose === "gmail") {
    const mailbox = (await request.formData()).get("mailbox");
    if (typeof mailbox === "string" && mailbox) await disconnectGoogle(`gmail:${mailbox}`);
  } else {
    await disconnectGoogle(purpose);
  }
  return NextResponse.redirect(`${page}?google=disconnected`, 303);
}
