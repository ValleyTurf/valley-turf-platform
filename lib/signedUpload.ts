// Sends a file straight from the browser to Supabase Storage using the
// one-time upload link the server made. This is the same request
// supabase-js's uploadToSignedUrl makes, written out by hand: importing
// that library here put 230 KB of code on every CRM page (OfflineSync is
// in the layout) and on the public quote form, just for this one call
// (2026-12-25).
//
// The public key is safe in the browser; what authorizes the upload is the
// short-lived token.
export async function uploadToSignedUrl(
  bucket: string,
  path: string,
  token: string,
  file: Blob
): Promise<{ error: { message: string } | null }> {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const cleanPath = path.replace(/^\/|\/$/g, "").replace(/\/+/g, "/");
  const url = new URL(
    `${process.env.NEXT_PUBLIC_SUPABASE_URL!}/storage/v1/object/upload/sign/${bucket}/${cleanPath}`
  );
  url.searchParams.set("token", token);

  const body = new FormData();
  body.append("cacheControl", "3600");
  body.append("", file);

  try {
    const response = await fetch(url, {
      method: "PUT",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "x-upsert": "false" },
      body,
    });
    if (response.ok) return { error: null };
    const details = (await response.json().catch(() => null)) as { message?: string; error?: string } | null;
    return { error: { message: details?.message || details?.error || `Upload failed (${response.status}).` } };
  } catch (error) {
    // No signal: the caller recognizes the browser's own wording.
    return { error: { message: error instanceof Error ? error.message : "Failed to fetch" } };
  }
}
