// The QR picture for one campaign, drawn when its card is opened on Links &
// QR Codes. They used to be built into the page, which made it 2.4 MB.
import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { generateBrandedQrCode } from "@/lib/qrcode";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const { data } = await supabaseServer.from("campaigns").select("slug").eq("slug", slug).maybeSingle();
  if (!data) return new NextResponse("Not found", { status: 404 });

  const dataUrl = await generateBrandedQrCode(`https://go.valleyturfrevival.com/r/${data.slug as string}`);
  const png = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");

  return new NextResponse(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=86400" },
  });
}
