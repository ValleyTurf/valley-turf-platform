// Before and after pairs (migration 153): two photos of one customer's
// turf shown side by side on the homepage and their city's page. Follows
// the same rule as single photos: switch photo use off on the customer
// and their pairs leave the site.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { getGalleryPhotos } from "@/lib/featuredGalleryPhotos";
import { selectByIds } from "@/lib/selectByIds";
import { visitNotePhotoUrl } from "@/lib/visitNotes";

export type BeforeAfterPair = {
  id: string;
  jobberClientId: string;
  customerName: string;
  city: string | null;
  beforeUrl: string;
  afterUrl: string;
  beforePath: string;
  afterPath: string;
};

type PairRow = { id: string; jobber_client_id: string; before_path: string; after_path: string };

type CustomerRow = {
  jobber_client_id: string;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  city: string | null;
  gallery_consent: boolean;
};

// Newest first. Empty (not an error) before migration 153 is run, so the
// website and the gallery keep working.
export async function listBeforeAfterPairs(): Promise<BeforeAfterPair[]> {
  const { data, error } = await supabaseServer
    .from("before_after_pairs")
    .select("id, jobber_client_id, before_path, after_path")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) {
    console.error("Before/after pairs lookup failed:", error.message);
    return [];
  }

  const rows = (data ?? []) as PairRow[];
  const customers = await selectByIds<CustomerRow>(
    "customers",
    "jobber_client_id, full_name, first_name, last_name, company_name, city, gallery_consent",
    "jobber_client_id",
    rows.map((r) => r.jobber_client_id)
  );
  if (customers.error) {
    console.error("Before/after customers lookup failed:", customers.error);
    return [];
  }
  const byId = new Map(customers.rows.map((c) => [c.jobber_client_id, c]));

  return rows.flatMap((row) => {
    const customer = byId.get(row.jobber_client_id);
    if (!customer?.gallery_consent) return [];
    return [
      {
        id: row.id,
        jobberClientId: row.jobber_client_id,
        customerName:
          customer.full_name ||
          [customer.first_name, customer.last_name].filter(Boolean).join(" ") ||
          customer.company_name ||
          "Customer",
        city: customer.city?.trim() || null,
        beforeUrl: visitNotePhotoUrl(row.before_path),
        afterUrl: visitNotePhotoUrl(row.after_path),
        beforePath: row.before_path,
        afterPath: row.after_path,
      },
    ];
  });
}

export type SitePair = { id: string; beforeUrl: string; afterUrl: string; city: string | null };

// For the public pages: no customer names or ids leave this function.
export async function getSitePairs(limit: number, cityName?: string): Promise<SitePair[]> {
  const wanted = cityName?.trim().toLowerCase();
  return (await listBeforeAfterPairs())
    .filter((p) => !wanted || p.city?.toLowerCase() === wanted)
    .slice(0, limit)
    .map(({ id, beforeUrl, afterUrl, city }) => ({ id, beforeUrl, afterUrl, city }));
}

export async function createBeforeAfterPair(
  jobberClientId: string,
  beforePath: string,
  afterPath: string,
  actorUserId: string | null
): Promise<{ error: string | null }> {
  if (beforePath === afterPath) return { error: "Pick two different photos." };

  // Both photos have to be this customer's, or a pair could show two yards.
  const own = new Set((await getGalleryPhotos(jobberClientId)).map((p) => p.photoPath));
  if (!own.has(beforePath) || !own.has(afterPath)) {
    return { error: "Both photos have to be from the same customer." };
  }

  const { error } = await supabaseServer.from("before_after_pairs").upsert(
    {
      jobber_client_id: jobberClientId,
      before_path: beforePath,
      after_path: afterPath,
      created_by_user_id: actorUserId,
    },
    { onConflict: "before_path,after_path", ignoreDuplicates: true }
  );
  return { error: error?.message ?? null };
}

export async function deleteBeforeAfterPair(id: string): Promise<{ error: string | null }> {
  const { error } = await supabaseServer.from("before_after_pairs").delete().eq("id", id);
  return { error: error?.message ?? null };
}
