// Opens a books document through a one-minute link. ?download=1 saves it
// under its own name instead of showing it.
import { NextResponse, type NextRequest } from "next/server";
import { requireBooks } from "@/lib/booksAccess";
import { DOCUMENTS_BUCKET, getDocument } from "@/lib/booksDocuments";
import { supabaseServer } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireBooks();
  } catch {
    return NextResponse.json({ error: "You don't have access to Financials." }, { status: 403 });
  }

  const { id } = await params;
  const document = /^[0-9a-f-]{36}$/.test(id) ? await getDocument(id) : null;
  if (!document) return NextResponse.json({ error: "That document is gone." }, { status: 404 });

  const download = request.nextUrl.searchParams.get("download") === "1";
  // Commas and the like come out as codes in the saved file's name.
  const saveAs = document.name.replace(/[^\p{L}\p{N} ._()-]+/gu, "").replace(/ {2,}/g, " ");
  const { data, error } = await supabaseServer.storage
    .from(DOCUMENTS_BUCKET)
    .createSignedUrl(document.path, 60, download ? { download: saveAs } : undefined);
  if (error || !data) return NextResponse.json({ error: "Couldn't open that file." }, { status: 500 });

  return NextResponse.redirect(data.signedUrl);
}
