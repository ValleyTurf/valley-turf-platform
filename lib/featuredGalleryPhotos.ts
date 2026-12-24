// ROADMAP.md Fresh Ideas #6 -- photo-based before/after gallery sourced
// from real visit photos instead of hand-picked stock-style images. See
// migration 073_add_gallery_consent_and_featured_photos.sql.
//
// Photos themselves already exist in visit_notes.photo_paths (captured
// via My Day / the customer page, see lib/visitNotes.ts) and in
// jobber_job_notes.photo_paths (imported from Jobber) -- this file only
// adds "which of those are on the website". Photo use is on for every
// customer unless it's switched off on their Property Profile (migration
// 151). Picks are kept via a small join table (featured_gallery_photos)
// that references existing photo_paths rather than duplicating any photo
// data.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { selectByIds } from "@/lib/selectByIds";
import { typicalTurf, type TurfSizeRow } from "@/lib/typicalTurfLogic";
import { visitNotePhotoUrl } from "@/lib/visitNotes";

const NOTE_COLUMNS_VISIT = "id, jobber_visit_id, jobber_client_id, photo_paths, created_at";
const NOTE_COLUMNS_JOBBER = "id, jobber_job_id, jobber_client_id, photo_paths, jobber_created_at";

// Browsers can't show HEIC, and Jobber notes can hold PDFs.
const SHOWABLE = /\.(jpe?g|png|webp)$/i;

export type GalleryPhoto = {
  jobberClientId: string;
  customerName: string;
  city: string | null;
  // The visit, or the Jobber job for photos imported from Jobber.
  sourceId: string;
  photoPath: string;
  photoUrl: string;
  takenAt: string | null;
  featured: boolean;
  // Passed over with "Don't use" (migration 152).
  hidden: boolean;
};

type PhotoCustomerRow = {
  jobber_client_id: string;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  city: string | null;
  gallery_consent: boolean;
};

type VisitNotePhotoRow = {
  id: string;
  jobber_visit_id: string;
  jobber_client_id: string;
  photo_paths: string[] | null;
  created_at: string;
};

type JobberNotePhotoRow = {
  id: string;
  jobber_job_id: string;
  jobber_client_id: string;
  photo_paths: string[] | null;
  jobber_created_at: string | null;
};

// Marketing > Photo Gallery: every photo we may use, newest first, from
// both visit notes and the notes imported from Jobber. Customers with
// photo use switched off are left out. Throws when it can't be read, so
// the page doesn't pretend there are no photos. Pass a client id for just
// one customer's photos.
export async function getGalleryPhotos(clientId?: string): Promise<GalleryPhoto[]> {
  const [visitNotes, jobberNotes, featured, hidden] = await Promise.all([
    fetchAllRows<VisitNotePhotoRow>((from, to) => {
      const query = supabaseServer.from("visit_notes").select(NOTE_COLUMNS_VISIT).neq("photo_paths", "{}");
      return (clientId ? query.eq("jobber_client_id", clientId) : query).order("id").range(from, to);
    }),
    fetchAllRows<JobberNotePhotoRow>((from, to) => {
      const query = supabaseServer.from("jobber_job_notes").select(NOTE_COLUMNS_JOBBER).neq("photo_paths", "{}");
      return (clientId ? query.eq("jobber_client_id", clientId) : query).order("id").range(from, to);
    }),
    fetchAllRows<{ photo_path: string }>((from, to) =>
      supabaseServer.from("featured_gallery_photos").select("photo_path").order("photo_path").range(from, to)
    ),
    fetchAllRows<{ photo_path: string }>((from, to) =>
      supabaseServer.from("hidden_gallery_photos").select("photo_path").order("photo_path").range(from, to)
    ),
  ]);
  const failed = visitNotes.error ?? jobberNotes.error ?? featured.error;
  if (failed) throw new Error(`Could not load photos: ${failed.message}`);

  const sources = [
    ...visitNotes.data.map((n) => ({
      clientId: n.jobber_client_id,
      sourceId: n.jobber_visit_id,
      paths: n.photo_paths ?? [],
      takenAt: n.created_at as string | null,
    })),
    ...jobberNotes.data.map((n) => ({
      clientId: n.jobber_client_id,
      sourceId: n.jobber_job_id,
      paths: n.photo_paths ?? [],
      takenAt: n.jobber_created_at,
    })),
  ];

  const customers = await selectByIds<PhotoCustomerRow>(
    "customers",
    "jobber_client_id, full_name, first_name, last_name, company_name, city, gallery_consent",
    "jobber_client_id",
    sources.map((n) => n.clientId)
  );
  if (customers.error) throw new Error(`Could not load photos: ${customers.error}`);
  const customerById = new Map(customers.rows.map((c) => [c.jobber_client_id, c]));

  // Before migration 152 is run nothing is hidden yet; the page still works.
  if (hidden.error) console.error("Hidden gallery photos lookup failed:", hidden.error.message);
  const hiddenPaths = new Set(hidden.data.map((r) => r.photo_path));
  const featuredPaths = new Set(featured.data.map((r) => r.photo_path));
  const seen = new Set<string>();
  const photos: GalleryPhoto[] = [];

  for (const note of sources) {
    const customer = customerById.get(note.clientId);
    if (!customer?.gallery_consent) continue;
    for (const path of note.paths) {
      if (seen.has(path) || !SHOWABLE.test(path)) continue;
      seen.add(path);
      photos.push({
        jobberClientId: note.clientId,
        customerName:
          customer.full_name ||
          [customer.first_name, customer.last_name].filter(Boolean).join(" ") ||
          customer.company_name ||
          "Customer",
        city: customer.city?.trim() || null,
        sourceId: note.sourceId,
        photoPath: path,
        photoUrl: visitNotePhotoUrl(path),
        takenAt: note.takenAt,
        featured: featuredPaths.has(path),
        hidden: hiddenPaths.has(path),
      });
    }
  }

  return photos.sort((a, b) => (b.takenAt ?? "").localeCompare(a.takenAt ?? ""));
}

// Duplicate feature (double click, two tabs) hits the unique(photo_path)
// constraint -- treated as a no-op success rather than surfaced as an
// error, since the end state Ryan wants ("this photo is featured") is
// already true either way.
export async function featurePhoto(
  jobberClientId: string,
  jobberVisitId: string,
  photoPath: string,
  actorUserId: string | null
): Promise<{ error: string | null }> {
  const { error } = await supabaseServer.from("featured_gallery_photos").insert({
    jobber_client_id: jobberClientId,
    jobber_visit_id: jobberVisitId,
    photo_path: photoPath,
    featured_by_user_id: actorUserId,
  });

  if (error && !error.message.toLowerCase().includes("duplicate")) {
    return { error: error.message };
  }

  return { error: null };
}

export async function unfeaturePhoto(
  photoPath: string
): Promise<{ error: string | null }> {
  const { error } = await supabaseServer
    .from("featured_gallery_photos")
    .delete()
    .eq("photo_path", photoPath);

  return { error: error?.message ?? null };
}

// "Don't use": takes photos out of the review list, not off the customer.
export async function hidePhotos(
  photoPaths: string[],
  actorUserId: string | null
): Promise<{ error: string | null }> {
  if (photoPaths.length === 0) return { error: null };
  const { error } = await supabaseServer.from("hidden_gallery_photos").upsert(
    photoPaths.map((photo_path) => ({ photo_path, hidden_by_user_id: actorUserId })),
    { onConflict: "photo_path", ignoreDuplicates: true }
  );
  return { error: error?.message ?? null };
}

export async function unhidePhoto(photoPath: string): Promise<{ error: string | null }> {
  const { error } = await supabaseServer.from("hidden_gallery_photos").delete().eq("photo_path", photoPath);
  return { error: error?.message ?? null };
}

export type FeaturedSitePhoto = { url: string; alt: string };

type FeaturedGalleryPhotoRow = {
  jobber_client_id: string;
  photo_path: string;
  created_at: string;
};

// For the public marketing site (app/site/page.tsx). Re-checks
// customers.gallery_consent = true at query time rather than trusting it
// was still true when the photo was featured -- so if a customer later
// revokes consent, their photos drop off the live site on the very next
// page load with no manual cleanup step required.
export async function getFeaturedGalleryPhotos(
  limit = 12
): Promise<FeaturedSitePhoto[]> {
  const { data: featuredData, error: featuredError } = await supabaseServer
    .from("featured_gallery_photos")
    .select("jobber_client_id, photo_path, created_at")
    .order("created_at", { ascending: false })
    // Fetch extra headroom beyond `limit` -- some may get filtered out
    // below if consent was revoked since the photo was featured.
    .limit(limit * 3);

  if (featuredError || !featuredData || featuredData.length === 0) {
    return [];
  }

  const rows = featuredData as FeaturedGalleryPhotoRow[];
  const clientIds = Array.from(new Set(rows.map((r) => r.jobber_client_id)));

  const { data: consentData } = await supabaseServer
    .from("customers")
    .select("jobber_client_id")
    .eq("gallery_consent", true)
    .in("jobber_client_id", clientIds);

  const consentingIds = new Set(
    ((consentData ?? []) as { jobber_client_id: string }[]).map(
      (r) => r.jobber_client_id
    )
  );

  return rows
    .filter((row) => consentingIds.has(row.jobber_client_id))
    .slice(0, limit)
    .map((row) => ({
      url: visitNotePhotoUrl(row.photo_path),
      alt: "Artificial turf cleaned by Valley Turf Revival",
    }));
}

// Every photo on the website with its city, newest pick first: the Our
// Work page, and by city below. Same check of gallery_consent as above, so
// switching a customer off removes theirs. No names or ids.
export async function getFeaturedPhotosWithCity(): Promise<{ url: string; path: string; city: string | null }[]> {
  // Starts from the short featured list, not a city's customers: a big
  // city has too many customer ids for one request.
  const { data, error } = await supabaseServer
    .from("featured_gallery_photos")
    .select("jobber_client_id, photo_path, created_at")
    .order("created_at", { ascending: false })
    .limit(1000);

  if (error || !data || data.length === 0) return [];

  const rows = data as FeaturedGalleryPhotoRow[];
  const customers = await selectByIds<{ jobber_client_id: string; city: string | null; gallery_consent: boolean }>(
    "customers",
    "jobber_client_id, city, gallery_consent",
    "jobber_client_id",
    rows.map((r) => r.jobber_client_id)
  );
  if (customers.error) return [];

  const cityById = new Map(
    customers.rows.filter((c) => c.gallery_consent).map((c) => [c.jobber_client_id, c.city?.trim() || null])
  );

  return rows
    .filter((row) => cityById.has(row.jobber_client_id))
    .map((row) => ({ url: visitNotePhotoUrl(row.photo_path), path: row.photo_path, city: cityById.get(row.jobber_client_id) ?? null }));
}

export async function getFeaturedGalleryPhotosForCity(cityName: string): Promise<FeaturedSitePhoto[]> {
  const wanted = cityName.trim().toLowerCase();
  return (await getFeaturedPhotosWithCity())
    .filter((photo) => photo.city?.toLowerCase() === wanted)
    .map((photo) => ({ url: photo.url, alt: `Artificial turf cleaned by Valley Turf Revival in ${cityName}, AZ` }));
}

// How many homes in a city Valley Turf Revival has actually serviced
// (customers with at least one completed job). Null when it can't be
// read. Shown on city pages only above a small floor (see the page).
export async function countServicedHomesInCity(cityName: string): Promise<number | null> {
  const { count, error } = await supabaseServer
    .from("customers")
    .select("jobber_client_id", { count: "exact", head: true })
    .ilike("city", cityName.trim())
    .gt("total_completed_jobs", 0);

  if (error) return null;
  return count ?? 0;
}

// Typical turf size of the homes serviced in a city, or null when too few
// sizes are on file (lib/typicalTurfLogic.ts).
export async function typicalTurfInCity(cityName: string): Promise<{ low: number; high: number } | null> {
  const { data, error } = await supabaseServer
    .from("customers")
    .select("turf_size_sqft, turf_size_range")
    .ilike("city", cityName.trim())
    .gt("total_completed_jobs", 0);

  if (error || !data) return null;
  return typicalTurf(data as TurfSizeRow[]);
}
