import Link from "@/app/components/Link";
import type { Metadata } from "next";
import { Breadcrumbs, type BreadcrumbItem } from "../Breadcrumbs";
import { buildBreadcrumbSchema } from "../breadcrumbSchema";
import { SimpleFaq, faqSchema, type FaqItem } from "../SimpleFaq";

// Pricing page (Ryan, 2026-12-16): no prices on the site, just what goes
// into a quote, aimed at "how much does turf cleaning cost" searches.
// Real facts only: the factors are the same things the CRM's quote
// pricing is built on (turf size ranges, pets/odor level, add-ons, plan
// frequency); the plan list is the homepage's approved FAQ wording.

export const metadata: Metadata = {
  title: "How Much Does Artificial Turf Cleaning Cost?",
  description:
    "What goes into the price of artificial turf cleaning and pet odor removal in Queen Creek and the East Valley: turf size, pets and odor, condition, add-ons and plan frequency. Free quotes.",
  alternates: { canonical: "/turf-cleaning-cost" },
};

const BRAND_GREEN = "#174734";
const MUTED_GRAY = "#6b705c";
const GOLD = "#9c7a20";

const BREADCRUMBS: BreadcrumbItem[] = [
  { name: "Home", path: "/" },
  { name: "Turf Cleaning Cost", path: "/turf-cleaning-cost" },
];

const FACTORS: { title: string; body: string }[] = [
  {
    title: "How much turf you have",
    body: "Size is the biggest factor. Quotes are based on the square footage of the turf being cleaned, from small dog runs under 300 square feet up to large backyards and common areas. If you know roughly how big your turf is, include it when you request a quote.",
  },
  {
    title: "Pets and odor",
    body: "Turf that several dogs use every day, or that already has a strong urine smell, needs more odor treatment than lightly used turf. Pet odor removal is its own service and can be added to a regular cleaning.",
  },
  {
    title: "Condition and time since the last cleaning",
    body: "Turf that hasn't been cleaned in a long time, has matted or flattened blades, or has a lot of debris, leaves or pet hair built up takes more work the first time. After that first full cleaning, regular visits keep it from building up again.",
  },
  {
    title: "Extra work",
    body: "Some yards need more than a standard cleaning: pressure washing stuck-on messes, extra edge work, or infill replacement where the infill has worn thin. Anything extra is spelled out on your quote before any work is done.",
  },
  {
    title: "One-time cleaning or a plan",
    body: "You can book a single cleaning, or set up a recurring plan after a Full Revival Cleaning: monthly, every other month, quarterly or semi-annual. We can also build a custom plan around how your turf is used.",
  },
];

const FAQS: FaqItem[] = [
  {
    question: "Why don't you list prices on the website?",
    answer:
      "Every yard is different. The size of the turf, how many pets use it, how strong the odor is and what condition it's in all change the work involved, so we quote each yard individually. Quotes are free.",
  },
  {
    question: "How do I get an exact price?",
    answer:
      "Request a free quote online or call or text (480) 331-4596. We usually respond within one business day with pricing and scheduling.",
  },
  {
    question: "Do I need to know my turf's square footage?",
    answer:
      "It helps, but it isn't required. A rough range is fine, and photos of the turf help us give an accurate quote.",
  },
  {
    question: "Is pet odor removal included in a turf cleaning?",
    answer:
      "Pet odor removal is a separate service that targets the bacteria trapped in the infill. It's often booked together with a turf cleaning for yards with dogs.",
  },
  {
    question: "What recurring plans do you offer?",
    answer:
      "After a Full Revival Cleaning, you can choose monthly, every other month, quarterly or semi-annual service, or we can build a custom plan.",
  },
];

export default function TurfCleaningCostPage() {
  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(buildBreadcrumbSchema(BREADCRUMBS)) }}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema(FAQS)) }} />
      <Breadcrumbs items={BREADCRUMBS} />

      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <p className="text-sm font-bold uppercase tracking-[0.3em]" style={{ color: GOLD }}>
          Pricing
        </p>
        <h1 className="mt-2 text-4xl font-bold leading-tight" style={{ color: BRAND_GREEN }}>
          How much does artificial turf cleaning cost?
        </h1>
        <p className="mt-5 text-lg" style={{ color: MUTED_GRAY }}>
          The price of turf cleaning and pet odor removal depends on your yard: how much turf you
          have, how it&apos;s used and what condition it&apos;s in. Here&apos;s what goes into a quote
          from Valley Turf Revival, so you know what to expect before you ask for one.
        </p>

        <div className="mt-10 space-y-4">
          {FACTORS.map((factor, index) => (
            <section key={factor.title} className="rounded-3xl bg-white p-6 shadow-sm">
              <h2 className="text-xl font-bold" style={{ color: BRAND_GREEN }}>
                {index + 1}. {factor.title}
              </h2>
              <p className="mt-2 text-sm leading-6" style={{ color: MUTED_GRAY }}>
                {factor.body}
              </p>
            </section>
          ))}
        </div>

        <div className="mt-10 rounded-3xl p-8 text-center" style={{ background: BRAND_GREEN }}>
          <h2 className="text-2xl font-bold text-white">Get your exact price</h2>
          <p className="mt-2 text-white/80">
            Free quotes, usually within one business day. Photos of your turf help.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/request-quote"
              className="inline-block rounded-full bg-white px-7 py-3 text-base font-bold"
              style={{ color: BRAND_GREEN }}
            >
              Get a Free Quote
            </Link>
            <a href="tel:4803314596" className="text-base font-semibold text-white underline">
              or call (480) 331-4596
            </a>
          </div>
        </div>

        <h2 className="mt-14 text-2xl font-bold" style={{ color: BRAND_GREEN }}>
          Common questions about cost
        </h2>
        <SimpleFaq items={FAQS} />

        <p className="mt-10 text-sm" style={{ color: MUTED_GRAY }}>
          See our{" "}
          <Link href="/services/turf-cleaning" className="font-semibold underline" style={{ color: BRAND_GREEN }}>
            turf cleaning
          </Link>{" "}
          and{" "}
          <Link href="/services/pet-odor-removal" className="font-semibold underline" style={{ color: BRAND_GREEN }}>
            pet odor removal
          </Link>{" "}
          services, or read the{" "}
          <Link href="/turf-care-guide" className="font-semibold underline" style={{ color: BRAND_GREEN }}>
            Turf Care Guide
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
