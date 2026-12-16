// Shared FAQ block + FAQPage schema for simple marketing pages.
const BRAND_GREEN = "#174734";
const MUTED_GRAY = "#6b705c";

export type FaqItem = { question: string; answer: string };

export function faqSchema(items: FaqItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

export function SimpleFaq({ items }: { items: FaqItem[] }) {
  return (
    <div className="mt-6 space-y-3">
      {items.map((item) => (
        <details key={item.question} className="rounded-2xl bg-white p-5 shadow-sm">
          <summary className="cursor-pointer text-base font-bold" style={{ color: BRAND_GREEN }}>
            {item.question}
          </summary>
          <p className="mt-3 text-sm leading-6" style={{ color: MUTED_GRAY }}>
            {item.answer}
          </p>
        </details>
      ))}
    </div>
  );
}
