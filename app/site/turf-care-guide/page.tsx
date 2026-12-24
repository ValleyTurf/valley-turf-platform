import Image from "next/image";
import Link from "@/app/components/Link";
import type { Metadata } from "next";

import { getFeaturedArticles } from "../turf-care-guide/articles";

export const metadata: Metadata = {
  title: "Turf Care Guide: Artificial Turf Tips for Arizona Homeowners",
  description:
    "Artificial turf maintenance tips, pet odor solutions, cleaning advice and helpful guides for homeowners throughout the Phoenix Metro Area.",
  alternates: {
    canonical: "/turf-care-guide",
  },
};

const BRAND_GREEN = "#174734";
const DARK_GREEN = "#063f2f";
const GOLD = "#f1c343";
const MUTED = "#5e7068";

export default function TurfCareGuidePage() {
  const articles = getFeaturedArticles();

  return (
    <main className="bg-white text-[#183d32]">

      {/* HERO */}

      <section className="relative overflow-hidden bg-[#063f2f]">

        <div className="absolute inset-0">

          <Image
            src="/images/gallery/gallery-4.jpg"
            alt="Artificial turf backyard in the Phoenix Metro Area"
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />

          <div className="absolute inset-0 bg-[#063f2f]/85" />

        </div>

        <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-24">

          <div className="max-w-3xl">

            <p className="text-sm font-black uppercase tracking-[0.18em] text-[#f1c343]">
              Tips & Resources
            </p>

            <h1 className="mt-4 text-5xl font-black leading-tight text-white sm:text-6xl">
              Turf Care Guide
            </h1>

            <p className="mt-6 max-w-2xl text-lg leading-8 text-white/85">
              Helpful artificial turf tips, maintenance advice and answers
              to common questions from homeowners throughout the Phoenix
              Metro Area.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">

              <Link
                href="/request-quote"
                className="rounded-xl bg-[#f1c343] px-7 py-3.5 text-sm font-black text-[#123e31]"
              >
                Get a Free Quote →
              </Link>

              <Link
                href="/services"
                className="rounded-xl border-2 border-white/60 px-7 py-3.5 text-sm font-black text-white"
              >
                Explore Our Services →
              </Link>

            </div>

          </div>

        </div>

      </section>

      {/* INTRO */}

      <section className="bg-white py-14 sm:py-16">

        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">

          <p className="text-xs font-black uppercase tracking-[0.16em] text-[#c29420]">
            Artificial Turf Education
          </p>

          <h2 className="mt-3 text-3xl font-black text-[#174734] sm:text-4xl">
            Keep Your Turf Looking Fresh, Clean & Healthy
          </h2>

          <p className="mx-auto mt-5 max-w-3xl text-base leading-7 text-[#5e7068]">
            Artificial turf is designed to be low maintenance, but it still
            benefits from regular care. Our Turf Care Guide covers the
            questions we hear most often from Phoenix-area homeowners,
            including pet odors, cleaning frequency, brushing and general
            turf maintenance.
          </p>

        </div>

      </section>

      {/* ARTICLES */}

      <section className="bg-[#f7f7f2] py-16 sm:py-20">

        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">

          <div className="mb-10">

            <p className="text-xs font-black uppercase tracking-[0.16em] text-[#c29420]">
              Featured Guides
            </p>

            <h2 className="mt-2 text-4xl font-black text-[#174734]">
              Artificial Turf Tips & Advice
            </h2>

            <p className="mt-3 max-w-2xl leading-7 text-[#5e7068]">
              Straightforward information to help you understand,
              maintain and get more out of your artificial turf.
            </p>

          </div>

          <div className="grid gap-6 md:grid-cols-3">

            {articles.map((article) => (

              <article
                key={article.slug}
                className="overflow-hidden rounded-2xl border border-[#e3e8e2] bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg"
              >

                <Link href={`/turf-care-guide/${article.slug}`}>

                  <div className="relative aspect-[1.65/1]">

                    <Image
                      src={article.image}
                      alt={article.imageAlt}
                      fill
                      sizes="(min-width: 768px) 33vw, 100vw"
                      className="object-cover"
                    />

                    <div className="absolute left-4 top-4 rounded-full bg-[#f1c343] px-3 py-1 text-xs font-black text-[#123e31]">
                      {article.category}
                    </div>

                  </div>

                  <div className="p-6">

                    <div className="text-xs font-bold text-[#718078]">
                      {article.readTime}
                    </div>

                    <h3 className="mt-2 text-xl font-black leading-tight text-[#174734]">
                      {article.title}
                    </h3>

                    <p className="mt-3 text-sm leading-6 text-[#5e7068]">
                      {article.description}
                    </p>

                    <div className="mt-5 text-sm font-black text-[#174734]">
                      Read Article →
                    </div>

                  </div>

                </Link>

              </article>

            ))}

          </div>

        </div>

      </section>

      {/* TOPICS */}

      <section className="bg-white py-16">

        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">

          <div className="grid gap-8 md:grid-cols-3">

            <TopicCard
              title="Pet Odor"
              text="Learn how pet waste and odor can affect artificial turf and what you can do about it."
              href="/turf-care-guide/how-to-get-dog-urine-smell-out-of-artificial-turf"
            />

            <TopicCard
              title="Turf Maintenance"
              text="Learn how often turf should be cleaned, brushed and maintained in Arizona."
              href="/turf-care-guide/how-often-should-artificial-turf-be-cleaned-in-arizona"
            />

            <TopicCard
              title="Arizona Turf Care"
              text="Practical tips for keeping artificial turf looking its best throughout the Phoenix Metro Area."
              href="/turf-care-guide/phoenix-artificial-turf-maintenance-guide"
            />

          </div>

        </div>

      </section>

      {/* CTA */}

      <section className="bg-[#063f2f] py-16 text-white">

        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">

          <h2 className="text-4xl font-black sm:text-5xl">
            Need More Than Tips?
          </h2>

          <p className="mx-auto mt-4 max-w-2xl leading-7 text-white/80">
            If your artificial turf needs a professional cleaning,
            pet odor removal or power brushing, Valley Turf Revival
            can help.
          </p>

          <div className="mt-8 flex flex-wrap justify-center gap-3">

            <Link
              href="/request-quote"
              className="rounded-xl bg-[#f1c343] px-8 py-4 text-sm font-black text-[#123e31]"
            >
              Get My Free Quote →
            </Link>

            <Link
              href="/services"
              className="rounded-xl border-2 border-white/50 px-8 py-4 text-sm font-black text-white"
            >
              View Services
            </Link>

          </div>

        </div>

      </section>

    </main>
  );
}

function TopicCard({
  title,
  text,
  href,
}: {
  title: string;
  text: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-2xl border border-[#e2e8e1] bg-[#f7f8f4] p-7 transition hover:-translate-y-1 hover:bg-white hover:shadow-lg"
    >
      <h3 className="text-xl font-black text-[#174734]">
        {title}
      </h3>

      <p className="mt-3 text-sm leading-6 text-[#5e7068]">
        {text}
      </p>

      <div className="mt-5 text-sm font-black text-[#174734]">
        Explore →
      </div>
    </Link>
  );
}