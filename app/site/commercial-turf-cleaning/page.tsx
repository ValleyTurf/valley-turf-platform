import Image from "next/image";
import Link from "@/app/components/Link";
import type { Metadata } from "next";
import { Breadcrumbs, type BreadcrumbItem } from "../Breadcrumbs";
import { buildBreadcrumbSchema } from "../breadcrumbSchema";
import { SimpleFaq, faqSchema, type FaqItem } from "../SimpleFaq";
import { getFeaturedPhotosWithCity } from "@/lib/featuredGalleryPhotos";
import { TURF_TASKS } from "../services";

// HOA / property manager / commercial page (Ryan, 2026-12-16; these are
// the groups in his marketing plan). Real facts only: services and plan
// options are the site's existing approved copy, and billing describes
// what the CRM actually does (emailed invoices, pay online by card or
// bank account, autopay). No client names, no claims about past jobs.
// Expanded 2026-12-23: Google shows the site for "commercial turf
// cleaning in phoenix", "hoa turf cleaning" and "multifamily turf
// cleaning". Ryan: they do this work but have not won much of it yet, so
// the page says what we can do, not who we already work for.
// Photos added 2026-12-24: Ryan picked these jobs. Captions say what the
// place is, not whose it is.

// Refreshed when a photo pick changes, hourly otherwise.
export const revalidate = 3600;

// Shown only while the photo is still on the website in Marketing > Photo
// Gallery, so taking it off there takes it off here.
const PHOTOS: { path: string; caption: string; alt: string }[] = [
  {
    path: "Z2lkOi8vSm9iYmVyL1Zpc2l0LzE5Nzg4MjIzMTA=/1a6cbaa4-af73-489a-8d12-2ceb46b327a3.jpg",
    caption: "Community common area, Mesa",
    alt: "Clean artificial turf in a community common area with a picnic shelter in Mesa, AZ",
  },
  {
    path: "Z2lkOi8vSm9iYmVyL1Zpc2l0LzE5NzEyMDg0NjE=/0144e0f8-3c40-4921-86b7-8c4595105681.jpg",
    caption: "Shared community turf, Mesa",
    alt: "Large walled area of clean artificial turf at a community in Mesa, AZ",
  },
  {
    path: "jobber-import/Z2lkOi8vSm9iYmVyL0pvYi8xMzM0NTI3OTU=/cb0be8f4-d02b-444d-b2b1-753ab6f7264c.jpg",
    caption: "Batting cage, Mesa",
    alt: "Clean artificial turf in a batting cage with a red batter's box in Mesa, AZ",
  },
];

export const metadata: Metadata = {
  title: "Commercial & HOA Turf Cleaning in Phoenix, AZ",
  description:
    "Commercial artificial turf cleaning for HOAs, apartments and businesses in Phoenix and the East Valley. Dog parks, common areas, play areas. Free quotes.",
  alternates: { canonical: "/commercial-turf-cleaning" },
};

const BRAND_GREEN = "#174734";
const MUTED_GRAY = "#6b705c";
const GOLD = "#9c7a20";

const BREADCRUMBS: BreadcrumbItem[] = [
  { name: "Home", path: "/" },
  { name: "HOA & Commercial", path: "/commercial-turf-cleaning" },
];

const WHO: { title: string; body: string }[] = [
  {
    title: "HOAs",
    body: "Common-area turf, pocket parks and pet stations get heavy use from the whole neighborhood. Regular cleaning keeps them looking good and keeps odor complaints down.",
  },
  {
    title: "Apartments, condos and multifamily",
    body: "Community dog parks and pet relief areas are among the hardest-working turf there is. A set schedule keeps them clean without anyone on your team having to remember to book it.",
  },
  {
    title: "Daycares, schools and playgrounds",
    body: "Turf where kids play every day collects dirt, debris and spills. Cleaning and power brushing keep it looking and feeling the way it should.",
  },
  {
    title: "Businesses",
    body: "Offices, storefronts, patios, gyms, batting cages and dog-friendly businesses with turf inside or out. Clean turf is part of the first impression.",
  },
];

const PROBLEMS: { title: string; body: string }[] = [
  {
    title: "Pet odor residents complain about",
    body: "Hosing down a dog run moves the problem around. We rinse through the infill, then treat it with a hydrogen peroxide-based spray that disinfects and deodorizes, because that's where the smell starts.",
  },
  {
    title: "Turf that looks worn out",
    body: "Heavy foot traffic packs the blades flat and makes good turf look old. Power brushing lifts it, and topping up thin infill helps it stay up between visits.",
  },
  {
    title: "Leaves, grit and stuck messes",
    body: "We clear debris, clean the edges along walks and walls, and pressure wash what's stuck to the blades.",
  },
];

const QUOTE_DETAILS: string[] = [
  "The property address and which turf areas you want cleaned.",
  "Rough square footage of each area. A best guess is fine.",
  "How the turf is used: dog park, play area, entry, patio.",
  "A few photos, especially of problem spots.",
  "How often you'd like it done, and who should get the invoice.",
];

const FAQS: FaqItem[] = [
  {
    question: "Are you insured?",
    answer:
      "Yes, we carry general liability insurance. If your HOA or management company has specific insurance requirements, include them with your quote request.",
  },
  {
    question: "How often should a community dog park be cleaned?",
    answer:
      "Shared pet areas do best on a monthly schedule, since many dogs use the same small space. Quieter common areas can usually go quarterly or twice a year.",
  },
  {
    question: "Is the treatment safe for pets and children?",
    answer:
      "Yes. The products we use are safe for kids and pets to be back on the turf shortly after treatment, and we'll tell you how long to keep the area closed.",
  },
  {
    question: "Can you quote more than one area or property?",
    answer:
      "Yes. Send us the list and we'll price each area by square footage, so you can see what each one costs before you decide.",
  },
  {
    question: "Can you clean on a regular schedule?",
    answer:
      "Yes. After a Full Revival Cleaning, we can set up monthly, every other month, quarterly or semi-annual service, or a custom plan that fits how the turf is used.",
  },
  {
    question: "How does billing work?",
    answer:
      "Invoices are sent by email after each visit and can be paid online by card or bank account. You can also set up autopay so recurring visits are paid automatically.",
  },
  {
    question: "Do you handle pet relief areas and dog parks?",
    answer:
      "Yes. Pet odor removal targets the bacteria trapped in the infill, which is what causes the smell in heavily used pet areas.",
  },
  {
    question: "How do I get a quote?",
    answer:
      "Request a free quote online or call or text (480) 331-4596. Let us know the property, roughly how much turf there is and how it's used, and we usually respond within one business day.",
  },
];

export default async function CommercialTurfCleaningPage() {
  const urlByPath = new Map((await getFeaturedPhotosWithCity()).map((p) => [p.path, p.url]));
  const photos = PHOTOS.flatMap((p) => {
    const url = urlByPath.get(p.path);
    return url ? [{ ...p, url }] : [];
  });

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(buildBreadcrumbSchema(BREADCRUMBS)) }}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema(FAQS)) }} />
      <Breadcrumbs items={BREADCRUMBS} />

      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <p className="text-sm font-bold uppercase tracking-[0.3em]" style={{ color: GOLD }}>
          HOA &amp; commercial
        </p>
        <h1 className="mt-2 max-w-3xl text-4xl font-bold leading-tight" style={{ color: BRAND_GREEN }}>
          Commercial turf cleaning for HOAs, apartments and businesses
        </h1>
        <p className="mt-5 max-w-3xl text-lg" style={{ color: MUTED_GRAY }}>
          Shared turf gets used harder than any backyard. Valley Turf Revival cleans and deodorizes
          artificial turf in common areas, dog parks, play areas and business properties across{" "}
          <Link href="/service-areas/phoenix" className="font-semibold underline" style={{ color: BRAND_GREEN }}>
            Phoenix
          </Link>
          ,{" "}
          <Link href="/service-areas/scottsdale" className="font-semibold underline" style={{ color: BRAND_GREEN }}>
            Scottsdale
          </Link>
          ,{" "}
          <Link href="/service-areas/mesa" className="font-semibold underline" style={{ color: BRAND_GREEN }}>
            Mesa
          </Link>
          , Queen Creek and the rest of the Valley, on a schedule that fits the property.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Link
            href="/request-quote"
            className="rounded-full px-7 py-3 text-base font-bold text-white"
            style={{ background: BRAND_GREEN }}
          >
            Get a Free Quote
          </Link>
          <a href="tel:4803314596" className="text-base font-semibold" style={{ color: BRAND_GREEN }}>
            or call (480) 331-4596
          </a>
        </div>

        {photos.length > 0 && (
          <div className="mt-12 grid gap-4 sm:grid-cols-3">
            {photos.map((photo) => (
              <figure key={photo.path}>
                <div className="relative aspect-[3/4] overflow-hidden rounded-3xl">
                  <Image
                    src={photo.url}
                    alt={photo.alt}
                    fill
                    sizes="(min-width: 1024px) 320px, (min-width: 640px) 33vw, 100vw"
                    className="object-cover"
                  />
                </div>
                <figcaption className="mt-2 text-center text-sm font-semibold" style={{ color: MUTED_GRAY }}>
                  {photo.caption}
                </figcaption>
              </figure>
            ))}
          </div>
        )}

        <h2 className="mt-14 text-2xl font-bold" style={{ color: BRAND_GREEN }}>
          Properties we can help
        </h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {WHO.map((item) => (
            <section key={item.title} className="rounded-3xl bg-white p-6 shadow-sm">
              <h3 className="text-lg font-bold" style={{ color: BRAND_GREEN }}>
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-6" style={{ color: MUTED_GRAY }}>
                {item.body}
              </p>
            </section>
          ))}
        </div>

        <h2 className="mt-14 text-2xl font-bold" style={{ color: BRAND_GREEN }}>
          What we fix
        </h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {PROBLEMS.map((item) => (
            <section key={item.title} className="rounded-3xl bg-white p-6 shadow-sm">
              <h3 className="text-lg font-bold" style={{ color: BRAND_GREEN }}>
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-6" style={{ color: MUTED_GRAY }}>
                {item.body}
              </p>
            </section>
          ))}
        </div>

        <div className="mt-14 grid gap-6 md:grid-cols-2">
          <section className="rounded-3xl bg-white p-6 shadow-sm">
            <h2 className="text-xl font-bold" style={{ color: BRAND_GREEN }}>
              What a visit includes
            </h2>
            <ul className="mt-3 grid grid-cols-1 gap-1.5 text-sm sm:grid-cols-2" style={{ color: MUTED_GRAY }}>
              {TURF_TASKS.map((task) => (
                <li key={task}>&#10003; {task}</li>
              ))}
            </ul>
            <p className="mt-3 text-xs" style={{ color: MUTED_GRAY }}>
              Exactly what&apos;s done depends on the turf; your quote spells it out.
            </p>
          </section>
          <section className="rounded-3xl bg-white p-6 shadow-sm">
            <h2 className="text-xl font-bold" style={{ color: BRAND_GREEN }}>
              Scheduled service and easy billing
            </h2>
            <ul className="mt-3 space-y-2 text-sm leading-6" style={{ color: MUTED_GRAY }}>
              <li>&#10003; Covered by general liability insurance</li>
              <li>&#10003; Monthly, every other month, quarterly, semi-annual or custom plans</li>
              <li>&#10003; Visit reminders before each scheduled cleaning</li>
              <li>&#10003; Invoices by email after each visit</li>
              <li>&#10003; Pay online by card or bank account, or set up autopay</li>
            </ul>
          </section>
        </div>

        <h2 className="mt-14 text-2xl font-bold" style={{ color: BRAND_GREEN }}>
          What to send for a fast quote
        </h2>
        <ul className="mt-4 max-w-3xl space-y-2 leading-7" style={{ color: MUTED_GRAY }}>
          {QUOTE_DETAILS.map((item) => (
            <li key={item}>&#10003; {item}</li>
          ))}
        </ul>

        <h2 className="mt-14 text-2xl font-bold" style={{ color: BRAND_GREEN }}>
          Questions
        </h2>
        <div className="max-w-3xl">
          <SimpleFaq items={FAQS} />
        </div>

        <div className="mt-14 rounded-3xl p-10 text-center" style={{ background: BRAND_GREEN }}>
          <h2 className="text-2xl font-bold text-white">Get a quote for your property</h2>
          <p className="mt-2 text-white/80">
            Tell us about the property and how the turf is used. Usually a response within one business
            day.
          </p>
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
