import Link from "@/app/components/Link";
import type { Metadata } from "next";
import { getSitePairs } from "@/lib/beforeAfter";
import { getFeaturedPhotosWithCity } from "@/lib/featuredGalleryPhotos";
import { Breadcrumbs, type BreadcrumbItem } from "../Breadcrumbs";
import { buildBreadcrumbSchema } from "../breadcrumbSchema";
import { SITE_URL } from "../config";
import { SERVICE_AREAS } from "../serviceAreas";
import OurWorkGallery from "./OurWorkGallery";

// Every photo and before/after picked on Marketing > Photo Gallery, by
// city (Ryan, 2026-12-23). City pages only have room for 8 photos, and
// cities without a page had nowhere to show theirs. /our-work#phoenix
// opens on one city. Refreshed when a pick changes, hourly otherwise.
export const revalidate = 3600;

const title = "Artificial Turf Cleaning Before & After Photos";
const description =
  "Real before and after photos of artificial turf we've cleaned in Phoenix, Scottsdale, Mesa, Gilbert, Queen Creek and across the Valley. See yards in your city.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/our-work" },
  openGraph: {
    title,
    description,
    url: `${SITE_URL}/our-work`,
    images: [{ url: "/images/hero/hero-1.jpg", alt: "Artificial turf cleaned by Valley Turf Revival" }],
  },
  twitter: { title, description },
};

const BRAND_GREEN = "#174734";
const MUTED_GRAY = "#6b705c";
const GOLD = "#9c7a20";

const BREADCRUMBS: BreadcrumbItem[] = [
  { name: "Home", path: "/" },
  { name: "Our Work", path: "/our-work" },
];

// "mesa " and "Mesa" are one city.
const NAME_BY_KEY = new Map(SERVICE_AREAS.map((a) => [a.name.toLowerCase(), a.name]));
const cityName = (city: string | null) => {
  const text = city?.trim();
  return text ? (NAME_BY_KEY.get(text.toLowerCase()) ?? text) : null;
};

export default async function OurWorkPage() {
  const [photos, pairs] = await Promise.all([getFeaturedPhotosWithCity(), getSitePairs(200)]);

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(buildBreadcrumbSchema(BREADCRUMBS)) }}
      />
      <Breadcrumbs items={BREADCRUMBS} />
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <p className="text-center text-sm font-bold uppercase tracking-[0.3em]" style={{ color: GOLD }}>
          Our work
        </p>
        <h1 className="mt-2 text-center text-4xl font-bold" style={{ color: BRAND_GREEN }}>
          Before and after turf cleaning photos
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-center text-lg" style={{ color: MUTED_GRAY }}>
          Real yards we&apos;ve cleaned across the Valley. Pick your city to see turf near you.
        </p>

        <OurWorkGallery
          pairs={pairs.map((p) => ({ ...p, city: cityName(p.city) }))}
          photos={photos.map((p) => ({ url: p.url, city: cityName(p.city) }))}
        />

        <div className="mt-14 rounded-3xl p-10 text-center" style={{ background: BRAND_GREEN }}>
          <h2 className="text-2xl font-bold text-white">Want your turf to look like this?</h2>
          <p className="mt-2 text-white/80">Usually a response within one business day.</p>
          <Link
            href="/request-quote"
            className="mt-6 inline-block rounded-full bg-white px-7 py-3 text-base font-bold"
            style={{ color: BRAND_GREEN }}
          >
            Get a Free Quote
          </Link>
        </div>
      </div>
    </div>
  );
}
