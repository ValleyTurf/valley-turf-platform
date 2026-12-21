// Page-shaped loading outlines (speed pass, 2026-12-21). Shown the instant
// a link is tapped while the page's data loads, instead of one spinner for
// every page. Pure markup, no data, so Next can prefetch it with the link.
type Variant = "list" | "detail" | "cards" | "stack";

function Bar({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-lg bg-[#e7e2d5] ${className}`} />;
}

function Header() {
  return (
    <div className="space-y-3">
      <Bar className="h-3 w-40" />
      <Bar className="h-9 w-64 sm:w-80" />
      <Bar className="h-4 w-full max-w-md" />
    </div>
  );
}

function Card({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-3 rounded-2xl bg-white p-5 shadow">
      <Bar className="h-4 w-1/3" />
      {Array.from({ length: lines }).map((_, i) => (
        <Bar key={i} className={`h-3 ${i % 2 === 0 ? "w-full" : "w-5/6"}`} />
      ))}
    </div>
  );
}

export default function PageSkeleton({
  variant = "list",
  maxWidth = "max-w-7xl",
}: {
  variant?: Variant;
  maxWidth?: string;
}) {
  return (
    <main
      aria-busy="true"
      aria-label="Loading"
      className="min-h-screen bg-[#f5f4ef] px-4 py-6 sm:px-6 sm:py-8"
    >
      <div className={`mx-auto ${maxWidth} space-y-6`}>
        <Header />

        {variant === "list" && (
          <div className="rounded-2xl bg-white p-2 shadow">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 border-b border-[#f0ece2] p-3 last:border-0">
                <Bar className="h-10 w-10 shrink-0 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Bar className="h-4 w-1/3" />
                  <Bar className="h-3 w-1/2" />
                </div>
                <Bar className="hidden h-4 w-20 sm:block" />
              </div>
            ))}
          </div>
        )}

        {variant === "detail" && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="space-y-2 rounded-2xl bg-white p-4 shadow">
                  <Bar className="h-3 w-1/2" />
                  <Bar className="h-7 w-2/3" />
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Bar key={i} className="h-9 w-24 rounded-xl" />
              ))}
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <Card lines={5} />
              <Card lines={5} />
            </div>
          </>
        )}

        {variant === "cards" && (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="space-y-2 rounded-2xl bg-white p-4 shadow">
                  <Bar className="h-3 w-1/2" />
                  <Bar className="h-7 w-2/3" />
                </div>
              ))}
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <Card lines={6} />
              <Card lines={6} />
            </div>
          </>
        )}

        {variant === "stack" && (
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Card key={i} lines={3} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
