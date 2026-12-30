// The Unsubscribe button mail apps show next to the sender. They post here
// directly (RFC 8058), so there's no page to confirm on.
import { NextResponse } from "next/server";
import { stopPromotions } from "@/lib/unsubscribe";

export async function POST(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return new NextResponse(null, { status: (await stopPromotions(token)) ? 200 : 400 });
}
