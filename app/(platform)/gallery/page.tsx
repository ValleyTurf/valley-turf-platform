export const dynamic = "force-dynamic";
export const revalidate = 0;

// Marketing > Photo Gallery: go through job photos city by city and pick
// the ones for the website. Picked photos show on the homepage and on the
// page for that customer's city. See lib/featuredGalleryPhotos.ts and
// migrations 073, 151, 152 and 153 (before and after pairs).
import Link from "@/app/components/Link";
import { PageHeader, PageShell, Card, EmptyState, buttonClass } from "@/app/components/ui";
import { PAGE_AREAS } from "@/app/site/serviceAreas";
import { listBeforeAfterPairs } from "@/lib/beforeAfter";
import { getGalleryPhotos, type GalleryPhoto } from "@/lib/featuredGalleryPhotos";
import CityPicker, { type CityOption } from "./CityPicker";
import GalleryGrid, { type GalleryView } from "./GalleryGrid";
import PairList from "./PairList";

const PAGE_SIZE = 24;

type View = GalleryView | "pairs";

const VIEWS: { key: View; label: string; empty: string }[] = [
  { key: "review", label: "To review", empty: "All done here" },
  { key: "website", label: "On website", empty: "No photos picked yet" },
  { key: "pairs", label: "Before & after", empty: "No before and afters yet" },
  { key: "hidden", label: "Not using", empty: "Nothing here" },
];

// Cities with a page on the website by slug; the rest are "other".
const SLUG_BY_CITY = new Map(PAGE_AREAS.map((a) => [a.name.toLowerCase(), a.slug]));
const citySlug = (item: { city: string | null }) => SLUG_BY_CITY.get((item.city ?? "").toLowerCase()) ?? "other";

export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ city?: string; view?: string; page?: string }>;
}) {
  const params = await searchParams;
  const [photos, pairs] = await Promise.all([getGalleryPhotos(), listBeforeAfterPairs()]);

  // A photo in a before and after is done with, so it leaves the review list.
  const paired = new Set(pairs.flatMap((p) => [p.beforePath, p.afterPath]));
  const viewOf = (photo: GalleryPhoto): View => {
    if (photo.featured) return "website";
    if (paired.has(photo.photoPath)) return "pairs";
    return photo.hidden ? "hidden" : "review";
  };

  // With nothing left to go through, open on what's on the website.
  const allDone = !photos.some((photo) => viewOf(photo) === "review");
  const view = VIEWS.find((v) => v.key === params.view) ?? VIEWS[allDone ? 1 : 0];
  const known = params.city === "other" || PAGE_AREAS.some((a) => a.slug === params.city);
  const city = known && params.city ? params.city : "all";

  const href = (to: { city?: string; view?: View; page?: number }) => {
    const query = new URLSearchParams();
    const toCity = to.city ?? city;
    const toView = to.view ?? view.key;
    if (toCity !== "all") query.set("city", toCity);
    if (toView !== "review" || allDone) query.set("view", toView);
    if (to.page && to.page > 1) query.set("page", String(to.page));
    const text = query.toString();
    return text ? `/gallery?${text}` : "/gallery";
  };

  // Ordered by how many photos a city has in total, so the list doesn't
  // reshuffle while photos are being cleared out of it.
  const inView = view.key === "pairs" ? pairs : photos.filter((p) => viewOf(p) === view.key);
  const tally = (list: { city: string | null }[]) => {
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
    ...PAGE_AREAS.filter((a) => (counts.get(a.slug) ?? 0) > 0 || a.slug === city)
      .sort((a, b) => (totals.get(b.slug) ?? 0) - (totals.get(a.slug) ?? 0))
      .map((a) => option(a.slug, a.name, counts.get(a.slug) ?? 0)),
    ...((counts.get("other") ?? 0) > 0 || city === "other"
      ? [option("other", "Cities without a page", counts.get("other") ?? 0)]
      : []),
  ];

  const cityPhotos = city === "all" ? photos : photos.filter((p) => citySlug(p) === city);
  const cityPairs = city === "all" ? pairs : pairs.filter((p) => citySlug(p) === city);
  const shown = view.key === "pairs" ? [] : cityPhotos.filter((p) => viewOf(p) === view.key);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1));
  const slice = shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const photosPerClient = new Map<string, number>();
  for (const p of photos) photosPerClient.set(p.jobberClientId, (photosPerClient.get(p.jobberClientId) ?? 0) + 1);
  const pairClients = [...new Set(slice.map((p) => p.jobberClientId))].filter(
    (id) => (photosPerClient.get(id) ?? 0) > 1
  );
  const countIn = (key: View) =>
    key === "pairs" ? cityPairs.length : cityPhotos.filter((p) => viewOf(p) === key).length;

  return (
    <PageShell>
      <PageHeader kicker="Marketing" title="Photo Gallery" />

      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-[#f0ece2] px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          {options.length > 1 && <CityPicker options={options} value={city} />}
          <nav className="flex flex-wrap gap-2">
            {VIEWS.filter((v) => v.key === view.key || countIn(v.key) > 0).map((v) => (
              <Link
                key={v.key}
                href={href({ view: v.key })}
                aria-current={v.key === view.key ? "page" : undefined}
                className={buttonClass(v.key === view.key ? "primary" : "secondary", "sm")}
              >
                {v.label} ({countIn(v.key).toLocaleString("en-US")})
              </Link>
            ))}
          </nav>
        </div>

        {view.key === "pairs" && cityPairs.length > 0 ? (
          <PairList pairs={cityPairs} />
        ) : slice.length === 0 || view.key === "pairs" ? (
          <div className="p-5">
            <EmptyState title={view.empty} />
          </div>
        ) : (
          <GalleryGrid
            key={`${city}-${view.key}-${page}`}
            photos={slice}
            view={view.key}
            pairClients={pairClients}
            city={city === "all" ? null : city}
          />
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
