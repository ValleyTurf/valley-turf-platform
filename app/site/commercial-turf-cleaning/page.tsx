import Link from "next/link";
import type { Metadata } from "next";
import { Breadcrumbs, type BreadcrumbItem } from "../Breadcrumbs";
import { buildBreadcrumbSchema } from "../breadcrumbSchema";
import { SimpleFaq, faqSchema, type FaqItem } from "../SimpleFaq";
import { TURF_TASKS } from "../services";

// HOA / property manager / commercial page (Ryan, 2026-12-16; these are
// the groups in his marketing plan). Real facts only: services and plan
// options are the site's existing approved copy, and billing describes
// what the CRM actually does (emailed invoices, pay online by card or
// bank account, autopay). No client names, no claims about past jobs.

export const metadata: Metadata = {
  title: "Artificial Turf Cleaning for HOAs, Property Managers & Businesses",
  description:
    "Artificial turf cleaning and pet odor removal for HOA common areas, apartment and condo dog parks, daycares, schools, playgrounds and businesses in Queen Creek and the East Valley. Scheduled plans and easy billing.",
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
    title: "Apartments, condos and property managers",
    body: "Community dog parks and pet relief areas are among the hardest-working turf there is. A set schedule keeps them clean without anyone on your team having to remember to book it.",
  },
  {
    title: "Daycares, schools and playgrounds",
    body: "Turf where kids play every day collects dirt, debris and spills. Cleaning and power brushing keep it looking and feeling the way it should.",
  },
  {
    title: "Businesses",
    body: "Offices, storefronts, patios and dog-friendly businesses with turf out front or out back. Clean turf is part of the first impression.",
  },
];

const FAQS: FaqItem[] = [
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

export default function CommercialTurfCleaningPage() {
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
          Artificial turf cleaning for HOAs, property managers and businesses
        </h1>
        <p className="mt-5 max-w-3xl text-lg" style={{ color: MUTED_GRAY }}>
          Shared turf gets used harder than any backyard. Valley Turf Revival cleans and deodorizes
          turf in common areas, dog parks, play areas and business properties across Queen Creek, San
          Tan Valley, Gilbert, Chandler, Mesa and the rest of the Valley, on a schedule that fits the
          property.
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

        <h2 className="mt-14 text-2xl font-bold" style={{ color: BRAND_GREEN }}>
          Who we work with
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
              <li>&#10003; Monthly, every other month, quarterly, semi-annual or custom plans</li>
              <li>&#10003; Visit reminders before each scheduled cleaning</li>
              <li>&#10003; Invoices by email after each visit</li>
              <li>&#10003; Pay online by card or bank account, or set up autopay</li>
            </ul>
          </section>
        </div>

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
