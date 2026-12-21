// Disconnects the Google account used for Search Console (admin only).
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { disconnectGoogle } from "@/lib/googleOAuth";

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  const origin = request.nextUrl.origin;
  if (!user || user.role !== "admin") return NextResponse.redirect(`${origin}/reports/website?google=admin_only`, 303);
  await disconnectGoogle();
  return NextResponse.redirect(`${origin}/reports/website?google=disconnected`, 303);
}
