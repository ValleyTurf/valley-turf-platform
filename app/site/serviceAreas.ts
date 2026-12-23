// Jobber Independence Roadmap -- data source for the /service-areas
// index page and the /service-areas/[city] dynamic route
// (generateStaticParams pulls straight from this list). Coverage per
// Ryan: "Valley wide. Queen Creek to Buckeye up to New River down to
// Maricopa/Casa Grande and everything in between" -- grouped by region
// just for the index page's layout, not used for anything functional.
export type ServiceArea = {
  slug: string;
  name: string;
  region: "East Valley" | "Southeast Valley & Pinal County" | "Central Phoenix" | "West Valley" | "North Valley";
  // SEO content buildout: a real photo from marketing-assets/public/images
  // to use as that page's hero image, and a flag for whether the page has
  // been through the buildout (hero + FAQ + LocalBusiness/FAQPage schema
  // -- see app/site/service-areas/[city]/page.tsx). Now rolled out to all
  // 29 cities after Ryan reviewed a 5-city sample batch. Photos cycle
  // through the real gallery/hero pool (10 images) -- none are claimed to
  // be *from* that specific city, same honesty rule as the homepage.
  // Ryan explicitly did NOT want distance/drive-time content (not a
  // concern for customers, reads as a downside) -- removed after his
  // review of the first pass, do not re-add.
  heroImage?: string;
  seoEnhanced?: boolean;
  // SEO cleanup (Ryan, 2026-12-15): only the core East Valley / Pinal
  // County cities keep their own page. ~30 near-identical city pages
  // plus 60+ service x city pages read as thin "doorway" pages to
  // Google and can hold the whole site down. Every city is still listed
  // (by name) on /service-areas so customers anywhere in the Valley see
  // they're covered; cities without a page redirect there.
  // Phoenix, Scottsdale, Paradise Valley and Fountain Hills came back
  // 2026-12-23 (Ryan); he wants the rest left off. Any page added back
  // should get its own intro below, not just the shared template.
  hasPage?: boolean;
  // Replaces the shared hero paragraph so the page isn't a copy of the
  // others. Real services only, no invented local claims.
  intro?: string;
  // A Turf Care Guide article to link from the page.
  guide?: { slug: string; label: string };
  // Cities to list first under "Also serving nearby", for a city whose
  // region has no other pages.
  nearbyFirst?: string[];
};

export const SERVICE_AREAS: ServiceArea[] = [
  // East Valley
  { slug: "queen-creek", hasPage: true, name: "Queen Creek", region: "East Valley", seoEnhanced: true, heroImage: "/images/hero/hero-1.jpg" },
  { slug: "san-tan-valley", hasPage: true, name: "San Tan Valley", region: "East Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-2.jpg" },
  { slug: "gilbert", hasPage: true, name: "Gilbert", region: "East Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-1.jpg" },
  { slug: "chandler", hasPage: true, name: "Chandler", region: "East Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-4.jpg" },
  { slug: "mesa", hasPage: true, name: "Mesa", region: "East Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-6.jpg" },
  { slug: "tempe", hasPage: true, name: "Tempe", region: "East Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-8.jpg" },
  { slug: "apache-junction", hasPage: true, name: "Apache Junction", region: "East Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-9.jpg" },

  // Southeast Valley & Pinal County
  { slug: "maricopa", hasPage: true, name: "Maricopa", region: "Southeast Valley & Pinal County", seoEnhanced: true, heroImage: "/images/gallery/gallery-1.jpg" },
  { slug: "casa-grande", hasPage: true, name: "Casa Grande", region: "Southeast Valley & Pinal County", seoEnhanced: true, heroImage: "/images/gallery/gallery-3.jpg" },
  { slug: "coolidge", hasPage: true, name: "Coolidge", region: "Southeast Valley & Pinal County", seoEnhanced: true, heroImage: "/images/gallery/gallery-2.jpg" },
  { slug: "florence", hasPage: true, name: "Florence", region: "Southeast Valley & Pinal County", seoEnhanced: true, heroImage: "/images/gallery/gallery-4.jpg" },

  // Central Phoenix
  {
    slug: "phoenix",
    hasPage: true,
    name: "Phoenix",
    region: "Central Phoenix",
    seoEnhanced: true,
    heroImage: "/images/gallery/gallery-7.jpg",
    intro:
      "Pets, dust and summer heat are hard on artificial grass. Our turf cleaners deep clean Phoenix yards, treat pet urine odor at the source, and brush flattened blades back up. Start with a one-time Full Revival Cleaning, then keep it fresh with a monthly, every other month, quarterly or semi-annual plan.",
    guide: { slug: "phoenix-artificial-turf-maintenance-guide", label: "Read our Phoenix turf maintenance guide" },
  },
  {
    slug: "scottsdale",
    hasPage: true,
    name: "Scottsdale",
    region: "Central Phoenix",
    seoEnhanced: true,
    heroImage: "/images/gallery/gallery-3.jpg",
    intro:
      "We bring Scottsdale artificial grass back to life: treating pet odor at the source, clearing out debris, and brushing matted blades upright again. Book a one-time Full Revival Cleaning or set up a recurring plan that fits how you use your yard.",
    guide: {
      slug: "how-to-get-dog-urine-smell-out-of-artificial-turf",
      label: "Read how to get dog urine smell out of turf",
    },
  },
  {
    slug: "paradise-valley",
    hasPage: true,
    name: "Paradise Valley",
    region: "Central Phoenix",
    seoEnhanced: true,
    heroImage: "/images/gallery/gallery-5.jpg",
    intro:
      "Turf cleaning for Paradise Valley homes, from poolside strips and stepping-stone paths to full backyard lawns. We clear debris, deep clean the turf, treat pet odor, and power brush the blades so the grass stands up again. Have it done once, or put it on a schedule and leave the upkeep to us.",
    guide: {
      slug: "how-often-should-artificial-turf-be-cleaned-in-arizona",
      label: "Read how often turf should be cleaned in Arizona",
    },
  },

  // West Valley
  { slug: "glendale", name: "Glendale", region: "West Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-6.jpg" },
  { slug: "peoria", name: "Peoria", region: "West Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-7.jpg" },
  { slug: "surprise", name: "Surprise", region: "West Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-5.jpg" },
  { slug: "sun-city", name: "Sun City", region: "West Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-8.jpg" },
  { slug: "sun-city-west", name: "Sun City West", region: "West Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-9.jpg" },
  { slug: "avondale", name: "Avondale", region: "West Valley", seoEnhanced: true, heroImage: "/images/hero/hero-1.jpg" },
  { slug: "goodyear", name: "Goodyear", region: "West Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-1.jpg" },
  { slug: "litchfield-park", name: "Litchfield Park", region: "West Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-2.jpg" },
  { slug: "buckeye", name: "Buckeye", region: "West Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-3.jpg" },
  { slug: "el-mirage", name: "El Mirage", region: "West Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-4.jpg" },
  { slug: "youngtown", name: "Youngtown", region: "West Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-6.jpg" },
  { slug: "tolleson", name: "Tolleson", region: "West Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-7.jpg" },

  // North Valley
  { slug: "cave-creek", name: "Cave Creek", region: "North Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-7.jpg" },
  { slug: "carefree", name: "Carefree", region: "North Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-8.jpg" },
  {
    slug: "fountain-hills",
    hasPage: true,
    name: "Fountain Hills",
    region: "North Valley",
    seoEnhanced: true,
    heroImage: "/images/gallery/gallery-9.jpg",
    intro:
      "Dust, leaves and monsoon debris settle deep into artificial grass, and a rinse with the hose only does so much. We clean Fountain Hills turf down to the infill, take care of pet odor, and brush the blades back up. Choose a single Full Revival Cleaning or a recurring plan.",
    guide: {
      slug: "cleaning-artificial-turf-after-monsoon-storms",
      label: "Read how to clean turf after a monsoon storm",
    },
    nearbyFirst: ["scottsdale", "paradise-valley", "mesa", "phoenix"],
  },
  { slug: "anthem", name: "Anthem", region: "North Valley", seoEnhanced: true, heroImage: "/images/hero/hero-1.jpg" },
  { slug: "new-river", name: "New River", region: "North Valley", seoEnhanced: true, heroImage: "/images/gallery/gallery-1.jpg" },
];

export function getServiceArea(slug: string): ServiceArea | undefined {
  return SERVICE_AREAS.find((area) => area.slug === slug);
}

// Cities with their own page (see hasPage above).
export const PAGE_AREAS: ServiceArea[] = SERVICE_AREAS.filter((area) => area.hasPage);

export function getPageArea(slug: string): ServiceArea | undefined {
  return PAGE_AREAS.find((area) => area.slug === slug);
}

export const SERVICE_AREA_REGIONS = Array.from(
  new Set(SERVICE_AREAS.map((area) => area.region))
) as ServiceArea["region"][];
