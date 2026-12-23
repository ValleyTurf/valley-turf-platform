// When a job photo is deleted, takes it off the website first, or the
// page would show a broken image. Best effort: a miss never blocks the
// delete itself.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";

export async function removePhotoFromWebsite(photoPath: string): Promise<void> {
  await Promise.all([
    supabaseServer.from("featured_gallery_photos").delete().eq("photo_path", photoPath),
    supabaseServer.from("before_after_pairs").delete().eq("before_path", photoPath),
    supabaseServer.from("before_after_pairs").delete().eq("after_path", photoPath),
  ]);
}
