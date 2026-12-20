// "Send me a test" on Account > Notifications: pushes to the signed-in
// user's own devices only, and says how many devices the server has for
// them, so a missing subscription shows up right away.
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { sendTestPushToUser } from "@/lib/webPush";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const sample = request.nextUrl.searchParams.get("sample") === "payment" ? "payment" : "basic";
  const result = await sendTestPushToUser(user.id, sample);
  return NextResponse.json(result, { status: result.error ? 500 : 200 });
}
