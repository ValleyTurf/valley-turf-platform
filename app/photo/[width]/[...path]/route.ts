// Our own photo resizer (lib/imageSizes.ts says why). Public, like the
// website photos it serves. A job photo's small copy is made the first
// time it's asked for and kept in storage; Vercel's edge keeps it after
// that. Location and camera details in the photo file are left out.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { readPhotoRequest, smallCopyPath } from "@/lib/imageSizes";
import { supabaseServer } from "@/lib/supabase-server";
import { PHOTO_BUCKET } from "@/lib/visitNotes";

export const runtime = "nodejs";
export const maxDuration = 30;

const YEAR = "public, max-age=31536000, immutable";

function picture(body: Uint8Array): Response {
  return new Response(new Uint8Array(body), {
    headers: { "Content-Type": "image/webp", "Cache-Control": YEAR, "CDN-Cache-Control": YEAR },
  });
}

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=60" } });

async function shrink(original: Uint8Array, width: number): Promise<Uint8Array> {
  return sharp(original)
    .rotate() // phones save photos sideways with a note to turn them
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 75 })
    .toBuffer();
}

async function stored(path: string): Promise<Uint8Array | null> {
  const { data } = await supabaseServer.storage.from(PHOTO_BUCKET).download(path);
  return data ? new Uint8Array(await data.arrayBuffer()) : null;
}

export async function GET(_request: Request, { params }: { params: Promise<{ width: string; path: string[] }> }) {
  const { width, path } = await params;
  const photo = readPhotoRequest(width, path);
  if (!photo) return notFound();

  try {
    if (photo.kind === "site") {
      const file = await readFile(join(process.cwd(), "public", photo.path)).catch(() => null);
      return file ? picture(await shrink(file, photo.width)) : notFound();
    }

    const copyPath = smallCopyPath(photo.path, photo.width);
    const copy = await stored(copyPath);
    if (copy) return picture(copy);

    const original = await stored(photo.path);
    if (!original) return notFound();

    const small = await shrink(original, photo.width);
    const { error } = await supabaseServer.storage
      .from(PHOTO_BUCKET)
      .upload(copyPath, small, { contentType: "image/webp", cacheControl: "31536000", upsert: true });
    if (error) console.error("Couldn't keep a small copy:", error.message);
    return picture(small);
  } catch (error) {
    console.error("Photo resize failed:", photo.path, error);
    return new Response("Couldn't load that photo", { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
