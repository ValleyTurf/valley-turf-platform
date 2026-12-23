export const dynamic = "force-dynamic";
export const revalidate = 0;

// Marketing > Photo Gallery: go through job photos city by city and pick
// the ones for the website. Picked photos show on the homepage and on the
// page for that customer's city. See lib/featuredGalleryPhotos.ts and
// migrations 073, 151 and 152.
import Link from "next/link";
import { PageHeader, PageShell, Card, EmptyState, buttonClass } from "@/app/components/ui";
import { PAGE_AREAS } from "@/app/site/serviceAreas";
import { getGalleryPhotos, type GalleryPhoto } from "@/lib/featuredGalleryPhotos";
import CityPicker, { type CityOption } from "./CityPicker";
import GalleryGrid, { type GalleryView } from "./GalleryGrid";

const PAGE_SIZE = 24;

const VIEWS: { key: GalleryView; label: string; empty: string }[] = [
  { key: "review", label: "To review", empty: "All done here" },
  { key: "website", label: "On website", empty: "No photos picked yet" },
  { key: "hidden", label: "Not using", empty: "Nothing here" },
];

function viewOf(photo: GalleryPhoto): GalleryView {
  if (photo.featured) return "website";
  return photo.hidden ? "hidden" : "review";
}

// Cities with a page on the website by slug; the rest are "other".
const SLUG_BY_CITY = new Map(PAGE_AREAS.map((a) => [a.name.toLowerCase(), a.slug]));
const citySlug = (photo: GalleryPhoto) => SLUG_BY_CITY.get((photo.city ?? "").toLowerCase()) ?? "other";

export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ city?: string; view?: string; page?: string }>;
}) {
  const params = await searchParams;
  const photos = await getGalleryPhotos();

  const view = VIEWS.find((v) => v.key === params.view) ?? VIEWS[0];
  const known = params.city === "other" || PAGE_AREAS.some((a) => a.slug === params.city);
  const city = known && params.city ? params.city : "all";

  const href = (to: { city?: string; view?: GalleryView; page?: number }) => {
    const query = new URLSearchParams();
    const toCity = to.city ?? city;
    const toView = to.view ?? view.key;
    if (toCity !== "all") query.set("city", toCity);
    if (toView !== "review") query.set("view", toView);
    if (to.page && to.page > 1) query.set("page", String(to.page));
    const text = query.toString();
    return text ? `/gallery?${text}` : "/gallery";
  };

  // Ordered by how many photos a city has in total, so the list doesn't
  // reshuffle while photos are being cleared out of it.
  const inView = photos.filter((p) => viewOf(p) === view.key);
  const tally = (list: GalleryPhoto[]) => {
    const counts = new Map<string, number>();
    for (const p of list) counts.set(citySlug(p), (counts.get(citySlug(p)) ?? 0) + 1);
    return counts;
  };
  const totals = tally(photos);
  const counts = tally(inView);
  const option = (value: string, name: string, count: number): CityOption => ({
    value,
    label: `${name} (${count.toLocaleString("en-US")})`,
    href: href({ city: value }),
  });
  const options: CityOption[] = [
    option("all", "All cities", inView.length),
    ...PAGE_AREAS.filter((a) => (totals.get(a.slug) ?? 0) > 0 || a.slug === city)
      .sort((a, b) => (totals.get(b.slug) ?? 0) - (totals.get(a.slug) ?? 0))
      .map((a) => option(a.slug, a.name, counts.get(a.slug) ?? 0)),
    ...((totals.get("other") ?? 0) > 0 || city === "other"
      ? [option("other", "Cities without a page", counts.get("other") ?? 0)]
      : []),
  ];

  const cityPhotos = city === "all" ? photos : photos.filter((p) => citySlug(p) === city);
  const shown = cityPhotos.filter((p) => viewOf(p) === view.key);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1));
  const slice = shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <PageShell>
      <PageHeader kicker="Marketing" title="Photo Gallery" />

      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-[#f0ece2] px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <CityPicker options={options} value={city} />
          <nav className="flex flex-wrap gap-2">
            {VIEWS.map((v) => (
              <Link
                key={v.key}
                href={href({ view: v.key })}
                aria-current={v.key === view.key ? "page" : undefined}
                className={buttonClass(v.key === view.key ? "primary" : "secondary", "sm")}
              >
                {v.label} ({cityPhotos.filter((p) => viewOf(p) === v.key).length.toLocaleString("en-US")})
              </Link>
            ))}
          </nav>
        </div>

        {slice.length === 0 ? (
          <div className="p-5">
            <EmptyState title={view.empty} />
          </div>
        ) : (
          <GalleryGrid key={`${city}-${view.key}-${page}`} photos={slice} view={view.key} />
        )}

        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-[#f0ece2] px-5 py-3.5 text-sm">
            {page > 1 ? (
              <Link href={href({ page: page - 1 })} className={buttonClass("secondary", "sm")}>
                Newer
              </Link>
            ) : (
              <span />
            )}
            <span className="tabular-nums text-[#6b705c]">
              Page {page} of {pages}
            </span>
            {page < pages ? (
              <Link href={href({ page: page + 1 })} className={buttonClass("secondary", "sm")}>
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
