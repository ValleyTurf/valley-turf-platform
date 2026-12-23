export const dynamic = "force-dynamic";
export const revalidate = 0;

// Marketing > Photo Gallery: pick job photos for the website. Picked
// photos show on the homepage and on the page for that customer's city.
// See lib/featuredGalleryPhotos.ts and migrations 073 and 151.
import Link from "next/link";
import { PageHeader, PageShell, Card, EmptyState, buttonClass } from "@/app/components/ui";
import { PAGE_AREAS } from "@/app/site/serviceAreas";
import { getGalleryPhotos } from "@/lib/featuredGalleryPhotos";
import GalleryPhotoCard from "./GalleryPhotoCard";

const PAGE_SIZE = 24;
const GRID = "grid grid-cols-2 gap-4 p-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6";

export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ city?: string; page?: string }>;
}) {
  const params = await searchParams;
  const photos = await getGalleryPhotos();

  const featured = photos.filter((p) => p.featured);
  const available = photos.filter((p) => !p.featured);

  // Cities with a page on the website, most photos first. Any other city
  // is under "Everywhere else".
  const sameCity = (photoCity: string | null, name: string) => photoCity?.toLowerCase() === name.toLowerCase();
  const cities = PAGE_AREAS.map((a) => ({
    slug: a.slug,
    name: a.name,
    count: available.filter((p) => sameCity(p.city, a.name)).length,
    picked: featured.filter((p) => sameCity(p.city, a.name)).length,
  }))
    .filter((c) => c.count + c.picked > 0)
    .sort((a, b) => b.count - a.count);
  const elsewhere = available.filter((p) => !PAGE_AREAS.some((a) => sameCity(p.city, a.name)));

  const active = cities.find((c) => c.slug === params.city) ?? null;
  const showElsewhere = params.city === "other";
  const shown = active ? available.filter((p) => sameCity(p.city, active.name)) : showElsewhere ? elsewhere : available;

  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1));
  const slice = shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const cityKey = active?.slug ?? (showElsewhere ? "other" : null);
  const href = (city: string | null, toPage = 1) => {
    const query = new URLSearchParams();
    if (city) query.set("city", city);
    if (toPage > 1) query.set("page", String(toPage));
    const text = query.toString();
    return text ? `/gallery?${text}` : "/gallery";
  };
  const chip = (on: boolean) =>
    `rounded-full border px-3 py-1.5 text-sm font-semibold transition ${
      on ? "border-[#174734] bg-[#174734] text-white" : "border-[#d9d4c6] bg-white text-[#174734] hover:border-[#174734]"
    }`;

  return (
    <PageShell>
      <PageHeader kicker="Marketing" title="Photo Gallery" />

      <Card title={`On the website (${featured.length})`} padded={false}>
        {featured.length === 0 ? (
          <div className="p-5">
            <EmptyState title="No photos picked yet" />
          </div>
        ) : (
          <div className={GRID}>
            {featured.map((photo) => (
              <GalleryPhotoCard key={photo.photoPath} photo={photo} />
            ))}
          </div>
        )}
      </Card>

      <Card title={`Pick photos (${available.length})`} padded={false}>
        <div className="flex flex-wrap gap-2 border-b border-[#f0ece2] px-5 py-3.5">
          <Link href={href(null)} className={chip(cityKey === null)}>
            All
          </Link>
          {cities.map((c) => (
            <Link key={c.slug} href={href(c.slug)} className={chip(cityKey === c.slug)}>
              {c.name} ({c.count}){c.picked > 0 ? ` ✓${c.picked}` : ""}
            </Link>
          ))}
          {elsewhere.length > 0 && (
            <Link href={href("other")} className={chip(showElsewhere)}>
              Everywhere else ({elsewhere.length})
            </Link>
          )}
        </div>

        {slice.length === 0 ? (
          <div className="p-5">
            <EmptyState title="No photos here" />
          </div>
        ) : (
          <div className={GRID}>
            {slice.map((photo) => (
              <GalleryPhotoCard key={photo.photoPath} photo={photo} />
            ))}
          </div>
        )}

        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-[#f0ece2] px-5 py-3.5 text-sm">
            {page > 1 ? (
              <Link href={href(cityKey, page - 1)} className={buttonClass("secondary", "sm")}>
                Newer
              </Link>
            ) : (
              <span />
            )}
            <span className="tabular-nums text-[#6b705c]">
              Page {page} of {pages}
            </span>
            {page < pages ? (
              <Link href={href(cityKey, page + 1)} className={buttonClass("secondary", "sm")}>
                Older
              </Link>
            ) : (
              <span />
            )}
          </div>
        )}
      </Card>
    </PageShell>
  );
}
