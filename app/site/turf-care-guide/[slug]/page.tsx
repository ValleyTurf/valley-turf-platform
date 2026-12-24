import Link from "@/app/components/Link";
import Image from "next/image";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  ARTICLES,
  getArticle,
  getFeaturedArticles,
} from "../articles";

type PageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export function generateStaticParams() {
  return ARTICLES.map((article) => ({
    slug: article.slug,
  }));
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = getArticle(slug);

  if (!article) {
    return {
      title: "Article Not Found",
    };
  }

  return {
    // The site layout's title template adds " | Valley Turf Revival".
    title: article.title,
    description: article.description,
    alternates: {
      canonical: `/turf-care-guide/${article.slug}`,
    },
    openGraph: {
      title: article.title,
      description: article.description,
      type: "article",
      images: [
        {
          url: article.image,
          width: 1200,
          height: 630,
          alt: article.imageAlt,
        },
      ],
    },
  };
}

export default async function ArticlePage({ params }: PageProps) {
  const { slug } = await params;
  const article = getArticle(slug);

  if (!article) {
    notFound();
  }

  const relatedArticles = getFeaturedArticles()
    .filter((item) => item.slug !== article.slug)
    .slice(0, 2);

  const articleSchema = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.description,
    image: [`https://valleyturfrevival.com${article.image}`],
    datePublished: article.datePublished,
    dateModified: article.dateModified,
    author: {
      "@type": "Organization",
      name: "Valley Turf Revival",
      url: "https://valleyturfrevival.com",
    },
    publisher: {
      "@type": "Organization",
      name: "Valley Turf Revival",
      url: "https://valleyturfrevival.com",
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": `https://valleyturfrevival.com/turf-care-guide/${article.slug}`,
    },
  };

  const faqSchema =
    article.faq && article.faq.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: article.faq.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {
              "@type": "Answer",
              text: item.answer,
            },
          })),
        }
      : null;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(articleSchema),
        }}
      />

      {faqSchema && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(faqSchema),
          }}
        />
      )}

      <main className="bg-[#f5f4ef] text-[#174734]">
        <section className="relative overflow-hidden bg-[#103628]">
          <div className="absolute inset-0">
            <Image
              src={article.image}
              alt={article.imageAlt}
              fill
              priority
              className="object-cover opacity-35"
              sizes="100vw"
            />
          </div>

          <div className="absolute inset-0 bg-gradient-to-b from-[#103628]/70 via-[#103628]/80 to-[#103628]" />

          <div className="relative mx-auto max-w-6xl px-6 py-20 sm:px-8 sm:py-28">
            <div className="max-w-4xl">
              <Link
                href="/turf-care-guide"
                className="mb-8 inline-flex items-center text-sm font-semibold uppercase tracking-[0.18em] text-[#f4ecd6] transition hover:text-white"
              >
                ← Turf Care Guide
              </Link>

              <div className="mb-5 flex flex-wrap items-center gap-3 text-sm font-semibold text-[#f4ecd6]">
                <span className="rounded-full border border-[#f4ecd6]/40 bg-[#f4ecd6]/10 px-4 py-1.5">
                  {article.category}
                </span>

                <span>•</span>

                <span>{article.readTime}</span>
              </div>

              <h1 className="max-w-4xl text-4xl font-bold leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-6xl">
                {article.title}
              </h1>

              <p className="mt-7 max-w-3xl text-lg leading-8 text-white/85 sm:text-xl">
                {article.description}
              </p>

              <div className="mt-8 text-sm text-white/70">
                Updated {article.dateModified}
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-6 py-14 sm:px-8 sm:py-20">
          <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_320px]">
            <article className="min-w-0">
              <div className="overflow-hidden rounded-3xl bg-white shadow-sm">
                <div className="relative aspect-[16/8] w-full">
                  <Image
                    src={article.image}
                    alt={article.imageAlt}
                    fill
                    className="object-cover"
                    sizes="(max-width: 1024px) 100vw, 850px"
                  />
                </div>

                <div className="px-6 py-10 sm:px-10 sm:py-12">
                  <div className="prose prose-lg max-w-none prose-headings:text-[#174734] prose-p:text-[#4f5c54] prose-p:leading-8 prose-li:text-[#4f5c54] prose-strong:text-[#174734]">
                    {article.sections.map((section, index) => (
                      <section
                        key={section.heading}
                        className={index > 0 ? "mt-12" : ""}
                      >
                        <h2 className="mb-5 text-2xl font-bold tracking-tight sm:text-3xl">
                          {section.heading}
                        </h2>

                        {section.paragraphs?.map((paragraph) => (
                          <p key={paragraph} className="mt-4 leading-8 text-[#4f5c54]">
                            {paragraph}
                          </p>
                        ))}

                        {section.bullets &&
                          section.bullets.length > 0 && (
                            <ul className="mt-4 list-disc space-y-2 pl-6 leading-7 text-[#4f5c54] marker:text-[#9c7a20]">
                              {section.bullets.map((bullet) => (
                                <li key={bullet}>{bullet}</li>
                              ))}
                            </ul>
                          )}

                        {section.links && (
                          <p className="mt-5 flex flex-col gap-2">
                            {section.links.map((link) => (
                              <Link key={link.href} href={link.href} className="font-bold text-[#9c7a20] underline">
                                {link.label}
                              </Link>
                            ))}
                          </p>
                        )}
                      </section>
                    ))}
                  </div>
                </div>
              </div>

              {article.faq && article.faq.length > 0 && (
                <section className="mt-10 rounded-3xl bg-white px-6 py-10 shadow-sm sm:px-10">
                  <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                    Frequently Asked Questions
                  </h2>

                  <div className="mt-8 space-y-7">
                    {article.faq.map((item) => (
                      <div
                        key={item.question}
                        className="border-b border-[#174734]/10 pb-7 last:border-0 last:pb-0"
                      >
                        <h3 className="text-lg font-bold text-[#174734]">
                          {item.question}
                        </h3>

                        <p className="mt-3 leading-7 text-[#5b665f]">
                          {item.answer}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section className="mt-10 overflow-hidden rounded-3xl bg-[#174734] px-6 py-10 text-white sm:px-10 sm:py-12">
                <div className="max-w-3xl">
                  <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#f4ecd6]">
                    Valley Turf Revival
                  </p>

                  <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
                    Ready for Fresh. Clean. Turf.?
                  </h2>

                  <p className="mt-4 max-w-2xl text-lg leading-8 text-white/80">
                    Professional artificial turf cleaning, pet odor treatment,
                    power brushing, and turf revival throughout the Phoenix
                    Metro Area.
                  </p>

                  <div className="mt-8 flex flex-col gap-4 sm:flex-row">
                    <Link
                      href="/request-quote"
                      className="inline-flex items-center justify-center rounded-full bg-[#f4ecd6] px-7 py-3.5 font-bold text-[#174734] transition hover:bg-white"
                    >
                      Get a Free Quote
                    </Link>

                    <a
                      href="tel:4803314596"
                      className="inline-flex items-center justify-center rounded-full border border-white/30 px-7 py-3.5 font-bold text-white transition hover:bg-white/10"
                    >
                      (480) 331-4596
                    </a>
                  </div>
                </div>
              </section>
            </article>

            <aside className="lg:sticky lg:top-8 lg:self-start">
              <div className="rounded-3xl bg-[#174734] p-7 text-white">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#f4ecd6]">
                  Valley Turf Revival
                </p>

                <h2 className="mt-3 text-2xl font-bold">
                  Professional Turf Cleaning
                </h2>

                <p className="mt-4 leading-7 text-white/75">
                  Keep your artificial turf cleaner, fresher, and looking its
                  best with professional turf care throughout the Phoenix
                  Metro Area.
                </p>

                <Link
                  href="/request-quote"
                  className="mt-6 inline-flex w-full items-center justify-center rounded-full bg-[#f4ecd6] px-5 py-3 font-bold text-[#174734] transition hover:bg-white"
                >
                  Request a Quote
                </Link>

                <Link
                  href="/services"
                  className="mt-3 inline-flex w-full items-center justify-center rounded-full border border-white/25 px-5 py-3 font-semibold text-white transition hover:bg-white/10"
                >
                  View Our Services
                </Link>
              </div>

              {relatedArticles.length > 0 && (
                <div className="mt-8 rounded-3xl bg-white p-7 shadow-sm">
                  <h2 className="text-xl font-bold text-[#174734]">
                    More Turf Tips
                  </h2>

                  <div className="mt-6 space-y-6">
                    {relatedArticles.map((related) => (
                      <Link
                        key={related.slug}
                        href={`/turf-care-guide/${related.slug}`}
                        className="group block"
                      >
                        <div className="relative aspect-[16/9] overflow-hidden rounded-2xl">
                          <Image
                            src={related.image}
                            alt={related.imageAlt}
                            fill
                            className="object-cover transition duration-300 group-hover:scale-105"
                            sizes="320px"
                          />
                        </div>

                        <h3 className="mt-3 font-bold leading-6 text-[#174734] transition group-hover:text-[#9c7a20]">
                          {related.shortTitle || related.title}
                        </h3>

                        <p className="mt-1 text-sm text-[#6a746d]">
                          {related.readTime}
                        </p>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </aside>
          </div>
        </section>

        <section className="border-t border-[#174734]/10 bg-white">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <Link
              href="/turf-care-guide"
              className="font-bold text-[#174734] transition hover:text-[#9c7a20]"
            >
              ← Back to Turf Care Guide
            </Link>

            <Link
              href="/"
              className="font-bold text-[#174734] transition hover:text-[#9c7a20]"
            >
              Valley Turf Revival Home →
            </Link>
          </div>
        </section>
      </main>
    </>
  );
}
